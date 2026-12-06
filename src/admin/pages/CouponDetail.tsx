// The panel that opens over the Coupons page for one code: its fields, its redemptions, and changes.

import React, { useEffect, useState } from 'react';
import { CalendarX, Power, Smartphone } from 'lucide-react';
import { DETAIL_REDEMPTIONS_LIMIT, errorMessage, type AdminApi, type CouponChanges } from '../api';
import { endOfDayIso, formatDate, formatDateTime, formatNumber, toDateInput, todayInput } from '../format';
import { couponStatus, gives, phoneId, productName, redemptionState, type Coupon } from '../model';
import { RedemptionActions } from '../RedemptionActions';
import { useLoad } from '../useLoad';
import { Button, Chip, CopyButton, Drawer, Facts, Field, KindChip, Notice, Panel, Spinner, StateChip, StatusChip, cx, inputBase, inputClass, useConfirm, useToast } from '../ui';

export function CouponDetail({
  api,
  coupon,
  onChanged,
  onClose,
}: {
  api: AdminApi;
  coupon: Coupon;
  onChanged: (c: Coupon) => void;
  onClose: () => void;
}) {
  const confirm = useConfirm();
  const toast = useToast();
  const status = couponStatus(coupon);
  const refunded = status === 'refunded';
  const [busy, setBusy] = useState<string | null>(null);

  const [expiry, setExpiry] = useState(toDateInput(coupon.expires_at));
  const [uses, setUses] = useState(String(coupon.max_redemptions));
  const [note, setNote] = useState(coupon.note ?? '');
  useEffect(() => {
    setExpiry(toDateInput(coupon.expires_at));
    setUses(String(coupon.max_redemptions));
    setNote(coupon.note ?? '');
  }, [coupon.id, coupon.expires_at, coupon.max_redemptions, coupon.note]);

  const redemptions = useLoad(() => api.couponRedemptions(coupon.id), [api, coupon.id]);

  async function save(key: string, changes: CouponChanges, done: string) {
    setBusy(key);
    try {
      const updated = await api.updateCoupon(coupon.id, changes);
      onChanged({ ...updated, gift_purchases: coupon.gift_purchases });
      toast.show(done);
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function toggleStatus() {
    if (coupon.status === 'active') {
      const ok = await confirm({
        title: `Disable ${coupon.code}?`,
        body: 'Nobody can enter this code until you enable it again. Phones that already used it keep their time.',
        confirmLabel: 'Disable code',
        danger: true,
      });
      if (!ok) return;
      await save('status', { status: 'disabled' }, `${coupon.code} is disabled.`);
    } else {
      await save('status', { status: 'active' }, `${coupon.code} is enabled.`);
    }
  }

  async function refreshCoupon() {
    try {
      onChanged(await api.getCoupon(coupon.id));
    } catch (e) {
      toast.show(errorMessage(e), 'error');
    }
  }

  const usesNumber = Number(uses);
  const minUses = Math.max(coupon.redemption_count, 1);
  const usesError =
    uses.trim() === '' || !Number.isInteger(usesNumber) || usesNumber < 1 || usesNumber > 1_000_000
      ? 'Enter a whole number from 1 to 1,000,000.'
      : usesNumber < minUses
        ? `It has been used ${formatNumber(coupon.redemption_count)} times, so it needs at least ${formatNumber(minUses)} uses.`
        : null;
  const expiryChanged = expiry !== toDateInput(coupon.expires_at);
  const noteChanged = note.trim() !== (coupon.note ?? '');

  const facts: [string, React.ReactNode][] = [
    ['Gives', gives(coupon.amount, coupon.unit)],
    ['Uses', `${formatNumber(coupon.redemption_count)} of ${formatNumber(coupon.max_redemptions)} used`],
    ['Expires', coupon.expires_at ? formatDateTime(coupon.expires_at) : 'Never'],
    ['Created', formatDateTime(coupon.created_at)],
  ];
  if (coupon.gift_purchases) {
    facts.push(
      [
        'Order ID',
        coupon.gift_purchases.order_id ? (
          <span className="inline-flex items-center gap-1">
            <span className="font-mono text-[13px] break-all">{coupon.gift_purchases.order_id}</span>
            <CopyButton text={coupon.gift_purchases.order_id} label="Copy order ID" />
          </span>
        ) : (
          'None'
        ),
      ],
      [
        'Gift purchase',
        <span className="inline-flex flex-wrap items-center gap-2">
          {productName(coupon.gift_purchases.product_id)}
          <Chip tone={coupon.gift_purchases.status === 'refunded' ? 'rose' : 'green'}>
            {coupon.gift_purchases.status === 'refunded' ? 'Refunded' : 'Paid'}
          </Chip>
        </span>,
      ],
    );
  }
  if (coupon.note) facts.push(['Note', coupon.note]);

  return (
    <Drawer
      title={
        <span className="inline-flex items-center gap-1">
          <span className="font-mono">{coupon.code}</span>
          <CopyButton text={coupon.code} label={`Copy ${coupon.code}`} />
        </span>
      }
      subtitle={
        <div className="flex flex-wrap gap-2">
          <StatusChip status={status} />
          <KindChip kind={coupon.kind} />
        </div>
      }
      onClose={onClose}
    >
      <div className="space-y-4">
        <Panel title="Details">
          <Facts items={facts} />
          <details className="mt-4">
            <summary className="cursor-pointer text-xs font-semibold text-stone-600 hover:text-stone-900 rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9771A]">
              Technical details
            </summary>
            <div className="mt-3">
              <Facts
                items={[
                  ['Coupon ID', <span className="font-mono text-xs break-all">{coupon.id}</span>],
                  ['Code key', <span className="font-mono text-xs break-all">{coupon.code_key}</span>],
                  ['Status in database', coupon.status],
                  ['Purchase ID', coupon.purchase_id ? <span className="font-mono text-xs break-all">{coupon.purchase_id}</span> : 'None'],
                  ['Created by', coupon.created_by ? <span className="font-mono text-xs break-all">{coupon.created_by}</span> : 'Gift purchase'],
                ]}
              />
            </div>
          </details>
        </Panel>

        <Panel title="Change this code">
          <div className="space-y-5">
            <div>
              <p className="text-sm font-semibold text-stone-800 mb-1.5">On or off</p>
              {refunded ? (
                <p className="text-sm text-stone-600">
                  This gift was refunded, so the code stays off and the time it gave has ended.
                </p>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    variant={coupon.status === 'active' ? 'danger' : 'primary'}
                    icon={<Power className="w-4 h-4" aria-hidden="true" />}
                    loading={busy === 'status'}
                    disabled={!!busy}
                    onClick={toggleStatus}
                  >
                    {coupon.status === 'active' ? 'Disable code' : 'Enable code'}
                  </Button>
                  <span className="text-xs text-stone-500">
                    {coupon.status === 'active' ? 'It can be entered now.' : 'Nobody can enter it now.'}
                  </span>
                </div>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const at = endOfDayIso(expiry);
                if (at) void save('expiry', { expiresAt: at }, `${coupon.code} now expires on ${formatDate(at)}.`);
              }}
            >
              <Field label="Expiry date" hint="The code works until the end of this day.">
                {({ id, describedBy }) => (
                  <div className="flex flex-wrap gap-2">
                    <input
                      id={id}
                      type="date"
                      min={todayInput()}
                      value={expiry}
                      onChange={(e) => setExpiry(e.target.value)}
                      aria-describedby={describedBy}
                      className={cx(inputBase, 'min-w-[11rem] flex-1 sm:flex-none')}
                    />
                    <Button type="submit" disabled={!expiry || !expiryChanged || !!busy} loading={busy === 'expiry'}>
                      Save expiry
                    </Button>
                    {coupon.expires_at && (
                      <Button
                        variant="ghost"
                        icon={<CalendarX className="w-4 h-4" aria-hidden="true" />}
                        disabled={!!busy}
                        loading={busy === 'clear-expiry'}
                        onClick={() => save('clear-expiry', { clearExpiry: true }, `${coupon.code} no longer expires.`)}
                      >
                        Remove expiry
                      </Button>
                    )}
                  </div>
                )}
              </Field>
            </form>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!usesError) void save('uses', { maxRedemptions: usesNumber }, `${coupon.code} can now be used ${formatNumber(usesNumber)} times.`);
              }}
            >
              <Field label="Number of uses" hint={`How many phones can enter it. Used ${formatNumber(coupon.redemption_count)} times so far.`} error={uses !== String(coupon.max_redemptions) ? usesError : null}>
                {({ id, describedBy, invalid }) => (
                  <div className="flex flex-wrap gap-2">
                    <input
                      id={id}
                      type="number"
                      inputMode="numeric"
                      min={minUses}
                      max={1_000_000}
                      step={1}
                      value={uses}
                      onChange={(e) => setUses(e.target.value)}
                      aria-describedby={describedBy}
                      aria-invalid={invalid || undefined}
                      className={cx(inputBase, 'w-36')}
                    />
                    <Button type="submit" disabled={!!usesError || usesNumber === coupon.max_redemptions || !!busy} loading={busy === 'uses'}>
                      Save uses
                    </Button>
                  </div>
                )}
              </Field>
            </form>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void save('note', { note: note.trim() }, note.trim() ? 'Note saved.' : 'Note removed.');
              }}
            >
              <Field label="Note" hint="Only admins see this.">
                {({ id, describedBy }) => (
                  <div className="space-y-2">
                    <textarea
                      id={id}
                      rows={2}
                      maxLength={500}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      aria-describedby={describedBy}
                      className={cx(inputClass, 'h-auto py-2 resize-y')}
                    />
                    <Button type="submit" disabled={!noteChanged || !!busy} loading={busy === 'note'}>
                      Save note
                    </Button>
                  </div>
                )}
              </Field>
            </form>
          </div>
        </Panel>

        <Panel title="Redemptions">
          <p className="text-xs text-stone-500 mb-3">
            <span className="font-semibold text-stone-700">Revoke</span> ends the time a phone got from this code (at its
            next check). <span className="font-semibold text-stone-700">Release</span> deletes the redemption and gives the
            use back, for example after a reinstall.
          </p>
          {redemptions.error && (
            <Notice action={<Button size="sm" onClick={redemptions.reload}>Try again</Button>}>{redemptions.error}</Notice>
          )}
          {!redemptions.data && redemptions.loading && <Spinner label="Loading redemptions" />}
          {redemptions.data && redemptions.data.rows.length === 0 && (
            <p className="text-sm text-stone-600 py-2">Nobody has used this code yet.</p>
          )}
          {redemptions.data && redemptions.data.rows.length > 0 && (
            <>
              {redemptions.data.total > redemptions.data.rows.length && (
                <p className="text-xs text-stone-500 mb-2">
                  Showing the latest {formatNumber(DETAIL_REDEMPTIONS_LIMIT)} of {formatNumber(redemptions.data.total)}. The
                  Redemptions page has them all.
                </p>
              )}
              <ul className={cx('divide-y divide-stone-100', redemptions.loading && 'opacity-60')}>
                {redemptions.data.rows.map((r) => (
                  <li key={r.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-sm text-stone-900">
                        <Smartphone className="w-4 h-4 text-stone-400" aria-hidden="true" />
                        <span className="sr-only">Phone</span>
                        <span className="font-mono">{phoneId(r.install_hash)}</span>
                      </span>
                      <StateChip state={redemptionState(r)} />
                    </div>
                    <p className="mt-1 text-xs text-stone-600">
                      Redeemed {formatDateTime(r.redeemed_at)}
                      <br />
                      Access until {formatDateTime(r.access_until)}
                      {r.revoked_at && (
                        <>
                          <br />
                          Revoked {formatDateTime(r.revoked_at)}
                        </>
                      )}
                    </p>
                    <div className="mt-2">
                      <RedemptionActions
                        api={api}
                        redemption={r}
                        onDone={({ released }) => {
                          redemptions.reload();
                          if (released) void refreshCoupon();
                        }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Panel>
      </div>
    </Drawer>
  );
}
