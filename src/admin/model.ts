// Shapes of the gift and coupon tables (see TaskLock/supabase/migrations/20261119000000_gifts_and_coupons.sql)
// and the rules the admin panel shows them by. Shared by the real (Supabase) and the demo data source.

export type Unit = 'day' | 'month' | 'year';
export type CouponKind = 'gift' | 'promo';

export interface PurchaseRef {
  order_id: string | null;
  status: 'paid' | 'refunded';
  product_id: string;
}

export interface Coupon {
  id: string;
  code: string;
  code_key: string;
  kind: CouponKind;
  unit: Unit;
  amount: number;
  max_redemptions: number;
  redemption_count: number;
  status: 'active' | 'disabled';
  expires_at: string | null;
  purchase_id: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
  /** Embedded gift purchase (null for promo codes). */
  gift_purchases?: PurchaseRef | null;
}

export interface Redemption {
  id: string;
  coupon_id: string;
  install_hash: string;
  redeemed_at: string;
  access_until: string;
  revoked_at: string | null;
  /** Embedded coupon, on the Redemptions page. */
  coupons?: { code: string; kind: CouponKind; unit: Unit; amount: number } | null;
}

export interface PurchaseCoupon {
  code: string;
  amount: number;
  unit: Unit;
  redemption_count: number;
  max_redemptions: number;
  status: 'active' | 'disabled';
}

export interface GiftPurchase {
  id: string;
  order_id: string | null;
  product_id: string;
  unit: 'month' | 'year';
  quantity: number;
  split: 'single' | 'separate';
  status: 'paid' | 'refunded';
  test_purchase: boolean;
  purchased_at: string | null;
  refunded_at: string | null;
  created_at: string;
  coupons: PurchaseCoupon[];
}

export interface DashboardStats {
  coupons_total: number;
  coupons_usable: number;
  uses_remaining: number;
  promo_codes: number;
  gift_codes: number;
  redemptions_total: number;
  redemptions_30d: number;
  phones_with_access: number;
  purchases_total: number;
  purchases_refunded: number;
  months_sold: number;
  years_sold: number;
  test_purchases: number;
}

export type CouponStatus = 'usable' | 'used up' | 'expired' | 'disabled' | 'refunded';
export const COUPON_STATUSES: CouponStatus[] = ['usable', 'used up', 'expired', 'disabled', 'refunded'];

export type RedemptionState = 'active' | 'ended' | 'revoked';
export const REDEMPTION_STATES: RedemptionState[] = ['active', 'ended', 'revoked'];

/** One word for a coupon, in this priority: refunded > disabled > expired > used up > usable. */
export function couponStatus(c: Coupon, now: number = Date.now()): CouponStatus {
  if (c.gift_purchases?.status === 'refunded') return 'refunded';
  if (c.status === 'disabled') return 'disabled';
  if (c.expires_at && new Date(c.expires_at).getTime() < now) return 'expired';
  if (c.redemption_count >= c.max_redemptions) return 'used up';
  return 'usable';
}

export function redemptionState(r: Redemption, now: number = Date.now()): RedemptionState {
  if (r.revoked_at) return 'revoked';
  return new Date(r.access_until).getTime() > now ? 'active' : 'ended';
}

const UNIT_WORD: Record<Unit, [string, string]> = {
  day: ['day', 'days'],
  month: ['month', 'months'],
  year: ['year', 'years'],
};

/** "1 month", "3 months", "14 days", "1 year". */
export function gives(amount: number, unit: Unit): string {
  const [one, many] = UNIT_WORD[unit] ?? [unit, unit];
  return `${amount.toLocaleString('en-GB')} ${amount === 1 ? one : many}`;
}

/** The gift products in the app: a month or a year (any number, chosen on Google Play's screen), or 2 or 4 years. */
const PRODUCT_NAMES: Record<string, string> = {
  gift_month: 'Monthly gift',
  gift_year: 'Yearly gift',
  gift_year_2: '2-year gift',
  gift_year_4: '4-year gift',
};

export function productName(productId: string): string {
  return PRODUCT_NAMES[productId] ?? productId;
}

export function splitName(split: string): string {
  return split === 'single' ? 'One code' : split === 'separate' ? 'One code each' : split;
}

/** The phone, as shown: the first 8 characters of its install hash. */
export function phoneId(installHash: string): string {
  return installHash.slice(0, 8);
}

/** Custom promo codes: 4–30 characters, A–Z, 0–9 and dashes, not starting with a dash (as the database checks). */
export const CUSTOM_CODE_PATTERN = /^[A-Z0-9][A-Z0-9-]{3,29}$/;

// ---------------------------------------------------------------- subscriptions, phones, admins
// (TaskLock/supabase/migrations/20261110000000_subscriptions.sql and 20261130000000_admin_panel.sql)

/** What a subscription means now, as the database's access_status() says (see the migration for each word). */
export type SubStatus =
  | 'trial'
  | 'renewing'
  | 'ending'
  | 'payment_issue'
  | 'not_checked'
  | 'on_hold'
  | 'paused'
  | 'pending'
  | 'refused'
  | 'ended';

export const SUB_STATUS_LABEL: Record<SubStatus, string> = {
  trial: 'Free trial',
  renewing: 'Active',
  ending: "Won't renew",
  payment_issue: 'Payment issue',
  not_checked: 'Renewal not seen',
  on_hold: 'On hold',
  paused: 'Paused',
  pending: 'Pending',
  refused: 'Refused',
  ended: 'Ended',
};

export const SUB_STATUS_HELP: Record<SubStatus, string> = {
  trial: 'In the free trial. Google charges when it ends unless they cancel.',
  renewing: 'Paid and renews automatically.',
  ending: 'Paid, but they turned off renewing: access ends on the date shown.',
  payment_issue: 'A renewal payment failed. They keep access while Google retries.',
  not_checked: "Renews automatically, but the app hasn't checked since the renewal date. It checks when it's opened.",
  on_hold: 'A renewal payment failed and the grace period is over: no access until they fix the payment.',
  paused: 'Paused by the subscriber in Google Play.',
  pending: 'The purchase is waiting for payment (for example cash at a shop).',
  refused: 'The Play Integrity check failed, so the purchase was not looked at (a copy from outside Play, or a rooted phone).',
  ended: 'Expired, cancelled, refunded or replaced.',
};

export interface Subscription {
  token_hash: string;
  product_id: string;
  base_plan_id: string | null;
  state: string;
  expiry_time: string | null;
  auto_renewing: boolean;
  in_free_trial: boolean;
  latest_order_id: string | null;
  test_purchase: boolean;
  integrity: string | null;
  first_seen: string;
  verified_at: string;
  /** From the App Store migration on: 'google' or 'apple'. */
  platform?: 'google' | 'apple';
  /** Computed by the database. */
  access_status: SubStatus;
  has_access: boolean;
}

export interface SubscriptionStats {
  with_access: number;
  in_trial: number;
  paying: number;
  monthly: number;
  yearly: number;
  renewing: number;
  not_renewing: number;
  payment_issue: number;
  ending_7d: number;
  trials_ending_7d: number;
  not_checked: number;
  new_30d: number;
  refused_30d: number;
  test_with_access: number;
  records: number;
}

/** A phone that used a code (the admin_phones view). */
export interface Phone {
  install_hash: string;
  codes: number;
  codes_revoked: number;
  /** End of the time codes give it (not counting revoked ones); null when none. */
  access_until: string | null;
  has_access: boolean;
  first_redeemed: string;
  last_redeemed: string;
}

export interface AdminAccount {
  user_id: string;
  email: string;
  added_at: string;
  last_sign_in_at: string | null;
}

/** "Monthly", "Yearly", or the plan id as it is. */
export function planName(basePlanId: string | null): string {
  if (basePlanId === 'monthly') return 'Monthly';
  if (basePlanId === 'yearly') return 'Yearly';
  return basePlanId ?? '';
}
