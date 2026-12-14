import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  BarChart3,
  FileSearch,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Shield,
  ShieldAlert,
  Sun,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { auth, authFetch, logOut } from './lib/firebase.ts';
import { AdminPortalPage } from './pages/AdminPortalPage.tsx';
import { AnalyticsPage } from './pages/AnalyticsPage.tsx';
import { CaseInspectorPage } from './pages/CaseInspectorPage.tsx';
import { DashboardPage } from './pages/DashboardPage.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import type { DbUser } from './types.ts';

type RouteState =
  | { view: 'login'; mode: 'user' | 'admin' }
  | { view: 'dashboard' }
  | { view: 'analytics'; statusFilter?: string }
  | { view: 'case'; caseId: string }
  | { view: 'admin' };

function parsePathToRoute(pathname: string): RouteState {
  if (pathname === '/admin/login') return { view: 'login', mode: 'admin' };
  if (pathname === '/login') return { view: 'login', mode: 'user' };
  if (pathname === '/analytics') return { view: 'analytics' };
  if (pathname === '/admin') return { view: 'admin' };
  if (pathname.startsWith('/cases/')) {
    const id = decodeURIComponent(pathname.slice('/cases/'.length));
    if (id) return { view: 'case', caseId: id };
  }
  return { view: 'dashboard' };
}

export default function App() {
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [dbUser, setDbUser] = useState<DbUser | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const [route, setRoute] = useState<RouteState>(() =>
    parsePathToRoute(window.location.pathname),
  );
  const [loginMode, setLoginMode] = useState<'user' | 'admin'>(() =>
    window.location.pathname === '/admin/login' ? 'admin' : 'user',
  );
  const [darkMode, setDarkMode] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [lastCaseId, setLastCaseId] = useState('CHK-2026-0001');

  const navigate = useCallback((path: string, nextRoute?: RouteState) => {
    window.history.pushState({}, '', path);
    setRoute(nextRoute ?? parsePathToRoute(path));
    setMobileMenuOpen(false);
  }, []);

  useEffect(() => {
    const onPop = () => setRoute(parsePathToRoute(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [darkMode]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFbUser(user);
      if (!user) {
        setDbUser(null);
        setAuthReady(true);
        return;
      }

      try {
        setAuthError(null);
        const res = await authFetch('/api/me');
        const payload = await res.json();
        if (!res.ok) {
          throw new Error(payload.error || 'Account verification failed');
        }
        setDbUser(payload.user);
        // Redirect off login page after sign in
        if (
          window.location.pathname === '/login' ||
          window.location.pathname === '/admin/login'
        ) {
          const dest =
            window.location.pathname === '/admin/login' &&
            payload.user?.role === 'admin'
              ? '/admin'
              : '/dashboard';
          navigate(dest);
        }
      } catch (err) {
        setAuthError(
          err instanceof Error ? err.message : 'Unable to verify user session.',
        );
        setDbUser(null);
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, [navigate]);

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-xs text-slate-400">
        Initializing VeriCheque Enterprise...
      </div>
    );
  }

  if (!fbUser || !dbUser || route.view === 'login') {
    return (
      <LoginPage
        mode={route.view === 'login' ? route.mode : loginMode}
        onSwitchMode={(m) => {
          setLoginMode(m);
          navigate(m === 'admin' ? '/admin/login' : '/login', {
            view: 'login',
            mode: m,
          });
        }}
        authError={authError}
      />
    );
  }

  const isAdmin = dbUser.role === 'admin';
  const activeRoute =
    route.view === 'admin' && !isAdmin ? { view: 'dashboard' as const } : route;

  const breadcrumbLabel =
    activeRoute.view === 'dashboard'
      ? 'Executive Overview'
      : activeRoute.view === 'analytics'
        ? 'Granular Case Explorer'
        : activeRoute.view === 'case'
          ? `Case Inspector / ${activeRoute.caseId}`
          : 'Admin Control Center';

  const navItems = [
    {
      id: 'dashboard',
      label: 'Executive Overview',
      icon: LayoutDashboard,
      active: activeRoute.view === 'dashboard',
      onClick: () => navigate('/dashboard', { view: 'dashboard' }),
    },
    {
      id: 'analytics',
      label: 'Case Explorer',
      icon: BarChart3,
      active: activeRoute.view === 'analytics',
      onClick: () => navigate('/analytics', { view: 'analytics' }),
    },
    {
      id: 'inspector',
      label: 'Cheque Inspector',
      icon: FileSearch,
      active: activeRoute.view === 'case',
      onClick: () =>
        navigate(`/cases/${encodeURIComponent(lastCaseId)}`, {
          view: 'case',
          caseId: lastCaseId,
        }),
    },
    ...(isAdmin
      ? [
          {
            id: 'admin',
            label: 'Admin Portal',
            icon: ShieldAlert,
            active: activeRoute.view === 'admin',
            onClick: () => navigate('/admin', { view: 'admin' }),
          },
        ]
      : []),
  ];

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-slate-200 bg-white/80 p-5 dark:border-slate-800 dark:bg-slate-950/90 lg:flex">
        <div>
          <button
            type="button"
            onClick={() => navigate('/dashboard', { view: 'dashboard' })}
            className="flex items-center gap-2.5 text-left"
          >
            <Shield className="h-6 w-6 text-sky-500 shrink-0" />
            <span className="font-display text-base font-bold tracking-tight whitespace-nowrap">
              VeriCheque
            </span>
          </button>

          <nav className="mt-8 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onClick}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    item.active
                      ? 'bg-sky-600 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
          <div className="text-xs">
            <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
              {dbUser.username}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {dbUser.role.toUpperCase()} · {dbUser.email}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label="Toggle theme"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-900"
            >
              {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span>{darkMode ? 'Light' : 'Dark'}</span>
            </button>
            <button
              type="button"
              onClick={() => logOut()}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-900"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 flex w-64 flex-col justify-between bg-white p-5 dark:bg-slate-950">
            <div>
              <div className="flex items-center justify-between">
                <span className="font-display text-base font-bold">VeriCheque</span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="mt-6 space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={item.onClick}
                      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium ${
                        item.active
                          ? 'bg-sky-600 text-white'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
            <button
              type="button"
              onClick={() => logOut()}
              className="flex items-center justify-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-4 border-b border-slate-200 bg-white/70 px-6 py-3.5 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/75">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-900 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              VeriCheque Enterprise /{' '}
              <strong className="font-semibold text-slate-900 dark:text-slate-100">
                {breadcrumbLabel}
              </strong>
            </span>
          </div>

          <div className="shrink-0">
            {isAdmin ? (
              <button
                type="button"
                onClick={() => navigate('/admin', { view: 'admin' })}
                className="rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 whitespace-nowrap"
              >
                Analyze Cheque
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate('/analytics', { view: 'analytics' })}
                className="rounded-lg bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 whitespace-nowrap"
              >
                Review Queue
              </button>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1400px] flex-1 p-6">
          {activeRoute.view === 'dashboard' && (
            <DashboardPage
              onOpenCase={(id) => {
                setLastCaseId(id);
                navigate(`/cases/${encodeURIComponent(id)}`, {
                  view: 'case',
                  caseId: id,
                });
              }}
              onOpenExplorer={(statusFilter) =>
                navigate('/analytics', { view: 'analytics', statusFilter })
              }
            />
          )}

          {activeRoute.view === 'analytics' && (
            <AnalyticsPage
              initialStatusFilter={activeRoute.statusFilter ?? 'all'}
              onOpenCase={(id) => {
                setLastCaseId(id);
                navigate(`/cases/${encodeURIComponent(id)}`, {
                  view: 'case',
                  caseId: id,
                });
              }}
            />
          )}

          {activeRoute.view === 'case' && (
            <CaseInspectorPage
              caseId={activeRoute.caseId}
              onBack={() => navigate('/analytics', { view: 'analytics' })}
              onOpenCase={(id) => {
                setLastCaseId(id);
                navigate(`/cases/${encodeURIComponent(id)}`, {
                  view: 'case',
                  caseId: id,
                });
              }}
            />
          )}

          {activeRoute.view === 'admin' && isAdmin && (
            <AdminPortalPage
              onOpenCase={(id) => {
                setLastCaseId(id);
                navigate(`/cases/${encodeURIComponent(id)}`, {
                  view: 'case',
                  caseId: id,
                });
              }}
            />
          )}
        </main>
      </div>
    </div>
  );
}
