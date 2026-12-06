// Development only (/admin?demo): an in-memory AdminApi with sample data, so the panel can be reviewed without a
// backend. It follows the database functions' rules and error codes. Loaded through a dynamic import inside an
// import.meta.env.DEV branch (see api.ts), so production builds leave it out. Nothing here is saved.

import { AdminError, errorMessage, NoAccountError, PAGE_SIZE, DETAIL_REDEMPTIONS_LIMIT, phoneSearch, type AdminApi, type AdminUser } from './api';
import {
  CUSTOM_CODE_PATTERN,
  couponStatus,
  redemptionState,
  type AdminAccount,
  type Coupon,
  type DashboardStats,
  type GiftPurchase,
  type Phone,
  type Redemption,
  type SubStatus,
  type Subscription,
  type SubscriptionStats,
  type Unit,
} from './model';

const DAY = 86_400_000;

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function addInterval(fromMs: number, unit: Unit, amount: number): number {
  if (unit === 'day') return fromMs + amount * DAY;
  const d = new Date(fromMs);
  if (unit === 'month') d.setMonth(d.getMonth() + amount);
  else d.setFullYear(d.getFullYear() + amount);
  return d.getTime();
}

function dbError(code: string): AdminError {
  return new AdminError(errorMessage(new Error(code)));
}

type PurchaseRow = Omit<GiftPurchase, 'coupons'> & { token_hash: string };
type SubRow = Omit<Subscription, 'access_status' | 'has_access'>;

const LIVE_STATES = ['SUBSCRIPTION_STATE_ACTIVE', 'ACTIVE', 'SUBSCRIPTION_STATE_CANCELED'];

/** The database's access_status() (20261130000000_admin_panel.sql), for the sample rows. */
function accessStatus(s: SubRow, t: number): SubStatus {
  const exp = s.expiry_time ? new Date(s.expiry_time).getTime() : null;
  if (s.state === 'INTEGRITY_FAILED') return 'refused';
  if ((s.state === 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD' || s.state === 'IN_GRACE_PERIOD') && (exp ?? new Date(s.verified_at).getTime()) > t - 30 * DAY) {
    return 'payment_issue';
  }
  if (LIVE_STATES.includes(s.state) && exp !== null && exp > t) {
    if (s.in_free_trial) return 'trial';
    if (s.auto_renewing && s.state !== 'SUBSCRIPTION_STATE_CANCELED') return 'renewing';
    return 'ending';
  }
  if ((s.state === 'SUBSCRIPTION_STATE_ACTIVE' || s.state === 'ACTIVE') && s.auto_renewing) return 'not_checked';
  if (s.state === 'SUBSCRIPTION_STATE_ON_HOLD') return 'on_hold';
  if (s.state === 'SUBSCRIPTION_STATE_PAUSED') return 'paused';
  if (s.state === 'SUBSCRIPTION_STATE_PENDING') return 'pending';
  return 'ended';
}

const HAS_ACCESS: SubStatus[] = ['trial', 'renewing', 'ending', 'payment_issue'];
type CouponRow = Omit<Coupon, 'gift_purchases' | 'code_key'>;

export function createDemoApi(): AdminApi {
  const rand = mulberry32(20261119);
  const now = Date.now();
  const iso = (ms: number) => new Date(ms).toISOString();
  const hex = (n: number) => Array.from({ length: n }, () => Math.floor(rand() * 16).toString(16)).join('');
  const uuid = () => `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`;
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const randomCode = () => {
    let s = 'NT-';
    for (let i = 1; i <= 12; i++) {
      s += alphabet[Math.floor(rand() * 32)];
      if (i === 4 || i === 8) s += '-';
    }
    return s;
  };
  const orderId = () =>
    `GPA.${Math.floor(1000 + rand() * 9000)}-${Math.floor(1000 + rand() * 9000)}-${Math.floor(1000 + rand() * 9000)}-${Math.floor(10000 + rand() * 90000)}`;
  const codeKey = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

  const adminId = uuid();
  const phones = Array.from({ length: 140 }, () => hex(64));
  let phoneCursor = 0;
  const nextPhone = () => phones[phoneCursor++ % phones.length];

  const purchases: PurchaseRow[] = [];
  const coupons: CouponRow[] = [];
  const redemptions: Redemption[] = [];

  function addCoupon(c: Partial<CouponRow> & Pick<CouponRow, 'code' | 'kind' | 'unit' | 'amount'>): CouponRow {
    const row: CouponRow = {
      id: uuid(),
      max_redemptions: 1,
      redemption_count: 0,
      status: 'active',
      expires_at: null,
      purchase_id: null,
      note: null,
      created_by: c.kind === 'promo' ? adminId : null,
      created_at: iso(now),
      ...c,
    };
    coupons.push(row);
    return row;
  }

  /** Records `count` uses of a coupon, spread over [startAgo, endAgo] days ago. */
  function redeem(c: CouponRow, count: number, startAgo: number, endAgo: number, revokedEvery = 0) {
    for (let i = 0; i < count; i++) {
      const at = now - (startAgo - (startAgo - endAgo) * (count === 1 ? 0.5 : i / (count - 1))) * DAY - rand() * DAY * 0.5;
      const revoked = revokedEvery > 0 && i % revokedEvery === revokedEvery - 1;
      redemptions.push({
        id: uuid(),
        coupon_id: c.id,
        install_hash: nextPhone(),
        redeemed_at: iso(at),
        access_until: iso(addInterval(at, c.unit, c.amount)),
        revoked_at: revoked ? iso(at + 2 * DAY) : null,
      });
    }
    c.redemption_count += count;
  }

  function addPurchase(p: {
    product: 'gift_month' | 'gift_year' | 'gift_year_2' | 'gift_year_4';
    quantity: number;
    split: 'single' | 'separate';
    daysAgo: number;
    refundedDaysAgo?: number;
    test?: boolean;
    codeStatus?: 'disabled';
    note?: string;
    used?: { index: number; daysAgo: number }[];
  }): PurchaseRow {
    const at = now - p.daysAgo * DAY - rand() * DAY;
    const unit = p.product === 'gift_month' ? 'month' : 'year';
    const row: PurchaseRow = {
      id: uuid(),
      token_hash: hex(64),
      order_id: orderId(),
      product_id: p.product,
      unit,
      quantity: p.quantity,
      split: p.split,
      status: p.refundedDaysAgo !== undefined ? 'refunded' : 'paid',
      test_purchase: p.test === true,
      purchased_at: iso(at),
      refunded_at: p.refundedDaysAgo !== undefined ? iso(now - p.refundedDaysAgo * DAY) : null,
      created_at: iso(at + 4000),
    };
    purchases.push(row);
    const n = p.split === 'single' ? 1 : p.quantity;
    const made: CouponRow[] = [];
    for (let i = 0; i < n; i++) {
      made.push(
        addCoupon({
          code: randomCode(),
          kind: 'gift',
          unit,
          amount: p.split === 'single' ? p.quantity : 1,
          expires_at: iso(at + 365 * DAY),
          purchase_id: row.id,
          status: p.refundedDaysAgo !== undefined || p.codeStatus === 'disabled' ? 'disabled' : 'active',
          note: p.note ?? null,
          created_at: iso(at + 4000 + i),
        }),
      );
    }
    for (const u of p.used ?? []) {
      const c = made[u.index];
      redeem(c, 1, u.daysAgo, u.daysAgo);
      if (p.refundedDaysAgo !== undefined) redemptions[redemptions.length - 1].revoked_at = row.refunded_at;
    }
    return row;
  }

  // ------------------------------------------------ sample data

  // Gifts
  addPurchase({ product: 'gift_month', quantity: 1, split: 'single', daysAgo: 3, used: [{ index: 0, daysAgo: 2 }] });
  const yearlyGift = addPurchase({ product: 'gift_year', quantity: 1, split: 'single', daysAgo: 10 });
  addPurchase({ product: 'gift_month', quantity: 3, split: 'separate', daysAgo: 20, used: [{ index: 0, daysAgo: 18 }] });
  addPurchase({ product: 'gift_year', quantity: 2, split: 'single', daysAgo: 25, refundedDaysAgo: 5, used: [{ index: 0, daysAgo: 24 }] });
  addPurchase({ product: 'gift_month', quantity: 1, split: 'single', daysAgo: 2, test: true });
  addPurchase({ product: 'gift_month', quantity: 1, split: 'single', daysAgo: 400 });
  addPurchase({ product: 'gift_month', quantity: 2, split: 'single', daysAgo: 60, codeStatus: 'disabled', note: 'Buyer sent it to the wrong person; new code issued' });
  addPurchase({
    product: 'gift_year',
    quantity: 5,
    split: 'separate',
    daysAgo: 90,
    used: [
      { index: 0, daysAgo: 88 },
      { index: 1, daysAgo: 85 },
      { index: 3, daysAgo: 40 },
    ],
  });
  addPurchase({ product: 'gift_month', quantity: 1, split: 'single', daysAgo: 70, used: [{ index: 0, daysAgo: 65 }] });
  // A 2-year gift as two codes of a year each (quantity: the years in all, as the gift-purchase function records it).
  addPurchase({ product: 'gift_year_2', quantity: 2, split: 'separate', daysAgo: 1, used: [{ index: 0, daysAgo: 0 }] });

  // Promo codes
  const sangat = addCoupon({ code: 'SANGAT2026', kind: 'promo', unit: 'month', amount: 3, max_redemptions: 100, expires_at: iso(now + 40 * DAY), note: 'Sangat launch at the Gurdwara Sahib', created_at: iso(now - 50 * DAY) });
  redeem(sangat, 37, 49, 1, 12);
  const welcome = addCoupon({ code: 'WELCOME7', kind: 'promo', unit: 'day', amount: 7, max_redemptions: 500, note: 'Website welcome offer', created_at: iso(now - 45 * DAY) });
  redeem(welcome, 12, 44, 2);
  const vaisakhi = addCoupon({ code: 'VAISAKHI2026', kind: 'promo', unit: 'month', amount: 1, max_redemptions: 50, created_at: iso(now - 85 * DAY) });
  redeem(vaisakhi, 50, 84, 31);
  const gurpurab = addCoupon({ code: 'GURPURAB2025', kind: 'promo', unit: 'month', amount: 1, max_redemptions: 200, expires_at: iso(now - 10 * DAY), note: 'Gurpurab week', created_at: iso(now - 30 * DAY) });
  redeem(gurpurab, 18, 29, 11);
  const testing = addCoupon({ code: 'TESTCODE', kind: 'promo', unit: 'day', amount: 14, max_redemptions: 5, status: 'disabled', note: 'Internal testing only', created_at: iso(now - 120 * DAY) });
  redeem(testing, 2, 118, 110);
  const staff = addCoupon({ code: 'SEVADAR-TEAM', kind: 'promo', unit: 'year', amount: 1, max_redemptions: 10, note: 'For the volunteer team', created_at: iso(now - 33 * DAY) });
  redeem(staff, 3, 32, 20);
  for (let i = 0; i < 60; i++) {
    const c = addCoupon({ code: randomCode(), kind: 'promo', unit: 'month', amount: 1, expires_at: iso(now + 60 * DAY), note: 'Youth camp Nov 2026', created_at: iso(now - 6 * DAY + i) });
    if (i % 7 === 0) redeem(c, 1, 5 - (i % 5), 5 - (i % 5));
  }
  for (let i = 0; i < 12; i++) {
    const c = addCoupon({ code: randomCode(), kind: 'promo', unit: 'day', amount: 14, expires_at: iso(now - 2 * DAY), note: 'Khalsa School trial', created_at: iso(now - 32 * DAY + i) });
    if (i < 5) redeem(c, 1, 30 - i, 30 - i);
  }

  // Subscriptions (Google Play)
  const subs: SubRow[] = [];
  function addSub(o: {
    plan: 'monthly' | 'yearly' | null;
    state: string;
    startedAgo: number;
    expiresIn: number | null;
    renew?: boolean;
    trial?: boolean;
    test?: boolean;
    checkedAgo?: number;
    integrity?: string;
  }) {
    const started = now - o.startedAgo * DAY - rand() * DAY;
    subs.push({
      token_hash: hex(64),
      product_id: 'nitnem_premium',
      base_plan_id: o.plan,
      state: o.state,
      expiry_time: o.expiresIn === null ? null : iso(now + o.expiresIn * DAY + rand() * DAY * 0.5),
      auto_renewing: o.renew ?? false,
      in_free_trial: o.trial ?? false,
      latest_order_id: o.state === 'INTEGRITY_FAILED' ? null : orderId(),
      test_purchase: o.test ?? false,
      integrity: o.integrity ?? (o.state === 'INTEGRITY_FAILED' ? 'device' : 'ok'),
      first_seen: iso(started),
      verified_at: iso(Math.max(started, now - (o.checkedAgo ?? rand() * 3) * DAY)),
    });
  }
  for (let i = 0; i < 6; i++) addSub({ plan: i % 3 === 0 ? 'monthly' : 'yearly', state: 'SUBSCRIPTION_STATE_ACTIVE', startedAgo: 6 - i, expiresIn: i + 1, renew: i !== 2, trial: true });
  for (let i = 0; i < 30; i++) addSub({ plan: 'monthly', state: 'SUBSCRIPTION_STATE_ACTIVE', startedAgo: 8 + i * 6, expiresIn: 1 + (i * 7) % 29, renew: true });
  for (let i = 0; i < 14; i++) addSub({ plan: 'yearly', state: 'SUBSCRIPTION_STATE_ACTIVE', startedAgo: 9 + i * 20, expiresIn: 30 + i * 23, renew: true });
  for (let i = 0; i < 5; i++) addSub({ plan: i % 2 ? 'yearly' : 'monthly', state: 'SUBSCRIPTION_STATE_CANCELED', startedAgo: 30 + i * 25, expiresIn: 2 + i * 4 });
  addSub({ plan: 'monthly', state: 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD', startedAgo: 95, expiresIn: 3, renew: true });
  addSub({ plan: 'yearly', state: 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD', startedAgo: 370, expiresIn: 5, renew: true });
  addSub({ plan: 'monthly', state: 'SUBSCRIPTION_STATE_ON_HOLD', startedAgo: 130, expiresIn: -4, renew: true });
  addSub({ plan: 'monthly', state: 'SUBSCRIPTION_STATE_ACTIVE', startedAgo: 70, expiresIn: -2, renew: true, checkedAgo: 33 });
  addSub({ plan: 'monthly', state: 'SUBSCRIPTION_STATE_ACTIVE', startedAgo: 44, expiresIn: -1, renew: true, checkedAgo: 31 });
  addSub({ plan: 'monthly', state: 'SUBSCRIPTION_STATE_PENDING', startedAgo: 1, expiresIn: null });
  for (let i = 0; i < 12; i++) addSub({ plan: i % 4 ? 'monthly' : 'yearly', state: 'SUBSCRIPTION_STATE_EXPIRED', startedAgo: 60 + i * 9, expiresIn: -(5 + i * 6) });
  for (let i = 0; i < 3; i++) addSub({ plan: null, state: 'INTEGRITY_FAILED', startedAgo: 2 + i * 9, expiresIn: null, checkedAgo: 2 + i * 9, integrity: i === 1 ? 'not from Play' : 'device' });
  addSub({ plan: 'monthly', state: 'SUBSCRIPTION_STATE_ACTIVE', startedAgo: 3, expiresIn: 2, renew: true, test: true });
  addSub({ plan: 'yearly', state: 'SUBSCRIPTION_STATE_ACTIVE', startedAgo: 12, expiresIn: 1, renew: true, test: true, trial: true });

  // Admins and the accounts that exist (Supabase Auth)
  const accounts: { user_id: string; email: string; last_sign_in_at: string | null }[] = [
    { user_id: adminId, email: 'admin@nitnemtracker.com', last_sign_in_at: iso(now) },
    { user_id: uuid(), email: 'sevadar@nitnemtracker.com', last_sign_in_at: iso(now - 3 * DAY) },
    { user_id: uuid(), email: 'helper@example.com', last_sign_in_at: null },
  ];
  const adminIds = new Map<string, string>([
    [adminId, iso(now - 200 * DAY)],
    [accounts[1].user_id, iso(now - 40 * DAY)],
  ]);

  let refundSyncs = 0;

  // ------------------------------------------------ helpers

  const clone = <T,>(v: T): T => structuredClone(v);
  const wait = () => new Promise<void>((r) => setTimeout(r, 180 + Math.random() * 220));
  const purchaseById = (id: string | null) => (id ? purchases.find((p) => p.id === id) : undefined);

  function withPurchase(c: CouponRow): Coupon {
    const p = purchaseById(c.purchase_id);
    return {
      ...clone(c),
      code_key: codeKey(c.code),
      gift_purchases: p ? { order_id: p.order_id, status: p.status, product_id: p.product_id } : null,
    };
  }

  const byNewest = <T extends { created_at: string; id: string }>(a: T, b: T) =>
    b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id);

  const ilike = (value: string | null, term: string) => !!value && value.toLowerCase().includes(term.toLowerCase());

  function withStatus(r: SubRow, t: number): Subscription {
    const st = accessStatus(r, t);
    return { ...clone(r), access_status: st, has_access: HAS_ACCESS.includes(st) };
  }

  /** The admin_phones view. */
  function phoneRows(t: number): Phone[] {
    const map = new Map<string, Phone>();
    for (const r of redemptions) {
      let p = map.get(r.install_hash);
      if (!p) {
        p = { install_hash: r.install_hash, codes: 0, codes_revoked: 0, access_until: null, has_access: false, first_redeemed: r.redeemed_at, last_redeemed: r.redeemed_at };
        map.set(r.install_hash, p);
      }
      p.codes++;
      if (r.revoked_at) p.codes_revoked++;
      else if (!p.access_until || r.access_until > p.access_until) p.access_until = r.access_until;
      if (r.redeemed_at < p.first_redeemed) p.first_redeemed = r.redeemed_at;
      if (r.redeemed_at > p.last_redeemed) p.last_redeemed = r.redeemed_at;
    }
    for (const p of map.values()) p.has_access = !!p.access_until && new Date(p.access_until).getTime() > t;
    return [...map.values()];
  }

  function adminList(): AdminAccount[] {
    return accounts
      .filter((a) => adminIds.has(a.user_id))
      .map((a) => ({
        user_id: a.user_id,
        email: a.user_id === adminId && user ? user.email : a.email,
        added_at: adminIds.get(a.user_id)!,
        last_sign_in_at: a.last_sign_in_at,
      }))
      .sort((a, b) => a.added_at.localeCompare(b.added_at));
  }

  function markRefunded(p: PurchaseRow) {
    p.status = 'refunded';
    p.refunded_at = iso(Date.now());
    for (const c of coupons) {
      if (c.purchase_id !== p.id) continue;
      c.status = 'disabled';
      for (const r of redemptions) if (r.coupon_id === c.id && !r.revoked_at) r.revoked_at = iso(Date.now());
    }
  }

  // ------------------------------------------------ auth

  let user: AdminUser | null = { id: adminId, email: 'admin@nitnemtracker.com' };
  let userIsAdmin = true;
  const listeners = new Set<(u: AdminUser | null) => void>();
  const emit = () => listeners.forEach((l) => l(user ? { ...user } : null));

  return {
    demo: true,

    async getUser() {
      return user ? { ...user } : null;
    },

    onAuthChange(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },

    async signIn(email, password) {
      await wait();
      if (!email.trim() || !password || password === 'wrong') throw new AdminError(errorMessage(new Error('Invalid login credentials')));
      user = { id: adminId, email: email.trim() };
      userIsAdmin = !/notadmin/i.test(email);
      emit();
    },

    async signOut() {
      user = null;
      emit();
    },

    async isAdmin() {
      await wait();
      return user !== null && userIsAdmin;
    },

    async dashboard() {
      await wait();
      const t = Date.now();
      const refunded = (c: CouponRow) => purchaseById(c.purchase_id)?.status === 'refunded';
      const live = coupons.filter((c) => c.status === 'active' && (!c.expires_at || new Date(c.expires_at).getTime() > t) && !refunded(c));
      const real = purchases.filter((p) => !p.test_purchase);
      const stats: DashboardStats = {
        coupons_total: coupons.length,
        coupons_usable: live.filter((c) => c.redemption_count < c.max_redemptions).length,
        uses_remaining: live.reduce((s, c) => s + c.max_redemptions - c.redemption_count, 0),
        promo_codes: coupons.filter((c) => c.kind === 'promo').length,
        gift_codes: coupons.filter((c) => c.kind === 'gift').length,
        redemptions_total: redemptions.length,
        redemptions_30d: redemptions.filter((r) => new Date(r.redeemed_at).getTime() > t - 30 * DAY).length,
        phones_with_access: new Set(redemptions.filter((r) => !r.revoked_at && new Date(r.access_until).getTime() > t).map((r) => r.install_hash)).size,
        purchases_total: real.length,
        purchases_refunded: real.filter((p) => p.status === 'refunded').length,
        months_sold: real.filter((p) => p.unit === 'month' && p.status === 'paid').reduce((s, p) => s + p.quantity, 0),
        years_sold: real.filter((p) => p.unit === 'year' && p.status === 'paid').reduce((s, p) => s + p.quantity, 0),
        test_purchases: purchases.filter((p) => p.test_purchase).length,
      };
      return stats;
    },

    async syncRefunds() {
      await wait();
      await wait();
      refundSyncs++;
      // The first check finds one refunded gift, to show what happens.
      if (refundSyncs === 1 && yearlyGift.status === 'paid') {
        markRefunded(yearlyGift);
        return { checked: 2, refunded: 1 };
      }
      return { checked: 2, refunded: 0 };
    },

    async listCoupons({ page, search, kind, status }) {
      await wait();
      const t = Date.now();
      const term = search.replace(/[,()*%"\\:]/g, ' ').replace(/\s+/g, ' ').trim();
      const key = codeKey(term);
      // Same steps as the Supabase query: what the server can filter, then the exact status on the page.
      const matching = coupons
        .filter((c) => kind === 'all' || c.kind === kind)
        .filter((c) => !term || ilike(c.code, term) || ilike(c.note, term) || (!!key && codeKey(c.code).includes(key)))
        .filter((c) => {
          if (status === 'refunded') return purchaseById(c.purchase_id)?.status === 'refunded';
          if (status === 'disabled') return c.status === 'disabled';
          if (status === 'expired') return c.status === 'active' && !!c.expires_at && new Date(c.expires_at).getTime() < t;
          if (status === 'usable' || status === 'used up') return c.status === 'active';
          return true;
        })
        .sort(byNewest);
      const from = page * PAGE_SIZE;
      const loaded = matching.slice(from, from + PAGE_SIZE).map(withPurchase);
      const rows = status === 'all' ? loaded : loaded.filter((c) => couponStatus(c, t) === status);
      return { rows, total: matching.length, from, loaded: loaded.length, statusCheckedHere: status !== 'all' && status !== 'refunded' };
    },

    async getCoupon(id) {
      await wait();
      const c = coupons.find((x) => x.id === id);
      if (!c) throw dbError('not_found');
      return withPurchase(c);
    },

    async couponRedemptions(couponId) {
      await wait();
      const all = redemptions.filter((r) => r.coupon_id === couponId).sort((a, b) => b.redeemed_at.localeCompare(a.redeemed_at));
      return { rows: clone(all.slice(0, DETAIL_REDEMPTIONS_LIMIT)), total: all.length };
    },

    async createCoupons(input) {
      await wait();
      const code = (input.code ?? '').trim().toUpperCase() || null;
      if (!['day', 'month', 'year'].includes(input.unit)) throw dbError('bad_unit');
      if (!(input.amount >= 1 && input.amount <= 1200)) throw dbError('bad_amount');
      if (!(input.maxRedemptions >= 1 && input.maxRedemptions <= 1_000_000)) throw dbError('bad_uses');
      if (input.expiresAt && new Date(input.expiresAt).getTime() < Date.now()) throw dbError('bad_expiry');
      const note = input.note?.trim() || null;
      const base = { kind: 'promo' as const, unit: input.unit, amount: input.amount, max_redemptions: input.maxRedemptions, expires_at: input.expiresAt, note };
      if (code) {
        if (!CUSTOM_CODE_PATTERN.test(code)) throw dbError('bad_code');
        if (coupons.some((c) => codeKey(c.code) === codeKey(code))) throw dbError('code_taken');
        return [withPurchase(addCoupon({ ...base, code, created_at: iso(Date.now()) }))];
      }
      const count = input.count ?? 0;
      if (!(count >= 1 && count <= 1000)) throw dbError('bad_count');
      const t = Date.now();
      return Array.from({ length: count }, (_, i) => withPurchase(addCoupon({ ...base, code: randomCode(), created_at: iso(t + i) })));
    },

    async updateCoupon(id, changes) {
      await wait();
      const c = coupons.find((x) => x.id === id);
      if (!c) throw dbError('not_found');
      if (changes.maxRedemptions !== undefined && changes.maxRedemptions < Math.max(c.redemption_count, 1)) throw dbError('uses_below_used');
      if (changes.status) c.status = changes.status;
      if (changes.clearExpiry) c.expires_at = null;
      else if (changes.expiresAt) c.expires_at = changes.expiresAt;
      if (changes.maxRedemptions !== undefined) c.max_redemptions = changes.maxRedemptions;
      if (changes.note !== undefined) c.note = changes.note.trim() || null;
      const { gift_purchases: _embed, ...row } = withPurchase(c);
      return row;
    },

    async setRedemptionRevoked(id, revoked) {
      await wait();
      const r = redemptions.find((x) => x.id === id);
      if (!r) throw dbError('not_found');
      r.revoked_at = revoked ? r.revoked_at ?? iso(Date.now()) : null;
      return clone(r);
    },

    async releaseRedemption(id) {
      await wait();
      const i = redemptions.findIndex((x) => x.id === id);
      if (i < 0) throw dbError('not_found');
      const [r] = redemptions.splice(i, 1);
      const c = coupons.find((x) => x.id === r.coupon_id);
      if (c) c.redemption_count = Math.max(c.redemption_count - 1, 0);
    },

    async listPurchases({ page, search, status }) {
      await wait();
      const term = search.replace(/[,()*%"\\:]/g, ' ').trim();
      const matching = purchases
        .filter((p) => !term || ilike(p.order_id, term))
        .filter((p) => status === 'all' || (status === 'test' ? p.test_purchase : p.status === status))
        .sort(byNewest);
      const from = page * PAGE_SIZE;
      const rows: GiftPurchase[] = matching.slice(from, from + PAGE_SIZE).map(({ token_hash: _hash, ...p }) => ({
        ...clone(p),
        coupons: coupons
          .filter((c) => c.purchase_id === p.id)
          .map((c) => ({ code: c.code, amount: c.amount, unit: c.unit, redemption_count: c.redemption_count, max_redemptions: c.max_redemptions, status: c.status }))
          .sort((a, b) => a.code.localeCompare(b.code)),
      }));
      return { rows, total: matching.length, from };
    },

    async listRedemptions({ page, state }) {
      await wait();
      const t = Date.now();
      const matching = redemptions
        .filter((r) => state === 'all' || redemptionState(r, t) === state)
        .sort((a, b) => b.redeemed_at.localeCompare(a.redeemed_at) || a.id.localeCompare(b.id));
      const from = page * PAGE_SIZE;
      const rows = matching.slice(from, from + PAGE_SIZE).map((r) => {
        const c = coupons.find((x) => x.id === r.coupon_id);
        return { ...clone(r), coupons: c ? { code: c.code, kind: c.kind, unit: c.unit, amount: c.amount } : null };
      });
      return { rows, total: matching.length, from };
    },

    async subscriptionStats() {
      await wait();
      const t = Date.now();
      const rows = subs.map((r) => withStatus(r, t));
      const real = rows.filter((r) => !r.test_purchase);
      const live = real.filter((r) => r.has_access);
      const renews = (r: Subscription) => r.auto_renewing && r.state !== 'SUBSCRIPTION_STATE_CANCELED';
      const soon = (r: Subscription) => !!r.expiry_time && new Date(r.expiry_time).getTime() < t + 7 * DAY;
      const stats: SubscriptionStats = {
        with_access: live.length,
        in_trial: live.filter((r) => r.access_status === 'trial').length,
        paying: live.filter((r) => r.access_status !== 'trial').length,
        monthly: live.filter((r) => r.base_plan_id === 'monthly').length,
        yearly: live.filter((r) => r.base_plan_id === 'yearly').length,
        renewing: live.filter(renews).length,
        not_renewing: live.filter((r) => !renews(r)).length,
        payment_issue: real.filter((r) => r.access_status === 'payment_issue' || r.access_status === 'on_hold').length,
        ending_7d: live.filter((r) => !renews(r) && soon(r)).length,
        trials_ending_7d: live.filter((r) => r.access_status === 'trial' && soon(r)).length,
        not_checked: real.filter((r) => r.access_status === 'not_checked').length,
        new_30d: real.filter((r) => new Date(r.first_seen).getTime() > t - 30 * DAY && r.access_status !== 'refused').length,
        refused_30d: rows.filter((r) => r.access_status === 'refused' && new Date(r.verified_at).getTime() > t - 30 * DAY).length,
        test_with_access: rows.filter((r) => r.test_purchase && r.has_access).length,
        records: rows.length,
      };
      return stats;
    },

    async listSubscriptions({ page, search, filter }) {
      await wait();
      const t = Date.now();
      const term = search.replace(/[,()*%"\\:]/g, ' ').trim();
      const matching = subs
        .map((r) => withStatus(r, t))
        .filter((r) => {
          if (filter === 'access') return r.has_access;
          if (filter === 'trial') return r.access_status === 'trial';
          if (filter === 'ending') return r.access_status === 'ending';
          if (filter === 'issue') return r.access_status === 'payment_issue' || r.access_status === 'on_hold';
          if (filter === 'none') return !r.has_access && r.access_status !== 'refused';
          if (filter === 'refused') return r.access_status === 'refused';
          if (filter === 'test') return r.test_purchase;
          return true;
        })
        .filter((r) => !term || ilike(r.latest_order_id, term))
        .sort((a, b) => b.first_seen.localeCompare(a.first_seen) || a.token_hash.localeCompare(b.token_hash));
      const from = page * PAGE_SIZE;
      return { rows: matching.slice(from, from + PAGE_SIZE), total: matching.length, from };
    },

    async listPhones({ page, search, filter }) {
      await wait();
      const t = Date.now();
      const term = phoneSearch(search);
      const matching = phoneRows(t)
        .filter((p) => filter === 'all' || (filter === 'access' ? p.has_access : !p.has_access))
        .filter((p) => !term || p.install_hash.startsWith(term))
        .sort((a, b) => b.last_redeemed.localeCompare(a.last_redeemed) || a.install_hash.localeCompare(b.install_hash));
      const from = page * PAGE_SIZE;
      return { rows: matching.slice(from, from + PAGE_SIZE), total: matching.length, from };
    },

    async getPhone(installHash) {
      await wait();
      const p = phoneRows(Date.now()).find((x) => x.install_hash === installHash);
      if (!p) throw dbError('not_found');
      return p;
    },

    async phoneRedemptions(installHash) {
      await wait();
      return redemptions
        .filter((r) => r.install_hash === installHash)
        .sort((a, b) => b.redeemed_at.localeCompare(a.redeemed_at))
        .slice(0, DETAIL_REDEMPTIONS_LIMIT)
        .map((r) => {
          const c = coupons.find((x) => x.id === r.coupon_id);
          return { ...clone(r), coupons: c ? { code: c.code, kind: c.kind, unit: c.unit, amount: c.amount } : null };
        });
    },

    async grantAccess(installHash, input) {
      await wait();
      if (!['day', 'month', 'year'].includes(input.unit)) throw dbError('bad_unit');
      if (!(input.amount >= 1 && input.amount <= 1200)) throw dbError('bad_amount');
      if (!redemptions.some((r) => r.install_hash === installHash)) throw dbError('not_found');
      const t = Date.now();
      const note = `Given to phone ${installHash.slice(0, 8)}${input.note?.trim() ? `: ${input.note.trim()}` : ''}`;
      const c = addCoupon({ code: randomCode(), kind: 'promo', unit: input.unit, amount: input.amount, note, created_at: iso(t) });
      const base = Math.max(t, ...redemptions.filter((r) => r.install_hash === installHash && !r.revoked_at).map((r) => new Date(r.access_until).getTime()));
      const until = iso(addInterval(base, input.unit, input.amount));
      redemptions.push({ id: uuid(), coupon_id: c.id, install_hash: installHash, redeemed_at: iso(t), access_until: until, revoked_at: null });
      c.redemption_count = 1;
      return { accessUntil: until, code: c.code };
    },

    async listAdmins() {
      await wait();
      return adminList();
    },

    async addAdmin(email) {
      await wait();
      const a = accounts.find((x) => x.email.toLowerCase() === email.trim().toLowerCase());
      if (!a) throw new NoAccountError(errorMessage(new Error('user_not_found')));
      if (!adminIds.has(a.user_id)) adminIds.set(a.user_id, iso(Date.now()));
      return adminList().find((x) => x.user_id === a.user_id)!;
    },

    async createAdmin(email, password) {
      await wait();
      const e = email.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new AdminError("That doesn't look like an email address.");
      if (password.length < 8) throw new AdminError('Choose a temporary password of at least 8 characters.');
      if (accounts.some((x) => x.email.toLowerCase() === e.toLowerCase())) throw new AdminError('That email already has an account. Add it by email instead.');
      const a = { user_id: uuid(), email: e, last_sign_in_at: null };
      accounts.push(a);
      adminIds.set(a.user_id, iso(Date.now()));
    },

    async removeAdmin(userId) {
      await wait();
      if (userId === adminId) throw dbError('cannot_remove_self');
      if (!adminIds.delete(userId)) throw dbError('not_found');
    },

    async changePassword(password) {
      await wait();
      if (password.length < 6) throw new AdminError(errorMessage(new Error('Password should be at least 6 characters.')));
    },

    backendHost: 'demo',
  };
}
