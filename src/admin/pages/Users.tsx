// Users: the phones that used a gift or promo code. The app has no sign-in, so a phone is known only by an anonymous
// install ID (shown by its first 8 characters). Subscribers are on the Subscriptions page; the two can't be linked.

import React, { useEffect, useState } from 'react';
import { CalendarPlus, RefreshCw, Search, Smartphone } from 'lucide-react';
import { errorMessage, PAGE_SIZE, type AdminApi, type PhoneQuery } from '../api';
import { formatDate, formatDateTime } from '../format';
import { gives, phoneId, redemptionState, type Phone, type Unit } from '../model';
import { RedemptionActions } from '../RedemptionActions';
import { useDebounced, useLoad } from '../useLoad';
import {
  Button,
  Card,
  Chip,
  Drawer,
  EmptyState,
  Facts,
  Field,
  KindChip,
  Notice,
  PageHeader,
  Pager,
  Panel,
  Segmented,
  Spinner,
  StateChip,
  TableWrap,
  cx,
  focusRing,
  inputClass,
  td,
  th,
  useToast,
} from '../ui';

function AccessChip({ phone }: { phone: Phone }) {
  return phone.has_access ? <Chip tone="green">Has access</Chip> : <Chip tone="stone">No access</Chip>;
}

function GiveTime({ api, phone, onGiven }: { api: AdminApi; phone: Phone; onGiven: () => void }) {
  const toast = useToast();
  const [amount, setAmount] = useState('1');
  const [unit, setUnit] = useState<Unit>('month');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const n = Number(amount);
    if (!Number.isInteger(n) || n < 1 || n > 1200) {
      setError('Enter a whole number from 1 to 1,200.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await api.grantAccess(phone.install_hash, { unit, amount: n, note: note.trim() || null });
      toast.show(`Gave phone ${phoneId(phone.install_hash)} ${gives(n, unit)}. Access until ${formatDate(r.accessUntil)}.`);
      setNote('');
      onGiven();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title="Give time">
      <form onSubmit={submit} className="space-y-3" noValidate>
        <p className="text-sm text-stone-600">
          Adds time after what the phone already has, the same way a code does. It's recorded as a single-use promo code
          noted “Given to phone {phoneId(phone.install_hash)}”. The phone gets it at its next check.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-24">
            <Field label="Amount">
              {({ id }) => (
                <input id={id} type="number" inputMode="numeric" min={1} max={1200} value={amount} onChange={(e) => setAmount(e.target.value)} className={inputClass} />
              )}
            </Field>
          </div>
          <Segmented
            label="Unit"
            value={unit}
            onChange={setUnit}
            options={[
              { value: 'day', label: 'Days' },
              { value: 'month', label: 'Months' },
              { value: 'year', label: 'Years' },
            ]}
          />
        </div>
        <Field label="Note (optional)">
          {({ id }) => (
            <input id={id} type="text" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Sorry for the lock-screen bug" className={inputClass} />
          )}
        </Field>
        {error && <Notice>{error}</Notice>}
        <Button type="submit" variant="primary" loading={busy} icon={<CalendarPlus className="w-4 h-4" aria-hidden="true" />}>
          Give {Number(amount) > 0 && Number.isInteger(Number(amount)) ? gives(Number(amount), unit) : 'time'}
        </Button>
      </form>
    </Panel>
  );
}

function PhoneDetail({
  api,
  phone: initial,
  onChanged,
  onClose,
  onOpenCode,
}: {
  api: AdminApi;
  phone: Phone;
  onChanged: () => void;
  onClose: () => void;
  onOpenCode: (code: string) => void;
}) {
  const [phone, setPhone] = useState(initial);
  const history = useLoad(() => api.phoneRedemptions(phone.install_hash), [api, phone.install_hash]);
  const now = Date.now();

  async function refresh() {
    history.reload();
    onChanged();
    try {
      setPhone(await api.getPhone(phone.install_hash));
    } catch {
      // released its last code: the phone is gone from the list
      onClose();
    }
  }

  return (
    <Drawer
      title={<span className="font-mono">Phone {phoneId(phone.install_hash)}</span>}
      subtitle={<AccessChip phone={phone} />}
      onClose={onClose}
    >
      <div className="space-y-4">
        <Panel title="Access from codes">
          <Facts
            items={[
              ['Access until', phone.access_until ? formatDateTime(phone.access_until) : 'None'],
              ['Codes used', `${phone.codes}${phone.codes_revoked ? `, ${phone.codes_revoked} revoked` : ''}`],
              ['First code', formatDateTime(phone.first_redeemed)],
              ['Latest code', formatDateTime(phone.last_redeemed)],
              ['Install ID', <span className="font-mono text-[12px] break-all text-stone-600">{phone.install_hash}</span>],
            ]}
          />
        </Panel>

        <GiveTime api={api} phone={phone} onGiven={refresh} />

        <Panel title="Codes this phone used">
          {history.error && <Notice action={<Button size="sm" onClick={history.reload}>Try again</Button>}>{history.error}</Notice>}
          {!history.data && history.loading ? (
            <Spinner label="Loading codes" />
          ) : (
            <ul className="divide-y divide-stone-100 -my-2">
              {(history.data ?? []).map((r) => (
                <li key={r.id} className="py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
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
                        <span className="text-stone-500 text-sm">Unknown code</span>
                      )}
                      {r.coupons && <KindChip kind={r.coupons.kind} />}
                      <StateChip state={redemptionState(r, now)} />
                    </div>
                    {r.coupons && <span className="text-xs text-stone-500">gives {gives(r.coupons.amount, r.coupons.unit)}</span>}
                  </div>
                  <p className="mt-1 text-xs text-stone-500">
                    Entered {formatDateTime(r.redeemed_at)}, time until {formatDateTime(r.access_until)}
                    {r.revoked_at ? `, revoked ${formatDateTime(r.revoked_at)}` : ''}
                  </p>
                  <div className="mt-2">
                    <RedemptionActions api={api} redemption={r} code={r.coupons?.code} onDone={() => void refresh()} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </Drawer>
  );
}

export function Users({ api, onOpenCode }: { api: AdminApi; onOpenCode: (code: string) => void }) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<PhoneQuery['filter']>('all');
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Phone | null>(null);
  const debouncedSearch = useDebounced(search.trim(), 300);
  useEffect(() => setPage(0), [debouncedSearch, filter]);

  const list = useLoad(() => api.listPhones({ page, search: debouncedSearch, filter }), [api, page, debouncedSearch, filter]);
  const stats = useLoad(() => api.subscriptionStats(), [api]);
  const data = list.data;
  const rows = data?.rows ?? [];
  const filtered = debouncedSearch !== '' || filter !== 'all';
  const badSearch = debouncedSearch !== '' && !/^[0-9a-f]+$/i.test(debouncedSearch);

  return (
    <div>
      <PageHeader
        title="Users"
        description="The app has no sign-in, so nobody's name or email is known. People who used a gift or promo code are listed here by an anonymous phone ID; subscribers are on the Subscriptions page, by order number."
        actions={
          <Button
            icon={<RefreshCw className={cx('w-4 h-4', list.loading && data && 'animate-spin')} aria-hidden="true" />}
            onClick={() => {
              list.reload();
              stats.reload();
            }}
            disabled={list.loading}
          >
            Refresh
          </Button>
        }
      />

      {stats.data && (
        <p className="mb-4 text-sm text-stone-600">
          <a href="#subscriptions" className={cx('font-semibold text-stone-900 underline underline-offset-2 rounded', focusRing)}>
            {stats.data.with_access.toLocaleString('en-GB')} subscribers
          </a>{' '}
          have Premium now ({stats.data.in_trial.toLocaleString('en-GB')} in the free trial).
        </p>
      )}

      <Card>
        <div className="flex flex-col gap-3 p-4 border-b border-stone-200 md:flex-row md:items-center">
          <div className="relative flex-1 min-w-0">
            <label htmlFor="phone-search" className="sr-only">
              Search by phone ID
            </label>
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400" aria-hidden="true" />
            <input
              id="phone-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search phone ID, e.g. 3fa2c91b"
              autoComplete="off"
              spellCheck={false}
              className={cx(inputClass, 'pl-9 font-mono')}
            />
          </div>
          <Segmented
            label="Access"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: 'All' },
              { value: 'access', label: 'Has access' },
              { value: 'none', label: 'No access' },
            ]}
          />
        </div>

        {badSearch && <p className="px-4 pt-3 text-xs text-stone-500">A phone ID has only the digits 0–9 and letters a–f. To find who used a code, open it on the Coupons page.</p>}

        {list.error && (
          <div className="p-4">
            <Notice action={<Button size="sm" onClick={list.reload}>Try again</Button>}>{list.error}</Notice>
          </div>
        )}

        {!data && list.loading ? (
          <Spinner label="Loading users" />
        ) : rows.length === 0 && !list.error ? (
          <EmptyState icon={<Smartphone className="w-5 h-5" aria-hidden="true" />} title={filtered ? 'No phones match' : 'No code users yet'}>
            {filtered ? 'Try another search or filter.' : 'Phones appear here when someone enters a gift or promo code in the app.'}
          </EmptyState>
        ) : (
          <div className={cx('transition-opacity', list.loading && 'opacity-60')}>
            <TableWrap label="Phones that used codes">
              <thead>
                <tr>
                  <th scope="col" className={th}>Phone</th>
                  <th scope="col" className={th}>Access</th>
                  <th scope="col" className={th}>Access until</th>
                  <th scope="col" className={th}>Codes used</th>
                  <th scope="col" className={th}>First code</th>
                  <th scope="col" className={th}>Latest code</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr
                    key={p.install_hash}
                    onClick={() => setSelected(p)}
                    className={cx('cursor-pointer hover:bg-[#FFF7ED]/60', selected?.install_hash === p.install_hash && 'bg-[#FFF7ED]')}
                  >
                    <td className={cx(td, 'whitespace-nowrap')}>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelected(p);
                        }}
                        className={cx('font-mono text-[13px] font-semibold text-stone-900 hover:underline underline-offset-2 rounded cursor-pointer', focusRing)}
                      >
                        {phoneId(p.install_hash)}
                      </button>
                    </td>
                    <td className={td}>
                      <AccessChip phone={p} />
                    </td>
                    <td className={cx(td, 'whitespace-nowrap', p.has_access ? 'text-stone-900' : 'text-stone-500')}>{p.access_until ? formatDate(p.access_until) : 'None'}</td>
                    <td className={cx(td, 'whitespace-nowrap text-stone-700')}>
                      {p.codes}
                      {p.codes_revoked > 0 && <span className="text-xs text-stone-500"> ({p.codes_revoked} revoked)</span>}
                    </td>
                    <td className={cx(td, 'whitespace-nowrap text-stone-700')}>{formatDate(p.first_redeemed)}</td>
                    <td className={cx(td, 'whitespace-nowrap text-stone-700')}>{formatDate(p.last_redeemed)}</td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </div>
        )}

        {data && data.total > 0 && (
          <div className="border-t border-stone-200">
            <Pager from={data.from} shown={rows.length} loaded={rows.length} total={data.total} page={page} pageSize={PAGE_SIZE} onPage={setPage} noun="phones" />
          </div>
        )}
      </Card>

      {selected && (
        <PhoneDetail
          key={selected.install_hash}
          api={api}
          phone={selected}
          onChanged={list.reload}
          onClose={() => setSelected(null)}
          onOpenCode={(code) => {
            setSelected(null);
            onOpenCode(code);
          }}
        />
      )}
    </div>
  );
}
