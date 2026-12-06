import React, { useEffect, useState } from 'react';
import { Download, RefreshCw, Search, Ticket } from 'lucide-react';
import { PAGE_SIZE, type AdminApi, type CouponQuery } from '../api';
import { csvName, downloadCsv, formatDate, toCsv } from '../format';
import { COUPON_STATUSES, couponStatus, gives, type Coupon, type CouponStatus } from '../model';
import { useDebounced, useLoad } from '../useLoad';
import {
  Button,
  Card,
  CopyButton,
  EmptyState,
  KindChip,
  Notice,
  PageHeader,
  Pager,
  Segmented,
  Spinner,
  StatusChip,
  TableWrap,
  cx,
  focusRing,
  inputClass,
  td,
  th,
} from '../ui';
import { CouponDetail } from './CouponDetail';

const STATUS_LABEL: Record<CouponStatus, string> = {
  usable: 'Usable',
  'used up': 'Used up',
  expired: 'Expired',
  disabled: 'Disabled',
  refunded: 'Refunded',
};


export function CouponsPage({ api, initialSearch = '' }: { api: AdminApi; initialSearch?: string }) {
  const [search, setSearch] = useState(initialSearch);
  const [kind, setKind] = useState<CouponQuery['kind']>('all');
  const [status, setStatus] = useState<CouponQuery['status']>('all');
  const [page, setPage] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const debouncedSearch = useDebounced(search.trim(), 300);

  useEffect(() => setPage(0), [debouncedSearch, kind, status]);

  const list = useLoad(() => api.listCoupons({ page, search: debouncedSearch, kind, status }), [api, page, debouncedSearch, kind, status]);
  const data = list.data;
  const rows = data?.rows ?? [];
  const selected = rows.find((c) => c.id === selectedId) ?? null;

  function replaceCoupon(c: Coupon) {
    list.setData((prev) => (prev ? { ...prev, rows: prev.rows.map((r) => (r.id === c.id ? { ...c, gift_purchases: c.gift_purchases ?? r.gift_purchases } : r)) } : prev));
  }

  function exportCsv() {
    const now = Date.now();
    const csv = toCsv(
      ['Code', 'Kind', 'Gives', 'Used', 'Uses', 'Expires', 'Status', 'Created', 'Note', 'Order ID'],
      rows.map((c) => [
        c.code,
        c.kind,
        gives(c.amount, c.unit),
        c.redemption_count,
        c.max_redemptions,
        c.expires_at ? formatDate(c.expires_at) : 'Never',
        couponStatus(c, now),
        formatDate(c.created_at),
        c.note ?? '',
        c.gift_purchases?.order_id ?? '',
      ]),
    );
    downloadCsv(csvName('coupons'), csv);
  }

  const filtered = debouncedSearch !== '' || kind !== 'all' || status !== 'all';
  const now = Date.now();

  return (
    <div>
      <PageHeader
        title="Coupons"
        description="Every gift code and promo code, newest first. Select a code to see who used it and to change it."
        actions={
          <>
            <Button icon={<RefreshCw className={cx('w-4 h-4', list.loading && data && 'animate-spin')} aria-hidden="true" />} onClick={list.reload} disabled={list.loading}>
              Refresh
            </Button>
            <Button icon={<Download className="w-4 h-4" aria-hidden="true" />} onClick={exportCsv} disabled={rows.length === 0}>
              Export CSV
            </Button>
          </>
        }
      />

      <Card>
        <div className="flex flex-col gap-3 p-4 border-b border-stone-200 lg:flex-row lg:items-center">
          <div className="relative flex-1 min-w-0">
            <label htmlFor="coupon-search" className="sr-only">
              Search codes and notes
            </label>
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400" aria-hidden="true" />
            <input
              id="coupon-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code or note"
              autoComplete="off"
              spellCheck={false}
              className={cx(inputClass, 'pl-9')}
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Segmented
              label="Kind"
              value={kind}
              onChange={setKind}
              options={[
                { value: 'all', label: 'All' },
                { value: 'gift', label: 'Gift' },
                { value: 'promo', label: 'Promo' },
              ]}
            />
            <div className="w-40">
              <label htmlFor="coupon-status" className="sr-only">
                Status
              </label>
              <select id="coupon-status" value={status} onChange={(e) => setStatus(e.target.value as CouponQuery['status'])} className={cx(inputClass, 'cursor-pointer')}>
                <option value="all">All statuses</option>
                {COUPON_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {list.error && (
          <div className="p-4">
            <Notice action={<Button size="sm" onClick={list.reload}>Try again</Button>}>{list.error}</Notice>
          </div>
        )}

        {data?.statusCheckedHere && data.rows.length < data.loaded && (
          <p className="px-4 pt-3 text-xs text-stone-500">
            “{STATUS_LABEL[status as CouponStatus]}” is checked on each page of {PAGE_SIZE} loaded codes, so this page shows fewer. Use
            the arrows below to see more.
          </p>
        )}

        {!data && list.loading ? (
          <Spinner label="Loading codes" />
        ) : rows.length === 0 && !list.error ? (
          <EmptyState icon={<Ticket className="w-5 h-5" aria-hidden="true" />} title={filtered ? 'No codes match' : 'No codes yet'}>
            {filtered ? 'Try a different search or filter.' : 'Codes appear here when someone buys a gift or you create promo codes.'}
          </EmptyState>
        ) : (
          <div className={cx('transition-opacity', list.loading && 'opacity-60')}>
            <TableWrap label="Coupons">
              <thead>
                <tr>
                  <th scope="col" className={th}>Code</th>
                  <th scope="col" className={th}>Kind</th>
                  <th scope="col" className={th}>Gives</th>
                  <th scope="col" className={cx(th, 'text-right')}>Uses</th>
                  <th scope="col" className={th}>Expires</th>
                  <th scope="col" className={th}>Status</th>
                  <th scope="col" className={th}>Created</th>
                  <th scope="col" className={th}>Note</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id} onClick={() => setSelectedId(c.id)} className={cx('cursor-pointer hover:bg-[#FFF7ED]/60', selectedId === c.id && 'bg-[#FFF7ED]')}>
                    <td className={cx(td, 'whitespace-nowrap')}>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedId(c.id);
                          }}
                          className={cx('font-mono text-[13px] font-semibold text-stone-900 hover:underline underline-offset-2 rounded cursor-pointer', focusRing)}
                          aria-label={`Open ${c.code}`}
                        >
                          {c.code}
                        </button>
                        <CopyButton text={c.code} label={`Copy ${c.code}`} />
                      </div>
                    </td>
                    <td className={td}>
                      <KindChip kind={c.kind} />
                    </td>
                    <td className={cx(td, 'whitespace-nowrap text-stone-800')}>{gives(c.amount, c.unit)}</td>
                    <td className={cx(td, 'whitespace-nowrap text-right tabular-nums text-stone-800')}>
                      {c.redemption_count.toLocaleString('en-GB')} / {c.max_redemptions.toLocaleString('en-GB')}
                    </td>
                    <td className={cx(td, 'whitespace-nowrap text-stone-700')}>{c.expires_at ? formatDate(c.expires_at) : 'Never'}</td>
                    <td className={td}>
                      <StatusChip status={couponStatus(c, now)} />
                    </td>
                    <td className={cx(td, 'whitespace-nowrap text-stone-700')}>{formatDate(c.created_at)}</td>
                    <td className={cx(td, 'text-stone-600 max-w-[16rem]')}>
                      <span className="block truncate" title={c.note ?? undefined}>
                        {c.note}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </div>
        )}

        {data && data.total > 0 && (
          <div className="border-t border-stone-200">
            <Pager from={data.from} shown={rows.length} loaded={data.loaded} total={data.total} page={page} pageSize={PAGE_SIZE} onPage={setPage} noun="codes" />
          </div>
        )}
      </Card>

      {selected && (
        <CouponDetail
          api={api}
          coupon={selected}
          onChanged={replaceCoupon}
          onClose={() => setSelectedId(null)}
        />
      )}
    </div>
  );
}
