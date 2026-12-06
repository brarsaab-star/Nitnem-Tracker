import React, { useEffect, useState } from 'react';
import { FlaskConical, Gift, RefreshCw, Search } from 'lucide-react';
import { PAGE_SIZE, type AdminApi, type PurchaseQuery } from '../api';
import { formatDate, formatTime } from '../format';
import { gives, productName, splitName } from '../model';
import { useLoad } from '../useLoad';
import { Button, Card, Chip, CopyButton, EmptyState, Notice, PageHeader, Pager, Segmented, Spinner, TableWrap, cx, focusRing, inputClass, td, th } from '../ui';

export function GiftPurchases({ api, onOpenCode }: { api: AdminApi; onOpenCode: (code: string) => void }) {
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [status, setStatus] = useState<PurchaseQuery['status']>('all');
  const [page, setPage] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => setPage(0), [debounced, status]);

  const list = useLoad(() => api.listPurchases({ page, search: debounced, status }), [api, page, debounced, status]);
  const data = list.data;
  const rows = data?.rows ?? [];
  const filtered = debounced !== '' || status !== 'all';

  return (
    <div>
      <PageHeader
        title="Gift purchases"
        description="Gifts bought in the app through Google Play, newest first, with the codes each one made."
        actions={
          <Button icon={<RefreshCw className={cx('w-4 h-4', list.loading && data && 'animate-spin')} aria-hidden="true" />} onClick={list.reload} disabled={list.loading}>
            Refresh
          </Button>
        }
      />
      <Card>
        <div className="flex flex-col gap-3 p-4 border-b border-stone-200 md:flex-row md:items-center">
          <div className="relative flex-1 min-w-0">
            <label htmlFor="purchase-search" className="sr-only">
              Search order ID
            </label>
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400" aria-hidden="true" />
            <input
              id="purchase-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search order ID (GPA.…)"
              autoComplete="off"
              spellCheck={false}
              className={cx(inputClass, 'pl-9')}
            />
          </div>
          <Segmented
            label="Purchase status"
            value={status}
            onChange={setStatus}
            options={[
              { value: 'all', label: 'All' },
              { value: 'paid', label: 'Paid' },
              { value: 'refunded', label: 'Refunded' },
              { value: 'test', label: 'Test' },
            ]}
          />
        </div>

        {list.error && (
          <div className="p-4">
            <Notice action={<Button size="sm" onClick={list.reload}>Try again</Button>}>{list.error}</Notice>
          </div>
        )}

        {!data && list.loading ? (
          <Spinner label="Loading purchases" />
        ) : rows.length === 0 && !list.error ? (
          <EmptyState icon={<Gift className="w-5 h-5" aria-hidden="true" />} title={filtered ? 'No purchases match' : 'No gift purchases yet'}>
            {filtered ? 'Try a different search or filter.' : 'Purchases appear here when someone buys a gift in the app.'}
          </EmptyState>
        ) : (
          <div className={cx('transition-opacity', list.loading && 'opacity-60')}>
            <TableWrap label="Gift purchases">
              <thead>
                <tr>
                  <th scope="col" className={th}>Purchased</th>
                  <th scope="col" className={th}>Order ID</th>
                  <th scope="col" className={th}>Product</th>
                  <th scope="col" className={cx(th, 'text-right')}>Gives</th>
                  <th scope="col" className={th}>Split</th>
                  <th scope="col" className={th}>Codes</th>
                  <th scope="col" className={th}>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id} className="align-top">
                    <td className={cx(td, 'whitespace-nowrap text-stone-800 align-top')}>
                      {formatDate(p.purchased_at ?? p.created_at)}
                      <span className="block text-xs text-stone-500">{formatTime(p.purchased_at ?? p.created_at)}</span>
                    </td>
                    <td className={cx(td, 'whitespace-nowrap align-top')}>
                      {p.order_id ? (
                        <span className="inline-flex items-center gap-1">
                          <span className="font-mono text-[13px] text-stone-900">{p.order_id}</span>
                          <CopyButton text={p.order_id} label={`Copy order ID ${p.order_id}`} className="-my-1.5" />
                        </span>
                      ) : (
                        <span className="text-stone-500">None</span>
                      )}
                    </td>
                    <td className={cx(td, 'whitespace-nowrap text-stone-800 align-top')}>{productName(p.product_id)}</td>
                    <td className={cx(td, 'text-right tabular-nums text-stone-800 align-top')}>{gives(p.quantity, p.unit)}</td>
                    <td className={cx(td, 'whitespace-nowrap text-stone-800 align-top')}>{splitName(p.split)}</td>
                    <td className={cx(td, 'align-top')}>
                      <ul className="space-y-1">
                        {p.coupons.map((c) => (
                          <li key={c.code} className="flex items-center gap-2 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onOpenCode(c.code)}
                              className={cx('font-mono text-[13px] font-semibold text-stone-900 hover:underline underline-offset-2 rounded cursor-pointer', focusRing)}
                              title="Show on the Coupons page"
                            >
                              {c.code}
                            </button>
                            <span className="text-xs text-stone-500 tabular-nums">
                              {c.redemption_count} / {c.max_redemptions} used
                              {c.status === 'disabled' && ', off'}
                            </span>
                          </li>
                        ))}
                        {p.coupons.length === 0 && <li className="text-stone-500">None</li>}
                      </ul>
                    </td>
                    <td className={cx(td, 'align-top')}>
                      <div className="flex flex-col items-start gap-1.5">
                        <Chip tone={p.status === 'refunded' ? 'rose' : 'green'}>{p.status === 'refunded' ? 'Refunded' : 'Paid'}</Chip>
                        {p.test_purchase && (
                          <Chip tone="amber" icon={<FlaskConical className="w-3 h-3" aria-hidden="true" />}>
                            Test
                          </Chip>
                        )}
                      </div>
                      {p.refunded_at && <p className="mt-1 text-xs text-stone-500 whitespace-nowrap">on {formatDate(p.refunded_at)}</p>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </div>
        )}

        {data && data.total > 0 && (
          <div className="border-t border-stone-200">
            <Pager from={data.from} shown={rows.length} loaded={rows.length} total={data.total} page={page} pageSize={PAGE_SIZE} onPage={setPage} noun="purchases" />
          </div>
        )}
      </Card>
    </div>
  );
}
