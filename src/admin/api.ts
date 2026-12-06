// All data access for the admin panel. The pages only talk to an AdminApi; loadAdminApi() picks the real one (Supabase,
// signed in as an admin) or, in development with ?demo in the URL, an in-memory one with sample data (demoApi.ts,
// which a production build leaves out).

import { createClient, FunctionsFetchError, FunctionsHttpError, type User } from '@supabase/supabase-js';
import {
  couponStatus,
  type AdminAccount,
  type Coupon,
  type CouponKind,
  type CouponStatus,
  type DashboardStats,
  type GiftPurchase,
  type Phone,
  type Redemption,
  type RedemptionState,
  type Subscription,
  type SubscriptionStats,
  type Unit,
} from './model';

export const PAGE_SIZE = 50;
/** The most redemptions loaded for one code in its detail panel. */
export const DETAIL_REDEMPTIONS_LIMIT = 200;

export interface AdminUser {
  id: string;
  email: string;
}

export interface Page<T> {
  rows: T[];
  /** Rows matching on the server, over all pages. */
  total: number;
  /** Index of the first row of this page. */
  from: number;
}

export interface CouponQuery {
  page: number;
  search: string;
  kind: 'all' | CouponKind;
  status: 'all' | CouponStatus;
}

export interface CouponPage extends Page<Coupon> {
  /** Rows the server sent for this page before the status was checked here. */
  loaded: number;
  /** The status filter was finished in the browser, so a page can show fewer rows than it loaded. */
  statusCheckedHere: boolean;
}

export interface PurchaseQuery {
  page: number;
  search: string;
  status: 'all' | 'paid' | 'refunded' | 'test';
}

export interface RedemptionQuery {
  page: number;
  state: 'all' | RedemptionState;
}

export type SubscriptionFilter = 'all' | 'access' | 'trial' | 'ending' | 'issue' | 'none' | 'refused' | 'test';

export interface SubscriptionQuery {
  page: number;
  /** Part of a Google order number (GPA.…). */
  search: string;
  filter: SubscriptionFilter;
}

export interface PhoneQuery {
  page: number;
  /** The start of a phone ID. */
  search: string;
  filter: 'all' | 'access' | 'none';
}

export interface GrantInput {
  unit: Unit;
  amount: number;
  note: string | null;
}

export interface CreateCouponsInput {
  /** One custom code (e.g. SANGAT2026), or null for `count` random NT-XXXX-XXXX-XXXX codes. */
  code: string | null;
  count: number | null;
  unit: Unit;
  amount: number;
  maxRedemptions: number;
  /** ISO time, or null for no expiry. */
  expiresAt: string | null;
  note: string | null;
}

/** Fields left out are not changed. A note of '' clears it. */
export interface CouponChanges {
  status?: 'active' | 'disabled';
  expiresAt?: string;
  clearExpiry?: boolean;
  maxRedemptions?: number;
  note?: string;
}

export interface AdminApi {
  readonly demo: boolean;
  getUser(): Promise<AdminUser | null>;
  /** Calls back on every sign-in, sign-out and token refresh; returns an unsubscribe function. */
  onAuthChange(cb: (user: AdminUser | null) => void): () => void;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  isAdmin(): Promise<boolean>;
  dashboard(): Promise<DashboardStats>;
  syncRefunds(): Promise<{ checked: number; refunded: number }>;
  listCoupons(q: CouponQuery): Promise<CouponPage>;
  getCoupon(id: string): Promise<Coupon>;
  couponRedemptions(couponId: string): Promise<{ rows: Redemption[]; total: number }>;
  createCoupons(input: CreateCouponsInput): Promise<Coupon[]>;
  updateCoupon(id: string, changes: CouponChanges): Promise<Coupon>;
  setRedemptionRevoked(id: string, revoked: boolean): Promise<Redemption>;
  releaseRedemption(id: string): Promise<void>;
  listPurchases(q: PurchaseQuery): Promise<Page<GiftPurchase>>;
  listRedemptions(q: RedemptionQuery): Promise<Page<Redemption>>;

  subscriptionStats(): Promise<SubscriptionStats>;
  listSubscriptions(q: SubscriptionQuery): Promise<Page<Subscription>>;
  listPhones(q: PhoneQuery): Promise<Page<Phone>>;
  getPhone(installHash: string): Promise<Phone>;
  /** Every code one phone used, latest first. */
  phoneRedemptions(installHash: string): Promise<Redemption[]>;
  /** Gives a phone more time; answers the new end of its time and the single-use code made for it. */
  grantAccess(installHash: string, input: GrantInput): Promise<{ accessUntil: string; code: string }>;

  listAdmins(): Promise<AdminAccount[]>;
  /** Makes an existing account an admin. Throws NoAccountError when no account has that email. */
  addAdmin(email: string): Promise<AdminAccount>;
  /** Makes a new, confirmed account with a temporary password, and makes it an admin. */
  createAdmin(email: string, password: string): Promise<void>;
  removeAdmin(userId: string): Promise<void>;
  changePassword(password: string): Promise<void>;
  /** The Supabase project the panel talks to, e.g. "abcd.supabase.co" (or "demo"). */
  readonly backendHost: string;
}

// ---------------------------------------------------------------- errors

/** An error whose message is already fit to show. */
export class AdminError extends Error {}

/** addAdmin(): no account has that email yet (createAdmin() can make one). */
export class NoAccountError extends AdminError {}

const DB_MESSAGES: Record<string, string> = {
  not_admin: "This account isn't an admin.",
  code_taken: 'That code is already in use. Choose another one.',
  bad_code: 'A custom code must be 4 to 30 characters: letters A–Z, digits 0–9 and dashes, starting with a letter or digit.',
  bad_unit: 'Choose days, months or years.',
  bad_amount: 'The time a code gives must be between 1 and 1,200.',
  bad_uses: 'Uses per code must be between 1 and 1,000,000.',
  bad_expiry: 'The expiry date is in the past. Choose a later date, or no expiry.',
  bad_count: 'You can make between 1 and 1,000 random codes at a time.',
  uses_below_used: "The number of uses can't be lower than the number of times the code has already been used.",
  not_found: 'That item no longer exists. Refresh the page and try again.',
  bad_status: 'That status is not allowed.',
  user_not_found: 'No account has that email yet.',
  cannot_remove_self: "You can't remove yourself. Ask another admin to do it.",
  grant_failed: "Couldn't give the time. Refresh the page and try again.",
};

const FUNCTION_MESSAGES: Record<string, string> = {
  'admins only': "This account isn't an admin.",
  'sign in first': 'Your session has ended. Sign in again.',
  'backend not configured': "The refund check isn't set up on the server yet (its Google service account is missing).",
  'Google unavailable': "Couldn't reach Google. Try again in a few minutes.",
  'Google Play unavailable': "Couldn't reach Google Play. Try again in a few minutes.",
  'database unavailable': "The database didn't answer. Try again in a few minutes.",
  'bad email': "That doesn't look like an email address.",
  'weak password': 'Choose a temporary password of at least 8 characters.',
  'account exists': 'That email already has an account. Add it by email instead.',
  'auth unavailable': "Couldn't make the account. Try again in a few minutes.",
  'account made, not admin': 'The account was made, but making it an admin failed. Add it again by email.',
};

/** A message fit to show for anything thrown by the data layer. */
export function errorMessage(e: unknown): string {
  if (e instanceof AdminError) return e.message;
  const raw = (e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message) : String(e)).trim();
  if (DB_MESSAGES[raw]) return DB_MESSAGES[raw];
  if (/invalid login credentials/i.test(raw)) return 'Wrong email or password.';
  if (/email not confirmed/i.test(raw)) return 'This email address has not been confirmed yet.';
  if (/jwt expired|invalid jwt|refresh token/i.test(raw)) return 'Your session has ended. Sign in again.';
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(raw)) {
    return "Can't reach the server. Check your connection and try again.";
  }
  if (/rate limit|too many requests/i.test(raw)) return 'Too many attempts. Wait a minute and try again.';
  if (/should be different from the old password/i.test(raw)) return 'Choose a password different from your current one.';
  if (/password should (be at least|contain)|weak password/i.test(raw)) return 'That password is too weak. Use at least 8 characters.';
  if (/reauthenticat/i.test(raw)) return 'For safety, sign out and in again, then change your password.';
  return raw ? `Something went wrong: ${raw}` : 'Something went wrong. Try again.';
}

function fail(error: unknown): never {
  throw new AdminError(errorMessage(error));
}

/** An error from supabase.functions.invoke, as a message: the admin functions answer { error: "..." } when they refuse. */
async function functionError(error: unknown, fn: string, what: string): Promise<AdminError> {
  let message = '';
  if (error instanceof FunctionsHttpError) {
    try {
      const body = await (error.context as Response).json();
      message = typeof body?.error === 'string' ? body.error : '';
    } catch {
      // not JSON
    }
  } else if (error instanceof FunctionsFetchError) {
    return new AdminError(`Couldn't reach ${what}. Is the ${fn} function deployed?`);
  }
  const What = what[0].toUpperCase() + what.slice(1);
  return new AdminError(FUNCTION_MESSAGES[message] ?? (message ? `${What} failed: ${message}` : errorMessage(error)));
}

// ---------------------------------------------------------------- loading

export type ApiLoad =
  | { status: 'ready'; api: AdminApi }
  | { status: 'not_configured'; reason: string };

export async function loadAdminApi(): Promise<ApiLoad> {
  if (import.meta.env.DEV && new URLSearchParams(window.location.search).has('demo')) {
    const { createDemoApi } = await import('./demoApi');
    return { status: 'ready', api: createDemoApi() };
  }
  // The placeholders from .env.example count as missing.
  const setting = (v: unknown) => (String(v ?? '').trim().includes('YOUR_') ? '' : String(v ?? '').trim());
  const url = setting(import.meta.env.VITE_SUPABASE_URL);
  const anonKey = setting(import.meta.env.VITE_SUPABASE_ANON_KEY);
  const missing = [!url && 'VITE_SUPABASE_URL', !anonKey && 'VITE_SUPABASE_ANON_KEY'].filter(Boolean);
  if (missing.length) return { status: 'not_configured', reason: `Missing ${missing.join(' and ')}.` };
  try {
    return { status: 'ready', api: createSupabaseApi(url, anonKey) };
  } catch (e) {
    return { status: 'not_configured', reason: errorMessage(e) };
  }
}

// ---------------------------------------------------------------- Supabase

/** Text safe to put inside a PostgREST filter value (commas, brackets and wildcards have meanings there). */
function filterText(s: string): string {
  return s.replace(/[,()*%"\\:]/g, ' ').replace(/\s+/g, ' ').trim();
}

/** A phone ID typed in a search box, as the start of an install hash (lower-case hex), or '' if it can't be one. */
export function phoneSearch(s: string): string {
  const t = s.trim().toLowerCase();
  return /^[0-9a-f]{1,64}$/.test(t) ? t : '';
}

function toUser(u: User | null | undefined): AdminUser | null {
  return u ? { id: u.id, email: u.email ?? '' } : null;
}

function createSupabaseApi(url: string, anonKey: string): AdminApi {
  const sb = createClient(url, anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });

  async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
    const { data, error } = await sb.rpc(fn, args);
    if (error) fail(error);
    return data as T;
  }

  return {
    demo: false,

    async getUser() {
      const { data, error } = await sb.auth.getSession();
      if (error) fail(error);
      return toUser(data.session?.user);
    },

    onAuthChange(cb) {
      // No awaiting Supabase calls inside this callback (supabase-js holds a lock while it runs).
      const { data } = sb.auth.onAuthStateChange((_event, session) => cb(toUser(session?.user)));
      return () => data.subscription.unsubscribe();
    },

    async signIn(email, password) {
      const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
      if (error) fail(error);
    },

    async signOut() {
      const { error } = await sb.auth.signOut();
      if (error) fail(error);
    },

    isAdmin: () => rpc<boolean>('is_admin').then((v) => v === true),

    dashboard: () => rpc<DashboardStats>('admin_dashboard'),

    async syncRefunds() {
      const { data, error } = await sb.functions.invoke('admin-sync-refunds', { body: { days: 30 } });
      if (error) throw await functionError(error, 'admin-sync-refunds', 'the refund check');
      const result = (data ?? {}) as { ok?: boolean; checked?: number; refunded?: number };
      if (!result.ok) throw new AdminError('The refund check did not finish. Try again.');
      return { checked: result.checked ?? 0, refunded: result.refunded ?? 0 };
    },

    async listCoupons({ page, search, kind, status }) {
      const from = page * PAGE_SIZE;
      const embed = status === 'refunded'
        ? 'gift_purchases!inner(order_id,status,product_id)'
        : 'gift_purchases(order_id,status,product_id)';
      let q = sb.from('coupons').select(`*, ${embed}`, { count: 'exact' });
      if (kind !== 'all') q = q.eq('kind', kind);
      const term = filterText(search);
      if (term) {
        const key = term.toUpperCase().replace(/[^A-Z0-9]/g, '');
        const parts = [`code.ilike.*${term}*`, `note.ilike.*${term}*`];
        if (key) parts.push(`code_key.ilike.*${key}*`);
        q = q.or(parts.join(','));
      }
      // The server narrows by what plain filters can say; the exact status (which compares two columns, or needs the
      // purchase) is checked below on the rows of this page.
      const nowIso = new Date().toISOString();
      if (status === 'refunded') q = q.eq('gift_purchases.status', 'refunded');
      if (status === 'disabled') q = q.eq('status', 'disabled');
      if (status === 'expired') q = q.eq('status', 'active').lt('expires_at', nowIso);
      if (status === 'usable' || status === 'used up') q = q.eq('status', 'active');
      const { data, error, count } = await q
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, from + PAGE_SIZE - 1);
      if (error) fail(error);
      const loaded = (data ?? []) as unknown as Coupon[];
      const now = Date.now();
      const rows = status === 'all' ? loaded : loaded.filter((c) => couponStatus(c, now) === status);
      return { rows, total: count ?? loaded.length, from, loaded: loaded.length, statusCheckedHere: status !== 'all' && status !== 'refunded' };
    },

    async getCoupon(id) {
      const { data, error } = await sb
        .from('coupons')
        .select('*, gift_purchases(order_id,status,product_id)')
        .eq('id', id)
        .maybeSingle();
      if (error) fail(error);
      if (!data) throw new AdminError(errorMessage(new Error('not_found')));
      return data as unknown as Coupon;
    },

    async couponRedemptions(couponId) {
      const { data, error, count } = await sb
        .from('coupon_redemptions')
        .select('*', { count: 'exact' })
        .eq('coupon_id', couponId)
        .order('redeemed_at', { ascending: false })
        .limit(DETAIL_REDEMPTIONS_LIMIT);
      if (error) fail(error);
      const rows = (data ?? []) as Redemption[];
      return { rows, total: count ?? rows.length };
    },

    createCoupons: (input) =>
      rpc<Coupon[]>('admin_create_coupons', {
        p_code: input.code,
        p_count: input.code ? null : input.count,
        p_unit: input.unit,
        p_amount: input.amount,
        p_max_redemptions: input.maxRedemptions,
        p_expires_at: input.expiresAt,
        p_note: input.note,
      }).then((rows) => rows ?? []),

    updateCoupon: (id, changes) =>
      rpc<Coupon>('admin_update_coupon', {
        p_id: id,
        p_status: changes.status ?? null,
        p_expires_at: changes.expiresAt ?? null,
        p_clear_expiry: changes.clearExpiry === true,
        p_max_redemptions: changes.maxRedemptions ?? null,
        p_note: changes.note ?? null,
      }),

    setRedemptionRevoked: (id, revoked) =>
      rpc<Redemption>('admin_set_redemption_revoked', { p_id: id, p_revoked: revoked }),

    releaseRedemption: (id) => rpc<null>('admin_release_redemption', { p_id: id }).then(() => undefined),

    async listPurchases({ page, search, status }) {
      const from = page * PAGE_SIZE;
      let q = sb
        .from('gift_purchases')
        .select('*, coupons(code, amount, unit, redemption_count, max_redemptions, status)', { count: 'exact' });
      const term = filterText(search);
      if (term) q = q.ilike('order_id', `%${term}%`);
      if (status === 'paid' || status === 'refunded') q = q.eq('status', status);
      if (status === 'test') q = q.eq('test_purchase', true);
      const { data, error, count } = await q
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, from + PAGE_SIZE - 1);
      if (error) fail(error);
      const rows = (data ?? []) as unknown as GiftPurchase[];
      for (const p of rows) p.coupons = [...(p.coupons ?? [])].sort((a, b) => a.code.localeCompare(b.code));
      return { rows, total: count ?? rows.length, from };
    },

    async listRedemptions({ page, state }) {
      const from = page * PAGE_SIZE;
      const nowIso = new Date().toISOString();
      let q = sb.from('coupon_redemptions').select('*, coupons(code, kind, unit, amount)', { count: 'exact' });
      if (state === 'active') q = q.is('revoked_at', null).gt('access_until', nowIso);
      if (state === 'ended') q = q.is('revoked_at', null).lte('access_until', nowIso);
      if (state === 'revoked') q = q.not('revoked_at', 'is', null);
      const { data, error, count } = await q
        .order('redeemed_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, from + PAGE_SIZE - 1);
      if (error) fail(error);
      const rows = (data ?? []) as unknown as Redemption[];
      return { rows, total: count ?? rows.length, from };
    },

    subscriptionStats: () => rpc<SubscriptionStats>('admin_subscription_stats'),

    async listSubscriptions({ page, search, filter }) {
      const from = page * PAGE_SIZE;
      // access_status and has_access are computed by the database (functions of the row), and filter like columns.
      let q = sb.from('subscriptions').select('*, access_status, has_access', { count: 'exact' });
      if (filter === 'access') q = q.eq('has_access', true);
      if (filter === 'trial') q = q.eq('access_status', 'trial');
      if (filter === 'ending') q = q.eq('access_status', 'ending');
      if (filter === 'issue') q = q.in('access_status', ['payment_issue', 'on_hold']);
      if (filter === 'none') q = q.eq('has_access', false).neq('access_status', 'refused');
      if (filter === 'refused') q = q.eq('access_status', 'refused');
      if (filter === 'test') q = q.eq('test_purchase', true);
      const term = filterText(search);
      if (term) q = q.ilike('latest_order_id', `%${term}%`);
      const { data, error, count } = await q
        .order('first_seen', { ascending: false })
        .order('token_hash', { ascending: true })
        .range(from, from + PAGE_SIZE - 1);
      if (error) fail(error);
      const rows = (data ?? []) as unknown as Subscription[];
      return { rows, total: count ?? rows.length, from };
    },

    async listPhones({ page, search, filter }) {
      const from = page * PAGE_SIZE;
      let q = sb.from('admin_phones').select('*', { count: 'exact' });
      if (filter === 'access') q = q.eq('has_access', true);
      if (filter === 'none') q = q.eq('has_access', false);
      const term = phoneSearch(search);
      if (term) q = q.like('install_hash', `${term}%`);
      const { data, error, count } = await q
        .order('last_redeemed', { ascending: false })
        .order('install_hash', { ascending: true })
        .range(from, from + PAGE_SIZE - 1);
      if (error) fail(error);
      const rows = (data ?? []) as Phone[];
      return { rows, total: count ?? rows.length, from };
    },

    async getPhone(installHash) {
      const { data, error } = await sb.from('admin_phones').select('*').eq('install_hash', installHash).maybeSingle();
      if (error) fail(error);
      if (!data) throw new AdminError(errorMessage(new Error('not_found')));
      return data as Phone;
    },

    async phoneRedemptions(installHash) {
      const { data, error } = await sb
        .from('coupon_redemptions')
        .select('*, coupons(code, kind, unit, amount)')
        .eq('install_hash', installHash)
        .order('redeemed_at', { ascending: false })
        .limit(DETAIL_REDEMPTIONS_LIMIT);
      if (error) fail(error);
      return (data ?? []) as unknown as Redemption[];
    },

    async grantAccess(installHash, input) {
      const r = await rpc<{ ok: boolean; access_until: string; code: string }>('admin_grant_access', {
        p_install_hash: installHash,
        p_unit: input.unit,
        p_amount: input.amount,
        p_note: input.note,
      });
      return { accessUntil: r.access_until, code: r.code };
    },

    listAdmins: () => rpc<AdminAccount[]>('admin_list_admins').then((rows) => rows ?? []),

    async addAdmin(email) {
      const { data, error } = await sb.rpc('admin_add_admin', { p_email: email.trim() });
      if (error) {
        if (error.message === 'user_not_found') throw new NoAccountError(errorMessage(error));
        fail(error);
      }
      const row = ((data ?? []) as AdminAccount[])[0];
      if (!row) throw new AdminError(errorMessage(new Error('not_found')));
      return row;
    },

    async createAdmin(email, password) {
      const { data, error } = await sb.functions.invoke('admin-create-admin', { body: { email: email.trim(), password } });
      if (error) throw await functionError(error, 'admin-create-admin', 'making the account');
      if (!(data as { ok?: boolean } | null)?.ok) throw new AdminError("Couldn't make the account. Try again.");
    },

    removeAdmin: (userId) => rpc<null>('admin_remove_admin', { p_user_id: userId }).then(() => undefined),

    async changePassword(password) {
      const { error } = await sb.auth.updateUser({ password });
      if (error) fail(error);
    },

    backendHost: (() => {
      try {
        return new URL(url).host;
      } catch {
        return url;
      }
    })(),
  };
}
