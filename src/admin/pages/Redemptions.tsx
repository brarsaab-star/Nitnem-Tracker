import React, { useEffect, useState } from 'react';
import { History, RefreshCw } from 'lucide-react';
import { PAGE_SIZE, type AdminApi, type RedemptionQuery } from '../api';
import { formatDateTime } from '../format';
import { phoneId, redemptionState } from '../model';
import { RedemptionActions } from '../RedemptionActions';
import { useLoad } from '../useLoad';
import { Button, Card, EmptyState, Notice, PageHeader, Pager, Segmented, Spinner, StateChip, TableWrap, cx, focusRing, td, th } from '../ui';

export function Redemptions({ api, onOpenCode }: { api: AdminApi; onOpenCode: (code: string) => void }) {
  const [state, setState] = useState<RedemptionQuery['state']>('all');
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [state]);

  const list = useLoad(() => api.listRedemptions({ page, state }), [api, page, state]);
  const data = list.data;
  const rows = data?.rows ?? [];
  const now = Date.now();

  return (
    <div>
      <PageHeader
        title="Redemptions"
        description="Codes entered in the app, latest first. A phone is shown by the first 8 characters of its anonymous install ID."
        actions={
          <Button icon={<RefreshCw className={cx('w-4 h-4', list.loading && data && 'animate-spin')} aria-hidden="true" />} onClick={list.reload} disabled={list.loading}>
            Refresh
          </Button>
        }
      />
      <Card>
        <div className="flex flex-col gap-2 p-4 border-b border-stone-200 sm:flex-row sm:items-center sm:justify-between">
          <Segmented
            label="State"
            value={state}
            onChange={setState}
            options={[
              { value: 'all', label: 'All' },
              { value: 'active', label: 'Active' },
              { value: 'ended', label: 'Ended' },
              { value: 'revoked', label: 'Revoked' },
            ]}
          />
          <p className="text-xs text-stone-500">Revoke ends the time a code gave. Release gives the use back to the code.</p>
        </div>

        {list.error && (
          <div className="p-4">
            <Notice action={<Button size="sm" onClick={list.reload}>Try again</Button>}>{list.error}</Notice>
          </div>
        )}

        {!data && list.loading ? (
          <Spinner label="Loading redemptions" />
        ) : rows.length === 0 && !list.error ? (
          <EmptyState icon={<History className="w-5 h-5" aria-hidden="true" />} title={state === 'all' ? 'No redemptions yet' : `No ${state} redemptions`}>
            {state === 'all' ? 'They appear here when someone enters a code in the app.' : 'Try another filter.'}
          </EmptyState>
        ) : (
          <div className={cx('transition-opacity', list.loading && 'opacity-60')}>
            <TableWrap label="Redemptions">
              <thead>
                <tr>
                  <th scope="col" className={th}>Code</th>
                  <th scope="col" className={th}>Phone</th>
                  <th scope="col" className={th}>Redeemed</th>
                  <th scope="col" className={th}>Access until</th>
                  <th scope="col" className={th}>State</th>
                  <th scope="col" className={th}>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className={cx(td, 'whitespace-nowrap')}>
                      {r.coupons ? (
                        <button
                          type="button"
                          onClick={() => onOpenCode(r.coupons!.code)}
                          className={cx('font-mono text-[13px] font-semibold text-stone-900 hover:underline underline-offset-2 rounded cursor-pointer', focusRing)}
                          title="Show on the Coupons page"
                        >
                          {r.coupons.code}
                        </button>
                      ) : (
                        <span className="text-stone-500">Unknown</span>
                      )}
                    </td>
                    <td className={cx(td, 'whitespace-nowrap font-mono text-[13px] text-stone-800')}>{phoneId(r.install_hash)}</td>
                    <td className={cx(td, 'whitespace-nowrap text-stone-700')}>{formatDateTime(r.redeemed_at)}</td>
                    <td className={cx(td, 'whitespace-nowrap text-stone-700')}>{formatDateTime(r.access_until)}</td>
                    <td className={td}>
                      <StateChip state={redemptionState(r, now)} />
                    </td>
                    <td className={cx(td, 'whitespace-nowrap')}>
                      <RedemptionActions api={api} redemption={r} code={r.coupons?.code} wrap={false} onDone={() => list.reload()} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </div>
        )}

        {data && data.total > 0 && (
          <div className="border-t border-stone-200">
            <Pager from={data.from} shown={rows.length} loaded={rows.length} total={data.total} page={page} pageSize={PAGE_SIZE} onPage={setPage} noun="redemptions" />
          </div>
        )}
      </Card>
    </div>
  );
}
