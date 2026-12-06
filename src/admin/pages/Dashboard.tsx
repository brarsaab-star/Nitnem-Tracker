import React, { useState } from 'react';
import { ReceiptText, RefreshCw } from 'lucide-react';
import { errorMessage, type AdminApi } from '../api';
import { formatNumber } from '../format';
import type { DashboardStats, SubscriptionStats } from '../model';
import { useLoad } from '../useLoad';
import { Button, Card, Notice, PageHeader, Spinner, cx, focusRing, useToast } from '../ui';

function Tile({ label, value, detail }: { label: string; value: React.ReactNode; detail?: React.ReactNode }) {
  return (
    <Card className="p-4 sm:p-5 min-w-0">
      <p className="text-sm font-medium text-stone-600">{label}</p>
      <p className="mt-2 text-3xl font-semibold tracking-tight text-stone-900">{value}</p>
      {detail && <p className="mt-1.5 text-xs text-stone-500">{detail}</p>}
    </Card>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="mb-7">
      <h2 className="text-xs font-semibold uppercase tracking-wide text-stone-500 mb-3">{title}</h2>
      <div className="grid grid-cols-1 min-[440px]:grid-cols-2 lg:grid-cols-4 gap-3">{children}</div>
    </section>
  );
}

export function Dashboard({ api }: { api: AdminApi }) {
  const stats = useLoad<DashboardStats>(() => api.dashboard(), [api]);
  const subs = useLoad<SubscriptionStats>(() => api.subscriptionStats(), [api]);
  const sub = subs.data;
  const loading = stats.loading || subs.loading;
  const reloadAll = () => {
    stats.reload();
    subs.reload();
  };
  const toast = useToast();
  const [checking, setChecking] = useState(false);
  const [refundResult, setRefundResult] = useState<{ checked: number; refunded: number } | null>(null);
  const s = stats.data;

  async function checkRefunds() {
    setChecking(true);
    setRefundResult(null);
    try {
      const r = await api.syncRefunds();
      setRefundResult(r);
      stats.reload();
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    } finally {
      setChecking(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description="Subscriptions, codes and gift sales at a glance. Test purchases are left out of the numbers."
        actions={
          <>
            <Button icon={<RefreshCw className={cx('w-4 h-4', loading && (s || sub) && 'animate-spin')} aria-hidden="true" />} onClick={reloadAll} disabled={loading}>
              Refresh
            </Button>
            <Button variant="primary" icon={<ReceiptText className="w-4 h-4" aria-hidden="true" />} loading={checking} onClick={checkRefunds}>
              Check refunds
            </Button>
          </>
        }
      />

      <div aria-live="polite">
        {refundResult && (
          <div className="mb-5">
            <Notice tone="info">
              <span className="font-semibold">
                Checked {formatNumber(refundResult.checked)}, refunded {formatNumber(refundResult.refunded)}.
              </span>{' '}
              {refundResult.refunded > 0
                ? 'The codes of newly refunded gifts are now off, and the time they gave has ended.'
                : 'Google Play reported no new refunded gifts in the last 30 days.'}
            </Notice>
          </div>
        )}
      </div>

      {stats.error && (
        <div className="mb-5">
          <Notice action={<Button size="sm" onClick={stats.reload}>Try again</Button>}>{stats.error}</Notice>
        </div>
      )}

      {subs.error && (
        <div className="mb-5">
          <Notice action={<Button size="sm" onClick={subs.reload}>Try again</Button>}>{subs.error}</Notice>
        </div>
      )}

      {!s && !sub && loading && <Spinner label="Loading the numbers" />}

      {sub && (
        <div className={cx('transition-opacity', subs.loading && 'opacity-60')}>
          <Section title="Subscriptions">
            <Tile
              label="Premium now"
              value={<a href="#subscriptions" className={cx("hover:underline underline-offset-4 rounded", focusRing)}>{formatNumber(sub.with_access)}</a>}
              detail={`${formatNumber(sub.paying)} paying, ${formatNumber(sub.in_trial)} in the free trial`}
            />
            <Tile label="Monthly" value={formatNumber(sub.monthly)} detail="with access now" />
            <Tile label="Yearly" value={formatNumber(sub.yearly)} detail="with access now" />
            <Tile label="New in 30 days" value={formatNumber(sub.new_30d)} detail="subscriptions started" />
          </Section>
          <Section title="Coming up">
            <Tile label="Trials ending in 7 days" value={formatNumber(sub.trials_ending_7d)} detail="Google charges them unless they cancel" />
            <Tile label="Ending in 7 days" value={formatNumber(sub.ending_7d)} detail="turned off renewing" />
            <Tile label="Payment issues" value={formatNumber(sub.payment_issue)} detail="in a grace period or on hold" />
            <Tile
              label="Renewing"
              value={formatNumber(sub.renewing)}
              detail={`${formatNumber(sub.not_renewing)} won't renew${sub.test_with_access ? `, ${formatNumber(sub.test_with_access)} test subscriptions not counted` : ''}`}
            />
          </Section>
        </div>
      )}

      {s && (
        <div className={cx('transition-opacity', stats.loading && 'opacity-60')}>
          <Section title="Codes">
            <Tile label="Usable codes" value={formatNumber(s.coupons_usable)} detail={`of ${formatNumber(s.coupons_total)} codes in all`} />
            <Tile label="Uses remaining" value={formatNumber(s.uses_remaining)} detail="on codes that are on and not expired" />
            <Tile label="Promo codes" value={formatNumber(s.promo_codes)} detail="made by an admin" />
            <Tile label="Gift codes" value={formatNumber(s.gift_codes)} detail="from gift purchases" />
          </Section>
          <Section title="Redemptions">
            <Tile label="Redemptions" value={formatNumber(s.redemptions_total)} detail="since the start" />
            <Tile label="Last 30 days" value={formatNumber(s.redemptions_30d)} detail="redemptions" />
            <Tile label="Phones with access now" value={formatNumber(s.phones_with_access)} detail="from codes, not counting revoked ones" />
          </Section>
          <Section title="Gift sales">
            <Tile
              label="Gift purchases"
              value={formatNumber(s.purchases_total)}
              detail={s.purchases_refunded === 1 ? '1 of them refunded' : `${formatNumber(s.purchases_refunded)} of them refunded`}
            />
            <Tile label="Months sold" value={formatNumber(s.months_sold)} detail="in monthly gifts, not refunded" />
            <Tile label="Years sold" value={formatNumber(s.years_sold)} detail="in yearly gifts, not refunded" />
            <Tile label="Test purchases" value={formatNumber(s.test_purchases)} detail="by license testers, not counted above" />
          </Section>
        </div>
      )}
    </div>
  );
}
