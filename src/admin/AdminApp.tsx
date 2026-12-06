// The admin panel at /admin (subscriptions, users, gift codes and coupons, admins). Loaded lazily by App.tsx, so the public site never downloads it
// or supabase-js. Pages are picked by the URL hash (#coupons, #create, ...), so only /admin itself must be served.

import React, { useCallback, useEffect, useState } from 'react';
import './admin.css';
import { CreditCard, Eye, EyeOff, Gift, History, LayoutDashboard, LogOut, Settings, ShieldAlert, Smartphone, Ticket, TicketPlus, type LucideIcon } from 'lucide-react';
import { errorMessage, loadAdminApi, type AdminApi, type AdminUser, type ApiLoad } from './api';
import { Button, Card, FeedbackProvider, Field, Notice, Spinner, cx, focusRing, inputClass } from './ui';
import { Dashboard } from './pages/Dashboard';
import { CouponsPage } from './pages/Coupons';
import { CreateCodes } from './pages/CreateCodes';
import { GiftPurchases } from './pages/GiftPurchases';
import { Redemptions } from './pages/Redemptions';
import { SettingsPage } from './pages/Settings';
import { Subscriptions } from './pages/Subscriptions';
import { Users } from './pages/Users';

type PageKey = 'dashboard' | 'subscriptions' | 'users' | 'coupons' | 'create' | 'gifts' | 'redemptions' | 'settings';

const PAGES: { key: PageKey; label: string; icon: LucideIcon }[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'subscriptions', label: 'Subscriptions', icon: CreditCard },
  { key: 'users', label: 'Users', icon: Smartphone },
  { key: 'coupons', label: 'Coupons', icon: Ticket },
  { key: 'create', label: 'Create codes', icon: TicketPlus },
  { key: 'gifts', label: 'Gift purchases', icon: Gift },
  { key: 'redemptions', label: 'Redemptions', icon: History },
  { key: 'settings', label: 'Settings', icon: Settings },
];

function pageFromHash(): PageKey {
  const h = window.location.hash.replace(/^#\/?/, '').toLowerCase();
  return PAGES.some((p) => p.key === h) ? (h as PageKey) : 'dashboard';
}

function usePageMeta() {
  useEffect(() => {
    const title = document.title;
    document.title = 'Nitnem Tracker admin';
    const existing = Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="robots"]'));
    const previous = existing.map((m) => m.content);
    existing.forEach((m) => (m.content = 'noindex, nofollow'));
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex';
    document.head.appendChild(meta);
    return () => {
      document.title = title;
      existing.forEach((m, i) => (m.content = previous[i]));
      meta.remove();
    };
  }, []);
}

function Logo() {
  const [broken, setBroken] = useState(false);
  if (broken) return null;
  return <img src="/app-logo.png" alt="" className="w-8 h-8 object-contain shrink-0" onError={() => setBroken(true)} />;
}

function CenteredScreen({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#1C1917] font-sans antialiased flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">{children}</div>
    </div>
  );
}

function Brand({ subtitle }: { subtitle: string }) {
  return (
    <div className="flex items-center gap-3 mb-6">
      <Logo />
      <div>
        <p className="font-display text-lg font-semibold leading-none text-stone-900">Nitnem Tracker</p>
        <p className="text-xs text-stone-500 mt-1">{subtitle}</p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- screens before the panel

function NotConfigured({ reason }: { reason: string }) {
  return (
    <CenteredScreen>
      <Brand subtitle="Admin" />
      <Card className="p-6">
        <div className="w-10 h-10 rounded-xl bg-[#FFF7ED] text-[#D9771A] flex items-center justify-center mb-4">
          <Settings className="w-5 h-5" aria-hidden="true" />
        </div>
        <h1 className="font-display text-xl font-semibold text-stone-900">The admin panel is not configured</h1>
        <p className="mt-2 text-sm text-stone-600">{reason}</p>
        <p className="mt-3 text-sm text-stone-600">
          Set <code className="font-mono text-[13px] bg-stone-100 rounded px-1">VITE_SUPABASE_URL</code> and{' '}
          <code className="font-mono text-[13px] bg-stone-100 rounded px-1">VITE_SUPABASE_ANON_KEY</code> (for example in{' '}
          <code className="font-mono text-[13px] bg-stone-100 rounded px-1">.env.local</code>), then restart the dev server
          or build the site again.
        </p>
      </Card>
    </CenteredScreen>
  );
}

function SignIn({ api }: { api: AdminApi }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.signIn(email, password);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <CenteredScreen>
      <Brand subtitle="Admin panel" />
      <Card className="p-6">
        <h1 className="font-display text-xl font-semibold text-stone-900">Admin sign in</h1>
        <p className="mt-1 text-sm text-stone-600">For Nitnem Tracker admins. An admin adds new accounts under Settings.</p>
        <form onSubmit={submit} className="mt-5 space-y-4" noValidate>
          <Field label="Email">
            {({ id }) => (
              <input id={id} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} required />
            )}
          </Field>
          <Field label="Password">
            {({ id }) => (
              <div className="relative">
                <input
                  id={id}
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={cx(inputClass, 'pr-11')}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  className={cx('absolute right-1 top-1 w-8 h-8 inline-flex items-center justify-center rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-100 cursor-pointer', focusRing)}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
                </button>
              </div>
            )}
          </Field>
          {error && <Notice>{error}</Notice>}
          <Button type="submit" variant="primary" loading={busy} className="w-full">
            Sign in
          </Button>
        </form>
        {import.meta.env.DEV && api.demo && (
          <p className="mt-4 text-xs text-stone-500">
            Demo mode: any email and password sign in. An email with “notadmin” in it shows the screen for a non-admin
            account, and the password “wrong” shows the error.
          </p>
        )}
      </Card>
    </CenteredScreen>
  );
}

function NotAdmin({ api, user }: { api: AdminApi; user: AdminUser }) {
  return (
    <CenteredScreen>
      <Brand subtitle="Admin" />
      <Card className="p-6">
        <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-700 flex items-center justify-center mb-4">
          <ShieldAlert className="w-5 h-5" aria-hidden="true" />
        </div>
        <h1 className="font-display text-xl font-semibold text-stone-900">This account isn't an admin</h1>
        <p className="mt-2 text-sm text-stone-600">
          You're signed in as <span className="font-semibold text-stone-800 break-all">{user.email}</span>. An admin can add
          this account under Settings; then sign in again.
        </p>
        <Button className="mt-5" icon={<LogOut className="w-4 h-4" aria-hidden="true" />} onClick={() => void api.signOut()}>
          Sign out
        </Button>
      </Card>
    </CenteredScreen>
  );
}

// ---------------------------------------------------------------- the panel

function Shell({ api, user }: { api: AdminApi; user: AdminUser }) {
  const [page, setPage] = useState<PageKey>(pageFromHash);
  const [couponSearch, setCouponSearch] = useState<{ q: string; n: number }>({ q: '', n: 0 });
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    const onHash = () => {
      setPage(pageFromHash());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const go = useCallback((key: PageKey) => {
    if (pageFromHash() === key && window.location.hash) setPage(key);
    else window.location.hash = key;
  }, []);

  const openCoupons = useCallback(
    (q: string) => {
      setCouponSearch((s) => ({ q, n: s.n + 1 }));
      go('coupons');
    },
    [go],
  );

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#1C1917] font-sans antialiased">
      <a href="#admin-main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[80] focus:bg-white focus:px-3 focus:py-2 focus:rounded-lg focus:shadow">
        Skip to content
      </a>
      {import.meta.env.DEV && api.demo && (
        <div className="bg-[#FFF7ED] border-b border-[#F8C99A] text-[#7A3A06] text-xs text-center px-4 py-2">
          Demo mode: sample data in this browser tab only. Nothing is saved, and reloading starts over.
        </div>
      )}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-stone-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="flex items-center justify-between gap-3 h-14">
            <a href="#dashboard" className={cx('flex items-center gap-2.5 min-w-0 rounded-lg', focusRing)} aria-label="Nitnem Tracker admin, dashboard">
              <Logo />
              <span className="font-display font-semibold text-stone-900 truncate">Nitnem Tracker</span>
              <span className="hidden min-[380px]:inline rounded-md bg-stone-900 text-white text-[11px] font-semibold px-1.5 py-0.5">Admin</span>
            </a>
            <div className="flex items-center gap-2 min-w-0">
              <span className="hidden md:block text-xs text-stone-500 truncate max-w-[16rem]" title={user.email}>
                {user.email}
              </span>
              <Button
                size="sm"
                variant="ghost"
                icon={<LogOut className="w-4 h-4" aria-hidden="true" />}
                loading={signingOut}
                onClick={async () => {
                  setSigningOut(true);
                  try {
                    await api.signOut();
                  } finally {
                    setSigningOut(false);
                  }
                }}
              >
                Sign out
              </Button>
            </div>
          </div>
          <nav aria-label="Admin" className="-mx-4 sm:mx-0 overflow-x-auto">
            <ul className="flex gap-1 px-4 sm:px-0 min-w-max">
              {PAGES.map((p) => {
                const Icon = p.icon;
                const current = page === p.key;
                return (
                  <li key={p.key}>
                    <a
                      href={`#${p.key}`}
                      aria-current={current ? 'page' : undefined}
                      onClick={(e) => {
                        if (p.key === 'coupons') {
                          e.preventDefault();
                          openCoupons('');
                        }
                      }}
                      className={cx(
                        'relative inline-flex items-center gap-2 h-11 px-3 text-sm font-semibold whitespace-nowrap rounded-t-lg transition-colors',
                        current ? 'text-stone-900' : 'text-stone-500 hover:text-stone-900',
                        'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#D9771A]',
                      )}
                    >
                      <Icon className={cx('w-4 h-4', current ? 'text-[#D9771A]' : 'text-stone-400')} aria-hidden="true" />
                      {p.label}
                      <span className={cx('absolute left-2 right-2 -bottom-px h-0.5 rounded-full', current ? 'bg-[#F28C28]' : 'bg-transparent')} aria-hidden="true" />
                    </a>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      </header>

      <main id="admin-main" tabIndex={-1} className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 focus:outline-none">
        {page === 'dashboard' && <Dashboard api={api} />}
        {page === 'subscriptions' && <Subscriptions api={api} />}
        {page === 'users' && <Users api={api} onOpenCode={openCoupons} />}
        {page === 'settings' && <SettingsPage api={api} user={user} />}
        {page === 'coupons' && <CouponsPage key={couponSearch.n} api={api} initialSearch={couponSearch.q} />}
        {page === 'create' && <CreateCodes api={api} onViewCodes={openCoupons} />}
        {page === 'gifts' && <GiftPurchases api={api} onOpenCode={openCoupons} />}
        {page === 'redemptions' && <Redemptions api={api} onOpenCode={openCoupons} />}
      </main>
    </div>
  );
}

// ---------------------------------------------------------------- sign-in state

function AuthGate({ api }: { api: AdminApi }) {
  const [user, setUser] = useState<AdminUser | null | undefined>(undefined);
  const [check, setCheck] = useState<{ user: AdminUser; result: 'checking' | 'yes' | 'no' | 'error'; message?: string } | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    // Keeps the same object while the same account stays signed in (token refreshes), so the admin check runs once.
    const update = (u: AdminUser | null) => setUser((prev) => (prev && u && prev.id === u.id && prev.email === u.email ? prev : u));
    const unsubscribe = api.onAuthChange(update);
    api.getUser().then(update, () => update(null));
    return unsubscribe;
  }, [api]);

  useEffect(() => {
    if (!user) {
      setCheck(null);
      return;
    }
    let cancelled = false;
    setCheck({ user, result: 'checking' });
    api.isAdmin().then(
      (ok) => !cancelled && setCheck({ user, result: ok ? 'yes' : 'no' }),
      (e) => !cancelled && setCheck({ user, result: 'error', message: errorMessage(e) }),
    );
    return () => {
      cancelled = true;
    };
  }, [api, user, retry]);

  if (user === undefined) return <CenteredScreen><Spinner /></CenteredScreen>;
  if (user === null) return <SignIn api={api} />;
  if (!check || check.user !== user || check.result === 'checking') {
    return <CenteredScreen><Spinner label="Checking your account" /></CenteredScreen>;
  }
  if (check.result === 'no') return <NotAdmin api={api} user={user} />;
  if (check.result === 'error') {
    return (
      <CenteredScreen>
        <Brand subtitle="Admin" />
        <Notice
          action={
            <div className="flex flex-col gap-2">
              <Button size="sm" onClick={() => setRetry((n) => n + 1)}>
                Try again
              </Button>
              <Button size="sm" variant="ghost" onClick={() => void api.signOut()}>
                Sign out
              </Button>
            </div>
          }
        >
          {check.message}
        </Notice>
      </CenteredScreen>
    );
  }
  return <Shell api={api} user={user} />;
}

export default function AdminApp() {
  usePageMeta();
  const [load, setLoad] = useState<ApiLoad | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadAdminApi().then(
      (l) => !cancelled && setLoad(l),
      (e) => !cancelled && setLoad({ status: 'not_configured', reason: errorMessage(e) }),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  if (!load) return <CenteredScreen><Spinner /></CenteredScreen>;
  if (load.status === 'not_configured') return <NotConfigured reason={load.reason} />;
  return (
    <FeedbackProvider>
      <AuthGate api={load.api} />
    </FeedbackProvider>
  );
}
