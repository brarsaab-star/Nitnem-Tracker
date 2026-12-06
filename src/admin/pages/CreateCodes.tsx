import React, { useState } from 'react';
import { ClipboardCopy, Download, Shuffle, TicketPlus, Type } from 'lucide-react';
import { errorMessage, type AdminApi } from '../api';
import { copyText, csvName, downloadCsv, endOfDayIso, formatDate, formatNumber, toCsv, todayInput } from '../format';
import { CUSTOM_CODE_PATTERN, gives, type Coupon, type Unit } from '../model';
import { Button, Card, CopyButton, Field, Notice, PageHeader, Segmented, cx, inputBase, inputClass, useToast } from '../ui';

type Mode = 'custom' | 'random';

interface FormErrors {
  code?: string;
  count?: string;
  amount?: string;
  uses?: string;
  expiry?: string;
}

const UNIT_OPTIONS: { value: Unit; label: string }[] = [
  { value: 'day', label: 'Days' },
  { value: 'month', label: 'Months' },
  { value: 'year', label: 'Years' },
];

function wholeIn(s: string, min: number, max: number): number | null {
  if (!/^\d+$/.test(s.trim())) return null;
  const n = Number(s);
  return n >= min && n <= max ? n : null;
}

export function CreateCodes({ api, onViewCodes }: { api: AdminApi; onViewCodes: (search: string) => void }) {
  const toast = useToast();
  const [mode, setMode] = useState<Mode>('custom');
  const [code, setCode] = useState('');
  const [count, setCount] = useState('10');
  const [amount, setAmount] = useState('1');
  const [unit, setUnit] = useState<Unit>('month');
  const [uses, setUses] = useState('1');
  const [expiry, setExpiry] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<Coupon[] | null>(null);

  function validate(): FormErrors {
    const e: FormErrors = {};
    if (mode === 'custom') {
      const c = code.trim().toUpperCase();
      if (!c) e.code = 'Enter a code.';
      else if (!CUSTOM_CODE_PATTERN.test(c)) e.code = '4 to 30 characters: letters A–Z, digits 0–9 and dashes, starting with a letter or digit.';
    } else if (wholeIn(count, 1, 1000) === null) {
      e.count = 'Enter a whole number from 1 to 1,000.';
    }
    if (wholeIn(amount, 1, 1200) === null) e.amount = 'Enter a whole number from 1 to 1,200.';
    if (wholeIn(uses, 1, 1_000_000) === null) e.uses = 'Enter a whole number from 1 to 1,000,000.';
    if (expiry && (!endOfDayIso(expiry) || expiry < todayInput())) e.expiry = 'Choose today or a later date, or leave it empty for no expiry.';
    return e;
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    setSubmitError(null);
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      setTimeout(() => document.querySelector<HTMLElement>('form [aria-invalid="true"]')?.focus(), 0);
      return;
    }
    setBusy(true);
    try {
      const rows = await api.createCoupons({
        code: mode === 'custom' ? code.trim().toUpperCase() : null,
        count: mode === 'random' ? Number(count) : null,
        unit,
        amount: Number(amount),
        maxRedemptions: Number(uses),
        expiresAt: expiry ? endOfDayIso(expiry) : null,
        note: note.trim() || null,
      });
      setCreated(rows);
      toast.show(rows.length === 1 ? `Created ${rows[0].code}.` : `Created ${formatNumber(rows.length)} codes.`);
    } catch (err) {
      const message = errorMessage(err);
      if (/already in use/.test(message)) setErrors({ code: message });
      else setSubmitError(message);
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setCreated(null);
    setCode('');
    setErrors({});
    setSubmitError(null);
  }

  // Values typed by the user stay; an error clears as soon as that field changes.
  const clear = (k: keyof FormErrors) => errors[k] && setErrors((e) => ({ ...e, [k]: undefined }));

  if (created) {
    const text = created.map((c) => c.code).join('\n');
    const first = created[0];
    return (
      <div>
        <PageHeader
          title={created.length === 1 ? 'Code created' : `${formatNumber(created.length)} codes created`}
          description={
            first
              ? `Each gives ${gives(first.amount, first.unit)}, can be used ${formatNumber(first.max_redemptions)} ${first.max_redemptions === 1 ? 'time' : 'times'}, and ${first.expires_at ? `expires on ${formatDate(first.expires_at)}` : 'never expires'}.`
              : undefined
          }
          actions={
            <>
              <Button
                icon={<ClipboardCopy className="w-4 h-4" aria-hidden="true" />}
                onClick={async () => toast.show((await copyText(text)) ? `Copied ${formatNumber(created.length)} ${created.length === 1 ? 'code' : 'codes'}.` : "Couldn't copy.", 'success')}
              >
                Copy all
              </Button>
              <Button
                icon={<Download className="w-4 h-4" aria-hidden="true" />}
                onClick={() =>
                  downloadCsv(
                    csvName('promo-codes'),
                    toCsv(
                      ['Code', 'Gives', 'Uses', 'Expires', 'Note'],
                      created.map((c) => [c.code, gives(c.amount, c.unit), c.max_redemptions, c.expires_at ? formatDate(c.expires_at) : 'Never', c.note ?? '']),
                    ),
                  )
                }
              >
                Download CSV
              </Button>
              <Button variant="primary" icon={<TicketPlus className="w-4 h-4" aria-hidden="true" />} onClick={reset}>
                Create more
              </Button>
            </>
          }
        />
        <Card>
          <ul className="max-h-[28rem] overflow-y-auto divide-y divide-stone-100" aria-label="Created codes">
            {created.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-2">
                <span className="font-mono text-[13px] font-semibold text-stone-900 break-all">{c.code}</span>
                <CopyButton text={c.code} label={`Copy ${c.code}`} />
              </li>
            ))}
          </ul>
          <div className="border-t border-stone-200 px-4 py-3">
            <button
              type="button"
              onClick={() => onViewCodes(created.length === 1 ? first.code : first.note ?? '')}
              className="text-sm font-semibold text-stone-800 underline underline-offset-2 decoration-[#F28C28] hover:text-stone-950 rounded cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9771A]"
            >
              {created.length === 1 || first.note ? 'See them on the Coupons page' : 'Go to the Coupons page'}
            </button>
          </div>
        </Card>
      </div>
    );
  }

  const n = wholeIn(count, 1, 1000);
  const createLabel = mode === 'custom' ? 'Create code' : n === null ? 'Create codes' : `Create ${formatNumber(n)} ${n === 1 ? 'code' : 'codes'}`;

  return (
    <div>
      <PageHeader title="Create promo codes" description="Promo codes open the app on a phone for the time they give, starting when any time the phone already has ends." />
      <Card className="p-4 sm:p-6 max-w-2xl">
        <form onSubmit={submit} noValidate className="space-y-5">
          <Segmented
            label="What to create"
            value={mode}
            onChange={(m) => {
              setMode(m);
              setErrors({});
            }}
            options={[
              { value: 'custom', label: 'One custom code', icon: <Type className="w-3.5 h-3.5" aria-hidden="true" /> },
              { value: 'random', label: 'Several random codes', icon: <Shuffle className="w-3.5 h-3.5" aria-hidden="true" /> },
            ]}
          />

          {mode === 'custom' ? (
            <Field label="Code" hint="For example SANGAT2026. Letters are saved in capitals." error={errors.code}>
              {({ id, describedBy, invalid }) => (
                <input
                  id={id}
                  value={code}
                  onChange={(e) => {
                    setCode(e.target.value.toUpperCase().replace(/\s/g, ''));
                    clear('code');
                  }}
                  maxLength={30}
                  autoComplete="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  className={cx(inputBase, 'font-mono w-full max-w-xs')}
                  placeholder="SANGAT2026"
                />
              )}
            </Field>
          ) : (
            <Field label="How many codes" hint="Each looks like NT-ABCD-EFGH-JKLM. Up to 1,000 at a time." error={errors.count}>
              {({ id, describedBy, invalid }) => (
                <input
                  id={id}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={1000}
                  value={count}
                  onChange={(e) => {
                    setCount(e.target.value);
                    clear('count');
                  }}
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  className={cx(inputBase, 'w-36')}
                />
              )}
            </Field>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <Field label="Each use gives" error={errors.amount}>
              {({ id, describedBy, invalid }) => (
                <div className="flex gap-2">
                  <input
                    id={id}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={1200}
                    value={amount}
                    onChange={(e) => {
                      setAmount(e.target.value);
                      clear('amount');
                    }}
                    aria-describedby={describedBy}
                    aria-invalid={invalid || undefined}
                    className={cx(inputBase, 'w-24')}
                  />
                  <label htmlFor={`${id}-unit`} className="sr-only">
                    Unit
                  </label>
                  <select id={`${id}-unit`} value={unit} onChange={(e) => setUnit(e.target.value as Unit)} className={cx(inputClass, 'flex-1 cursor-pointer')}>
                    {UNIT_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </Field>

            <Field label="Uses per code" hint="How many phones can enter each code." error={errors.uses}>
              {({ id, describedBy, invalid }) => (
                <input
                  id={id}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={1_000_000}
                  value={uses}
                  onChange={(e) => {
                    setUses(e.target.value);
                    clear('uses');
                  }}
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  className={cx(inputBase, 'w-36')}
                />
              )}
            </Field>
          </div>

          <Field label="Expiry date (optional)" hint="The code can be entered until the end of this day. Leave empty for no expiry." error={errors.expiry}>
            {({ id, describedBy, invalid }) => (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id={id}
                  type="date"
                  min={todayInput()}
                  value={expiry}
                  onChange={(e) => {
                    setExpiry(e.target.value);
                    clear('expiry');
                  }}
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  className={cx(inputBase, 'min-w-[11rem]')}
                />
                {expiry && (
                  <Button variant="ghost" size="sm" onClick={() => setExpiry('')}>
                    No expiry
                  </Button>
                )}
              </div>
            )}
          </Field>

          <Field label="Note (optional)" hint="Only admins see this, e.g. who the codes are for.">
            {({ id, describedBy }) => (
              <textarea
                id={id}
                rows={2}
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                aria-describedby={describedBy}
                className={cx(inputClass, 'h-auto py-2 resize-y')}
              />
            )}
          </Field>

          {submitError && <Notice>{submitError}</Notice>}

          <div className="pt-1">
            <Button type="submit" variant="primary" loading={busy} icon={<TicketPlus className="w-4 h-4" aria-hidden="true" />}>
              {createLabel}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
