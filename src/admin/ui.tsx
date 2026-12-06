// Small UI pieces for the admin panel: buttons, fields, chips, tables, dialogs, confirm and toasts.
// Colours follow the website (kesari #F28C28, cream #FAF8F5, charcoal #1C1917). Status is shown by the colour of the
// chip and its word, never by a dot.

import React, { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { CircleAlert, Check, CircleCheck, ChevronLeft, ChevronRight, Copy, Gift, Info, LoaderCircle, Tag, X } from 'lucide-react';
import { copyText, formatNumber } from './format';
import type { CouponKind, CouponStatus, RedemptionState } from './model';

export const focusRing =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D9771A]';

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

// ---------------------------------------------------------------- buttons

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'dangerSolid' | 'ghost' | 'accent';

const VARIANT: Record<ButtonVariant, string> = {
  primary: 'bg-[#1C1917] text-white hover:bg-stone-800 disabled:bg-stone-400',
  accent: 'bg-[#F28C28] text-[#1C1917] hover:bg-[#E5801F] disabled:bg-[#F8C99A]',
  secondary: 'bg-white text-stone-800 border border-stone-300 hover:bg-stone-50 hover:border-stone-400 disabled:text-stone-400',
  danger: 'bg-white text-rose-700 border border-rose-200 hover:bg-rose-50 hover:border-rose-300 disabled:text-rose-300',
  dangerSolid: 'bg-rose-700 text-white hover:bg-rose-800 disabled:bg-rose-300',
  ghost: 'text-stone-700 hover:bg-stone-100 hover:text-stone-900 disabled:text-stone-400',
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
  icon?: React.ReactNode;
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', icon, loading, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-xl font-semibold whitespace-nowrap transition-colors cursor-pointer disabled:cursor-not-allowed',
        size === 'sm' ? 'h-8 px-3 text-xs' : 'h-10 px-4 text-sm',
        VARIANT[variant],
        focusRing,
        className,
      )}
      {...rest}
    >
      {loading ? <LoaderCircle className="w-4 h-4 animate-spin" aria-hidden="true" /> : icon}
      {children}
    </button>
  );
});

export function IconButton({
  label,
  className,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx(
        'inline-flex items-center justify-center w-8 h-8 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-100 transition-colors cursor-pointer',
        focusRing,
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

export function CopyButton({ text, label = 'Copy code', className }: { text: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const toast = useToast();
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <IconButton
      label={copied ? 'Copied' : label}
      className={className}
      onClick={async (e) => {
        e.stopPropagation();
        if (await copyText(text)) setCopied(true);
        else toast.show("Couldn't copy. Select the text and copy it yourself.", 'error');
      }}
    >
      {copied ? <Check className="w-4 h-4 text-emerald-700" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
    </IconButton>
  );
}

// ---------------------------------------------------------------- fields

/** A text field without a width; `inputClass` is the full-width one. */
export const inputBase = cx(
  'block h-10 rounded-xl border border-stone-300 bg-white px-3 text-sm text-stone-900 placeholder:text-stone-400',
  'hover:border-stone-400 disabled:bg-stone-100 disabled:text-stone-500',
  'focus:outline-none focus:border-[#D9771A] focus:ring-2 focus:ring-[#F28C28]/40',
);
export const inputClass = cx(inputBase, 'w-full');

export function Field({
  label,
  hint,
  error,
  children,
  className,
}: {
  label: string;
  hint?: React.ReactNode;
  error?: string | null;
  /** Receives the id to put on the control, and the ids that describe it. */
  children: (ids: { id: string; describedBy?: string; invalid: boolean }) => React.ReactNode;
  className?: string;
}) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  return (
    <div className={cx('min-w-0', className)}>
      <label htmlFor={id} className="block text-sm font-semibold text-stone-800 mb-1.5">
        {label}
      </label>
      {children({ id, describedBy, invalid: !!error })}
      {hint && !error && (
        <p id={hintId} className="mt-1.5 text-xs text-stone-500">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="mt-1.5 text-xs font-medium text-rose-700">
          {error}
        </p>
      )}
    </div>
  );
}

/** A row of mutually exclusive choices (radio buttons styled as a segmented control). */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; icon?: React.ReactNode }[];
  onChange: (v: T) => void;
  className?: string;
}) {
  const name = useId();
  return (
    <fieldset className={cx('min-w-0', className)}>
      <legend className="sr-only">{label}</legend>
      <div className="inline-flex flex-wrap gap-1 rounded-xl bg-stone-100 p-1">
        {options.map((o) => (
          <label
            key={o.value}
            className={cx(
              'relative inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer select-none transition-colors',
              'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-[#D9771A]',
              value === o.value ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-600 hover:text-stone-900',
            )}
          >
            <input
              type="radio"
              name={name}
              value={o.value}
              checked={value === o.value}
              onChange={() => onChange(o.value)}
              className="sr-only"
            />
            {o.icon}
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

// ---------------------------------------------------------------- chips

export type Tone = 'green' | 'stone' | 'amber' | 'rose' | 'kesari' | 'sky' | 'outline';

const TONE: Record<Tone, string> = {
  green: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  stone: 'bg-stone-100 text-stone-700 ring-stone-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  rose: 'bg-rose-50 text-rose-700 ring-rose-200',
  kesari: 'bg-[#FFF7ED] text-[#9A4A0B] ring-[#F8C99A]',
  sky: 'bg-sky-50 text-sky-800 ring-sky-200',
  outline: 'bg-white text-stone-600 ring-stone-300',
};

export function Chip({ tone = 'stone', icon, children, className }: { tone?: Tone; icon?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold whitespace-nowrap ring-1 ring-inset',
        TONE[tone],
        className,
      )}
    >
      {icon}
      {children}
    </span>
  );
}

const STATUS_TONE: Record<CouponStatus, Tone> = {
  usable: 'green',
  'used up': 'stone',
  expired: 'amber',
  disabled: 'outline',
  refunded: 'rose',
};

export function StatusChip({ status }: { status: CouponStatus }) {
  return <Chip tone={STATUS_TONE[status]}>{status === 'used up' ? 'Used up' : status[0].toUpperCase() + status.slice(1)}</Chip>;
}

export function KindChip({ kind }: { kind: CouponKind }) {
  return kind === 'gift' ? (
    <Chip tone="kesari" icon={<Gift className="w-3 h-3" aria-hidden="true" />}>
      Gift
    </Chip>
  ) : (
    <Chip tone="sky" icon={<Tag className="w-3 h-3" aria-hidden="true" />}>
      Promo
    </Chip>
  );
}

const STATE_TONE: Record<RedemptionState, Tone> = { active: 'green', ended: 'stone', revoked: 'rose' };

export function StateChip({ state }: { state: RedemptionState }) {
  return <Chip tone={STATE_TONE[state]}>{state[0].toUpperCase() + state.slice(1)}</Chip>;
}

// ---------------------------------------------------------------- layout bits

export function Card({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cx('rounded-2xl border border-stone-200/80 bg-white', className)}>{children}</div>;
}

export function PageHeader({ title, description, actions }: { title: string; description?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between mb-5">
      <div className="min-w-0">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-stone-900">{title}</h1>
        {description && <p className="mt-1 text-sm text-stone-600 max-w-2xl">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Label and value pairs, two columns where there is room. */
export function Facts({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-x-6 gap-y-3">
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-xs font-medium text-stone-500">{k}</dt>
          <dd className="mt-0.5 text-sm text-stone-900 break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A white box with a heading, inside a drawer. */
export function Panel({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={cx('rounded-2xl border border-stone-200/80 bg-white p-4', className)}>
      <h3 className="text-sm font-semibold text-stone-900 mb-3">{title}</h3>
      {children}
    </section>
  );
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-2 py-12 text-sm text-stone-500">
      <LoaderCircle className="w-5 h-5 animate-spin text-[#D9771A]" aria-hidden="true" />
      <span>{label}…</span>
    </div>
  );
}

export function Notice({ tone = 'error', children, action }: { tone?: 'error' | 'info'; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cx(
        'flex items-start gap-3 rounded-xl border px-4 py-3 text-sm',
        tone === 'error' ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-stone-200 bg-stone-50 text-stone-700',
      )}
    >
      {tone === 'error' ? <CircleAlert className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" /> : <Info className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />}
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  );
}

export function EmptyState({ icon, title, children }: { icon: React.ReactNode; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center px-6 py-14">
      <div className="w-11 h-11 rounded-2xl bg-[#FFF7ED] text-[#D9771A] flex items-center justify-center mb-3">{icon}</div>
      <p className="font-semibold text-stone-900">{title}</p>
      {children && <p className="mt-1 text-sm text-stone-600 max-w-sm">{children}</p>}
    </div>
  );
}

/** A table that scrolls sideways inside its own box on narrow screens. */
export function TableWrap({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className={cx('relative overflow-x-auto', focusRing)} role="region" aria-label={label} tabIndex={0}>
      <table className="w-full text-sm text-left border-collapse">{children}</table>
    </div>
  );
}

export const th = 'px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-stone-500 bg-stone-50 border-b border-stone-200 whitespace-nowrap';
export const td = 'px-4 py-3 border-b border-stone-100 align-middle';

export function Pager({
  from,
  shown,
  loaded,
  total,
  onPage,
  page,
  pageSize,
  noun,
}: {
  from: number;
  shown: number;
  loaded: number;
  total: number;
  page: number;
  pageSize: number;
  onPage: (p: number) => void;
  noun: string;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const rangeText = total === 0 ? `No ${noun}` : `${formatNumber(from + 1)}–${formatNumber(from + loaded)} of ${formatNumber(total)} ${noun}`;
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <p className="text-xs text-stone-600" aria-live="polite">
        {rangeText}
        {shown !== loaded && ` (${formatNumber(shown)} shown on this page)`}
      </p>
      <div className="flex items-center gap-2">
        <span className="text-xs text-stone-500 tabular-nums">
          Page {formatNumber(page + 1)} of {formatNumber(pages)}
        </span>
        <IconButton label="Previous page" disabled={page === 0} onClick={() => onPage(page - 1)} className="disabled:opacity-40 disabled:cursor-not-allowed">
          <ChevronLeft className="w-4 h-4" aria-hidden="true" />
        </IconButton>
        <IconButton label="Next page" disabled={page + 1 >= pages} onClick={() => onPage(page + 1)} className="disabled:opacity-40 disabled:cursor-not-allowed">
          <ChevronRight className="w-4 h-4" aria-hidden="true" />
        </IconButton>
      </div>
    </nav>
  );
}

// ---------------------------------------------------------------- dialogs

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Open dialogs, innermost last: only the innermost one handles keys. */
const dialogStack: HTMLElement[] = [];

/** Keeps Tab inside the dialog, closes it on Escape, and gives focus back to what had it before. */
function useDialogFocus(ref: React.RefObject<HTMLElement | null>, onClose: () => void, open: boolean) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const el = ref.current;
    if (!open || !el) return;
    const before = document.activeElement as HTMLElement | null;
    dialogStack.push(el);
    const first = el.querySelector<HTMLElement>('[data-autofocus]') ?? el.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? el).focus();
    const onKey = (e: KeyboardEvent) => {
      if (dialogStack[dialogStack.length - 1] !== el) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((n) => n.offsetParent !== null);
      if (!items.length) {
        e.preventDefault();
        el.focus();
        return;
      }
      const firstItem = items[0];
      const lastItem = items[items.length - 1];
      const active = document.activeElement;
      if (!el.contains(active)) {
        e.preventDefault();
        (e.shiftKey ? lastItem : firstItem).focus();
      } else if (e.shiftKey && (active === firstItem || active === el)) {
        e.preventDefault();
        lastItem.focus();
      } else if (!e.shiftKey && active === lastItem) {
        e.preventDefault();
        firstItem.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      const i = dialogStack.lastIndexOf(el);
      if (i >= 0) dialogStack.splice(i, 1);
      // The button that opened it may be gone (e.g. Revoke became Restore): then the dialog underneath gets focus.
      if (before && document.contains(before)) before.focus();
      else dialogStack[dialogStack.length - 1]?.focus();
    };
  }, [open, ref]);
}

export function Drawer({ title, subtitle, onClose, children }: { title: React.ReactNode; subtitle?: React.ReactNode; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useDialogFocus(ref, onClose, true);
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-stone-900/30" onClick={onClose} aria-hidden="true" />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative h-full w-full sm:max-w-xl bg-[#FAF8F5] shadow-2xl flex flex-col focus:outline-none"
      >
        <div className="flex items-start justify-between gap-3 px-4 sm:px-6 py-4 border-b border-stone-200 bg-white">
          <div className="min-w-0">
            <h2 id={titleId} className="font-display text-lg font-semibold text-stone-900 break-all">
              {title}
            </h2>
            {subtitle && <div className="mt-1">{subtitle}</div>}
          </div>
          <IconButton label="Close" onClick={onClose}>
            <X className="w-5 h-5" aria-hidden="true" />
          </IconButton>
        </div>
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

interface ConfirmOptions {
  title: string;
  body?: React.ReactNode;
  confirmLabel: string;
  danger?: boolean;
}

type ConfirmFn = (o: ConfirmOptions) => Promise<boolean>;
const ConfirmContext = createContext<ConfirmFn>(() => Promise.resolve(false));

export function useConfirm(): ConfirmFn {
  return useContext(ConfirmContext);
}

function ConfirmDialog({ options, onDone }: { options: ConfirmOptions; onDone: (ok: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const bodyId = useId();
  useDialogFocus(ref, () => onDone(false), true);
  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-4">
      <div className="absolute inset-0 bg-stone-900/40" onClick={() => onDone(false)} aria-hidden="true" />
      <div
        ref={ref}
        role="alertdialog"
        aria-modal="true"
        tabIndex={-1}
        aria-labelledby={titleId}
        aria-describedby={options.body ? bodyId : undefined}
        className="relative w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl focus:outline-none"
      >
        <h2 id={titleId} className="font-display text-lg font-semibold text-stone-900">
          {options.title}
        </h2>
        {options.body && (
          <div id={bodyId} className="mt-2 text-sm text-stone-600">
            {options.body}
          </div>
        )}
        <div className="mt-5 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
          <Button data-autofocus onClick={() => onDone(false)}>
            Cancel
          </Button>
          <Button variant={options.danger ? 'dangerSolid' : 'primary'} onClick={() => onDone(true)}>
            {options.confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- toasts

type ToastTone = 'success' | 'error';
interface ToastItem {
  id: number;
  text: string;
  tone: ToastTone;
}
const ToastContext = createContext<{ show: (text: string, tone?: ToastTone) => void }>({ show: () => {} });

export function useToast() {
  return useContext(ToastContext);
}

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const [confirmState, setConfirmState] = useState<{ options: ConfirmOptions; resolve: (ok: boolean) => void } | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const confirm = useCallback<ConfirmFn>(
    (options) => new Promise<boolean>((resolve) => setConfirmState({ options, resolve })),
    [],
  );

  const show = useCallback((text: string, tone: ToastTone = 'success') => {
    const id = nextId.current++;
    setToasts((t) => [...t.slice(-2), { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'error' ? 6000 : 3500);
  }, []);

  const toastValue = React.useMemo(() => ({ show }), [show]);

  return (
    <ConfirmContext.Provider value={confirm}>
      <ToastContext.Provider value={toastValue}>
        {children}
        {confirmState && (
          <ConfirmDialog
            options={confirmState.options}
            onDone={(ok) => {
              confirmState.resolve(ok);
              setConfirmState(null);
            }}
          />
        )}
        <div className="fixed bottom-4 inset-x-4 sm:inset-x-auto sm:right-6 z-[70] flex flex-col items-stretch sm:items-end gap-2" aria-live="polite">
          {toasts.map((t) => (
            <div
              key={t.id}
              role={t.tone === 'error' ? 'alert' : 'status'}
              className={cx(
                'flex items-start gap-2.5 rounded-xl px-4 py-3 text-sm shadow-lg sm:max-w-sm',
                t.tone === 'error' ? 'bg-rose-700 text-white' : 'bg-[#1C1917] text-white',
              )}
            >
              {t.tone === 'error' ? (
                <CircleAlert className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              ) : (
                <CircleCheck className="w-4 h-4 mt-0.5 shrink-0 text-[#F8B26A]" aria-hidden="true" />
              )}
              <span className="min-w-0">{t.text}</span>
            </div>
          ))}
        </div>
      </ToastContext.Provider>
    </ConfirmContext.Provider>
  );
}
