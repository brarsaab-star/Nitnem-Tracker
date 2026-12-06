// Settings: your password, who the admins are, and where the app's other settings live (Google Play Console, the
// server), with what data is kept and for how long.

import React, { useState } from 'react';
import { Database, ExternalLink, KeyRound, Server, ShieldCheck, SlidersHorizontal, Trash2, UserPlus } from 'lucide-react';
import { errorMessage, NoAccountError, type AdminApi, type AdminUser } from '../api';
import { formatDate, formatDateTime } from '../format';
import { useLoad } from '../useLoad';
import { Button, Card, Chip, Facts, Field, Notice, PageHeader, Spinner, cx, focusRing, inputClass, useConfirm, useToast } from '../ui';

function Section({ title, description, icon, children }: { title: string; description?: React.ReactNode; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card className="p-5 sm:p-6">
      <div className="flex items-start gap-3 mb-4">
        <div className="w-9 h-9 rounded-xl bg-[#FFF7ED] text-[#D9771A] flex items-center justify-center shrink-0">{icon}</div>
        <div className="min-w-0">
          <h2 className="font-display text-lg font-semibold text-stone-900">{title}</h2>
          {description && <p className="mt-0.5 text-sm text-stone-600">{description}</p>}
        </div>
      </div>
      {children}
    </Card>
  );
}

function ExtLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer noopener" className={cx('inline-flex items-center gap-1 font-semibold text-stone-900 underline underline-offset-2 rounded', focusRing)}>
      {children}
      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}

// ---------------------------------------------------------------- your account

function ChangePassword({ api, email }: { api: AdminApi; email: string }) {
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) return setError('Use at least 8 characters.');
    if (password !== again) return setError("The two passwords don't match.");
    setBusy(true);
    setError(null);
    try {
      await api.changePassword(password);
      setPassword('');
      setAgain('');
      toast.show('Password changed. Use it next time you sign in.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3 max-w-md" noValidate>
      <h3 className="text-sm font-semibold text-stone-900">Change password</h3>
      {/* For password managers: which account this password belongs to. */}
      <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
      <Field label="New password">
        {({ id }) => <input id={id} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />}
      </Field>
      <Field label="New password again">
        {({ id }) => <input id={id} type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} className={inputClass} />}
      </Field>
      {error && <Notice>{error}</Notice>}
      <Button type="submit" variant="primary" loading={busy}>
        Change password
      </Button>
    </form>
  );
}

// ---------------------------------------------------------------- admins

function AddAdmin({ api, onAdded }: { api: AdminApi; onAdded: () => void }) {
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [needsAccount, setNeedsAccount] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setEmail('');
    setPassword('');
    setNeedsAccount(false);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const address = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) return setError("That doesn't look like an email address.");
    setBusy(true);
    setError(null);
    try {
      if (needsAccount) {
        if (password.length < 8) {
          setError('Choose a temporary password of at least 8 characters.');
          return;
        }
        await api.createAdmin(address, password);
        toast.show(`Made an account for ${address} and added it as an admin. Give them the temporary password privately.`);
      } else {
        await api.addAdmin(address);
        toast.show(`${address} is now an admin.`);
      }
      reset();
      onAdded();
    } catch (err) {
      if (err instanceof NoAccountError) setNeedsAccount(true);
      else setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-5 pt-5 border-t border-stone-200 space-y-3" noValidate>
      <h3 className="text-sm font-semibold text-stone-900">Add an admin</h3>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1 min-w-0">
          <Field label="Email">
            {({ id }) => (
              <input
                id={id}
                type="email"
                autoComplete="off"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (needsAccount) setNeedsAccount(false);
                }}
                placeholder="name@example.com"
                className={inputClass}
              />
            )}
          </Field>
        </div>
        {!needsAccount && (
          <Button type="submit" variant="primary" loading={busy} icon={<UserPlus className="w-4 h-4" aria-hidden="true" />}>
            Add admin
          </Button>
        )}
      </div>
      {needsAccount && (
        <div className="space-y-3">
          <Notice tone="info">
            No account has this email yet. Choose a temporary password to make one. Tell them the password privately (not in
            the same message as the email); they can change it here under Settings after signing in.
          </Notice>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1 min-w-0">
              <Field label="Temporary password">
                {({ id }) => <input id={id} type="text" autoComplete="off" spellCheck={false} value={password} onChange={(e) => setPassword(e.target.value)} className={cx(inputClass, 'font-mono')} />}
              </Field>
            </div>
            <div className="flex gap-2">
              <Button type="button" onClick={reset} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={busy} icon={<UserPlus className="w-4 h-4" aria-hidden="true" />}>
                Make account and add
              </Button>
            </div>
          </div>
        </div>
      )}
      {error && <Notice>{error}</Notice>}
    </form>
  );
}

function Admins({ api, user }: { api: AdminApi; user: AdminUser }) {
  const confirm = useConfirm();
  const toast = useToast();
  const admins = useLoad(() => api.listAdmins(), [api]);
  const [removing, setRemoving] = useState<string | null>(null);

  async function remove(id: string, email: string) {
    const ok = await confirm({
      title: `Remove ${email}?`,
      body: 'They can no longer open the admin panel. Their account stays, so you can add them again later.',
      confirmLabel: 'Remove admin',
      danger: true,
    });
    if (!ok) return;
    setRemoving(id);
    try {
      await api.removeAdmin(id);
      toast.show(`${email} is no longer an admin.`);
      admins.reload();
    } catch (err) {
      toast.show(errorMessage(err), 'error');
    } finally {
      setRemoving(null);
    }
  }

  return (
    <>
      {admins.error && <Notice action={<Button size="sm" onClick={admins.reload}>Try again</Button>}>{admins.error}</Notice>}
      {!admins.data && admins.loading ? (
        <Spinner label="Loading admins" />
      ) : (
        <ul className="divide-y divide-stone-100 rounded-xl border border-stone-200">
          {(admins.data ?? []).map((a) => {
            const you = a.user_id === user.id;
            return (
              <li key={a.user_id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-stone-900 break-all">
                    {a.email}
                    {you && <Chip tone="kesari">You</Chip>}
                  </p>
                  <p className="mt-0.5 text-xs text-stone-500">
                    Admin since {formatDate(a.added_at)}, {a.last_sign_in_at ? `last signed in ${formatDateTime(a.last_sign_in_at)}` : 'never signed in'}
                  </p>
                </div>
                {!you && (
                  <Button size="sm" variant="danger" icon={<Trash2 className="w-3.5 h-3.5" aria-hidden="true" />} loading={removing === a.user_id} disabled={!!removing} onClick={() => remove(a.user_id, a.email)}>
                    Remove
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <AddAdmin api={api} onAdded={admins.reload} />
    </>
  );
}

// ---------------------------------------------------------------- the page

export function SettingsPage({ api, user }: { api: AdminApi; user: AdminUser }) {
  const projectRef = api.backendHost.endsWith('.supabase.co') ? api.backendHost.split('.')[0] : null;

  return (
    <div>
      <PageHeader title="Settings" description="Your account, the admins, and where the app's other settings are changed." />
      <div className="grid gap-5 lg:grid-cols-2 items-start">
        <div className="space-y-5">
          <Section title="Your account" icon={<KeyRound className="w-4 h-4" aria-hidden="true" />} description={<>Signed in as <span className="font-semibold text-stone-800 break-all">{user.email}</span>.</>}>
            <ChangePassword api={api} email={user.email} />
          </Section>

          <Section title="Admins" icon={<ShieldCheck className="w-4 h-4" aria-hidden="true" />} description="Everyone who can open this panel. Admins can make codes, give time and add or remove other admins.">
            <Admins api={api} user={user} />
          </Section>
        </div>

        <div className="space-y-5">
          <Section title="App settings" icon={<SlidersHorizontal className="w-4 h-4" aria-hidden="true" />} description="Set outside this panel.">
            <dl className="space-y-4 text-sm">
              <div>
                <dt className="font-semibold text-stone-900">Prices and the free trial</dt>
                <dd className="mt-1 text-stone-600">
                  In <ExtLink href="https://play.google.com/console">Google Play Console</ExtLink>: Monetize with Play, Products,
                  Subscriptions, <span className="font-mono text-[13px]">nitnem_premium</span>, then the{' '}
                  <span className="font-mono text-[13px]">monthly</span> and <span className="font-mono text-[13px]">yearly</span> base
                  plans and their free-trial offers. The app shows whatever Google Play has, in each buyer's currency.
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-stone-900">Refunds and cancellations</dt>
                <dd className="mt-1 text-stone-600">
                  In Google Play Console under Order management (search the order number). For gifts, press{' '}
                  <a href="#dashboard" className={cx('font-semibold text-stone-900 underline underline-offset-2 rounded', focusRing)}>
                    Check refunds
                  </a>{' '}
                  on the Dashboard afterwards so their codes stop working.
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-stone-900">How long unused gift codes work</dt>
                <dd className="mt-1 text-stone-600">
                  365 days from purchase, unless the server setting <span className="font-mono text-[13px]">GIFT_CODE_VALID_DAYS</span> says
                  otherwise (Supabase, Edge Functions, Secrets). Promo codes use the expiry you give each one.
                </dd>
              </div>
            </dl>
          </Section>

          <Section title="Server" icon={<Server className="w-4 h-4" aria-hidden="true" />}>
            <Facts
              items={[
                ['Connected to', <span className="font-mono text-[13px] break-all">{api.backendHost}</span>],
                [
                  'Supabase',
                  projectRef ? <ExtLink href={`https://supabase.com/dashboard/project/${projectRef}`}>Open the project</ExtLink> : 'Not available',
                ],
              ]}
            />
          </Section>

          <Section title="Data kept" icon={<Database className="w-4 h-4" aria-hidden="true" />} description="Deleted automatically every night, as the privacy policy says.">
            <ul className="space-y-2 text-sm text-stone-600 list-none">
              <li>
                <span className="font-semibold text-stone-800">Subscriptions:</span> 90 days after they end.
              </li>
              <li>
                <span className="font-semibold text-stone-800">A phone's use of a code:</span> 90 days after the time it gave ended, or after it was revoked.
              </li>
              <li>
                <span className="font-semibold text-stone-800">Gift purchases:</span> 2 years after purchase (for refunds and accounts). Their codes stay,
                no longer linked to the order.
              </li>
              <li>
                <span className="font-semibold text-stone-800">Never stored:</span> names, emails or phone numbers of app users.
              </li>
            </ul>
          </Section>
        </div>
      </div>
    </div>
  );
}
