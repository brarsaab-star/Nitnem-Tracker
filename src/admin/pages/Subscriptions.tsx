// Subscriptions (Google Play, and the App Store once the iPhone app is live), as the app's subscription check last saw
// them. Nothing here names a person: a subscription is known by its order number.

import React, { useEffect, useState } from 'react';
import { CreditCard, Download, RefreshCw, Search } from 'lucide-react';
import { PAGE_SIZE, type AdminApi, type SubscriptionFilter } from '../api';
import { csvName, downloadCsv, formatDate, formatDateTime, toCsv } from '../format';
import { SUB_STATUS_HELP, SUB_STATUS_LABEL, planName, type SubStatus, type Subscription } from '../model';
import { useDebounced, useLoad } from '../useLoad';
import {
  Button,
  Card,
  Chip,
  CopyButton,
  Drawer,
  EmptyState,
  Facts,
  Notice,
  PageHeader,
  Pager,
  Panel,
  Spinner,
  TableWrap,
  cx,
  focusRing,
  inputClass,
  td,
  th,
  type Tone,
} from '../ui';

const STATUS_TONE: Record<SubStatus, Tone> = {
  trial: 'sky',
  renewing: 'green',
  ending: 'amber',
  payment_issue: 'rose',
  not_checked: 'stone',
  on_hold: 'rose',
  paused: 'outline',
  pending: 'outline',
  refused: 'outline',
  ended: 'stone',
};

export function SubStatusChip({ status }: { status: SubStatus }) {
  return <Chip tone={STATUS_TONE[status]}>{SUB_STATUS_LABEL[status]}</Chip>;
}

const FILTERS: { value: SubscriptionFilter; label: string }[] = [
  { value: 'all', label: 'All subscriptions' },
  { value: 'access', label: 'Has access now' },
  { value: 'trial', label: 'In free trial' },
  { value: 'ending', label: "Won't renew" },
  { value: 'issue', label: 'Payment issue' },
  { value: 'none', label: 'No access' },
  { value: 'refused', label: 'Refused by Play Integrity' },
  { value: 'test', label: 'Test purchases' },
];

/** "in 3 days", "today", "2 days ago". */
function relativeDays(iso: string | null, now: number): string {
  if (!iso) return '';
  const days = Math.round((new Date(iso).getTime() - now) / 86_400_000);
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days === -1) return 'yesterday';
  return days > 0 ? `in ${days} days` : `${-days} days ago`;
}

function storeName(s: Subscription): string {
  return s.platform === 'apple' ? 'App Store' : 'Google Play';
}

function SubscriptionDetail({ sub, onClose }: { sub: Subscription; onClose: () => void }) {
  const now = Date.now();
  return (
    <Drawer
      title={sub.latest_order_id ?? 'No order number'}
      subtitle={
        <div className="flex flex-wrap items-center gap-2">
          <SubStatusChip status={sub.access_status} />
          {sub.test_purchase && <Chip tone="outline">Test</Chip>}
          <span className="text-xs text-stone-500">{storeName(sub)}</span>
        </div>
      }
      onClose={onClose}
    >
      <div className="space-y-4">
        <Notice tone="info">{SUB_STATUS_HELP[sub.access_status]}</Notice>
        <Panel title="Subscription">
          <Facts
            items={[
              ['Plan', planName(sub.base_plan_id) || 'Unknown'],
              ['Has access', sub.has_access ? 'Yes' : 'No'],
              [sub.expiry_time && new Date(sub.expiry_time).getTime() < now ? 'Ended' : 'Valid until', sub.expiry_time ? `${formatDateTime(sub.expiry_time)} (${relativeDays(sub.expiry_time, now)})` : 'Not known'],
              ['Renews automatically', sub.auto_renewing && sub.state !== 'SUBSCRIPTION_STATE_CANCELED' ? 'Yes' : 'No'],
              ['Free trial', sub.in_free_trial ? 'Yes' : 'No'],
              ['First seen', formatDateTime(sub.first_seen)],
              ['Last checked', `${formatDateTime(sub.verified_at)} (${relativeDays(sub.verified_at, now)})`],
              ['Test purchase', sub.test_purchase ? 'Yes (license tester, not charged)' : 'No'],
            ]}
          />
        </Panel>
        <Panel title="For support">
          <Facts
            items={[
              [
                'Order number',
                sub.latest_order_id ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span className="font-mono text-[13px] break-all">{sub.latest_order_id}</span>
                    <CopyButton text={sub.latest_order_id} label="Copy order number" />
                  </span>
                ) : (
                  'None'
                ),
              ],
              ['Store state', <span className="font-mono text-[13px] break-all">{sub.state}</span>],
              ['Product', <span className="font-mono text-[13px]">{sub.product_id}</span>],
              ['Play Integrity', sub.integrity ?? 'Not recorded'],
              ['Purchase ID', <span className="font-mono text-[13px]">{sub.token_hash.slice(0, 16)}…</span>],
            ]}
          />
          <p className="mt-3 text-xs text-stone-500">
            To refund or cancel, find the order number in Google Play Console under Order management. The app sees the
            change at its next check.
          </p>
        </Panel>
      </div>
    </Drawer>
  );
}

export function Subscriptions({ api }: { api: AdminApi }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<SubscriptionFilter>('all');
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Subscription | null>(null);
  const debouncedSearch = useDebounced(search.trim(), 300);
  useEffect(() => setPage(0), [debouncedSearch, filter]);

  const list = useLoad(() => api.listSubscriptions({ page, search: debouncedSearch, filter }), [api, page, debouncedSearch, filter]);
  const data = list.data;
  const rows = data?.rows ?? [];
  const now = Date.now();
  const filtered = debouncedSearch !== '' || filter !== 'all';

  function exportCsv() {
    const csv = toCsv(
      ['Order number', 'Store', 'Plan', 'Status', 'Has access', 'Valid until', 'Renews', 'Free trial', 'Test', 'First seen', 'Last checked'],
      rows.map((s) => [
        s.latest_order_id ?? '',
        storeName(s),
        planName(s.base_plan_id),
        SUB_STATUS_LABEL[s.access_status],
        s.has_access ? 'Yes' : 'No',
        s.expiry_time ? formatDateTime(s.expiry_time) : '',
        s.auto_renewing && s.state !== 'SUBSCRIPTION_STATE_CANCELED' ? 'Yes' : 'No',
        s.in_free_trial ? 'Yes' : 'No',
        s.test_purchase ? 'Yes' : 'No',
        formatDateTime(s.first_seen),
        formatDateTime(s.verified_at),
      ]),
    );
    downloadCsv(csvName('subscriptions'), csv);
  }

  return (
    <div>
      <PageHeader
        title="Subscriptions"
        description="Premium subscriptions, newest first, as the app's check last saw them. The app checks when it's opened, so “Last checked” shows how fresh a row is. No names or emails are kept: find a subscriber by their order number (GPA.…)."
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
        <div className="flex flex-col gap-3 p-4 border-b border-stone-200 md:flex-row md:items-center">
          <div className="relative flex-1 min-w-0">
            <label htmlFor="sub-search" className="sr-only">
              Search by order number
            </label>
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400" aria-hidden="true" />
            <input
              id="sub-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search order number, e.g. GPA.3312"
              autoComplete="off"
              spellCheck={false}
              className={cx(inputClass, 'pl-9')}
            />
          </div>
          <div className="md:w-60">
            <label htmlFor="sub-filter" className="sr-only">
              Show
            </label>
            <select id="sub-filter" value={filter} onChange={(e) => setFilter(e.target.value as SubscriptionFilter)} className={cx(inputClass, 'cursor-pointer')}>
              {FILTERS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {list.error && (
          <div className="p-4">
            <Notice action={<Button size="sm" onClick={list.reload}>Try again</Button>}>{list.error}</Notice>
          </div>
        )}

        {!data && list.loading ? (
          <Spinner label="Loading subscriptions" />
        ) : rows.length === 0 && !list.error ? (
          <EmptyState icon={<CreditCard className="w-5 h-5" aria-hidden="true" />} title={filtered ? 'No subscriptions match' : 'No subscriptions yet'}>
            {filtered ? 'Try another search or filter.' : 'They appear here after someone subscribes in the app and it checks the purchase.'}
          </EmptyState>
        ) : (
          <div className={cx('transition-opacity', list.loading && 'opacity-60')}>
            <TableWrap label="Subscriptions">
              <thead>
                <tr>
                  <th scope="col" className={th}>Order number</th>
                  <th scope="col" className={th}>Plan</th>
                  <th scope="col" className={th}>Status</th>
                  <th scope="col" className={th}>Valid until</th>
                  <th scope="col" className={th}>Renews</th>
                  <th scope="col" className={th}>Started</th>
                  <th scope="col" className={th}>Last checked</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr
                    key={s.token_hash}
                    onClick={() => setSelected(s)}
                    className={cx('cursor-pointer hover:bg-[#FFF7ED]/60', selected?.token_hash === s.token_hash && 'bg-[#FFF7ED]')}
                  >
                    <td className={cx(td, 'whitespace-nowrap')}>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelected(s);
                        }}
                        className={cx('font-mono text-[13px] font-semibold text-stone-900 hover:underline underline-offset-2 rounded cursor-pointer', focusRing)}
                      >
                        {s.latest_order_id ?? 'No order number'}
                      </button>
                      {s.platform === 'apple' && <span className="ml-2 text-xs text-stone-500">App Store</span>}
                    </td>
                    <td className={cx(td, 'whitespace-nowrap text-stone-700')}>
                      <span className="inline-flex items-center gap-2">
                        {planName(s.base_plan_id) || <span className="text-stone-400">Unknown</span>}
                        {s.test_purchase && <Chip tone="outline">Test</Chip>}
                      </span>
                    </td>
                    <td className={td}>
                      <SubStatusChip status={s.access_status} />
                    </td>
                    <td className={cx(td, 'whitespace-nowrap')}>
                      {s.expiry_time ? (
                        <>
                          <span className={s.has_access ? 'text-stone-900' : 'text-stone-500'}>{formatDate(s.expiry_time)}</span>
                          <span className="block text-xs text-stone-500">{relativeDays(s.expiry_time, now)}</span>
                        </>
                      ) : (
                        <span className="text-stone-400">Not known</span>
                      )}
                    </td>
                    <td className={cx(td, 'whitespace-nowrap text-stone-700')}>
                      {s.has_access || s.access_status === 'not_checked' ? (s.auto_renewing && s.state !== 'SUBSCRIPTION_STATE_CANCELED' ? 'Yes' : 'No') : ''}
                    </td>
                    <td className={cx(td, 'whitespace-nowrap text-stone-700')}>{formatDate(s.first_seen)}</td>
                    <td className={cx(td, 'whitespace-nowrap text-stone-500')}>{relativeDays(s.verified_at, now)}</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </div>
        )}

        {data && data.total > 0 && (
          <div className="border-t border-stone-200">
            <Pager from={data.from} shown={rows.length} loaded={rows.length} total={data.total} page={page} pageSize={PAGE_SIZE} onPage={setPage} noun="subscriptions" />
          </div>
        )}
      </Card>

      {selected && <SubscriptionDetail sub={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}
