import { Suspense, useCallback, useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate, useOutletContext } from 'react-router-dom';
import type { Account, Category, User } from '../shared/types';
import { api } from './api';
import { AssistantWidget } from './components/AssistantWidget';
import { ChunkBoundary } from './components/ChunkBoundary';
import { confirm } from './components/feedback';
import { ReminderBell, RemindersPanel, useReminders } from './components/Reminders';
import { ThemeToggle } from './components/ThemeToggle';
import {
  BankIcon,
  CalendarIcon,
  ChevronsLeftIcon,
  DashboardIcon,
  ListIcon,
  LogoutIcon,
  RepeatIcon,
  SettingsIcon,
  TagIcon,
  TargetIcon,
  WalletIcon,
} from './components/Icons';
import { currentPeriod } from './format';
import type { Period } from './format';

// Data shared across the app pages, provided by the layout's <Outlet> and read
// by each page route via useAppContext(). Kept in the layout (which never
// unmounts while navigating between pages) so month/categories/accounts persist.
export interface AppContext {
  period: Period;
  setPeriod: (p: Period) => void;
  categories: Category[];
  accounts: Account[];
  // False until the first fetch of each list settles, so pages can show a
  // loading state instead of flashing a false "no data / add your first" empty.
  accountsLoaded: boolean;
  categoriesLoaded: boolean;
  // Years that have transactions — drives the year picker (see PeriodPicker).
  availableYears: number[];
  onDataChanged: () => void;
  // Bumped by every onDataChanged, so a page holding its own data (Schedule)
  // can reload when something changed elsewhere — e.g. paid from the reminders.
  dataVersion: number;
  // The signed-in user (kept fresh here) + re-sync — used by /settings.
  user: User;
  refreshUser: () => void;
}

export function useAppContext(): AppContext {
  return useOutletContext<AppContext>();
}

// shortLabel: fits the 6-tab mobile tab bar; the sidebar shows the full label.
// tab: false keeps an entry out of that bar (sidebar only) — Categories is
// rarely visited, so on mobile it's reached from Settings instead.
const NAV: Array<{ to: string; label: string; shortLabel?: string; icon: JSX.Element; tab?: false }> = [
  { to: '/dashboard', label: 'Dashboard', icon: <DashboardIcon /> },
  { to: '/transactions', label: 'Transactions', icon: <ListIcon /> },
  { to: '/accounts', label: 'Accounts', icon: <BankIcon /> },
  { to: '/schedule', label: 'Schedule', icon: <CalendarIcon /> },
  { to: '/subscriptions', label: 'Subscriptions', shortLabel: 'Subs', icon: <RepeatIcon /> },
  { to: '/budgets', label: 'Budgets', icon: <TargetIcon /> },
  { to: '/categories', label: 'Categories', icon: <TagIcon />, tab: false },
];

const SIDEBAR_KEY = 'spendtracker-sidebar';

export default function AppLayout({ user, onLogout }: { user: User; onLogout: () => void }) {
  const navigate = useNavigate();
  // Both sign-out buttons (sidebar foot, mobile top bar) ask first: the icon
  // sits right beside Settings, so a stray click shouldn't end the session.
  const confirmLogout = async () => {
    const ok = await confirm({
      title: 'Sign out?',
      message: "You'll need to sign in again to get back to your account.",
      confirmLabel: 'Sign out',
    });
    if (ok) onLogout();
  };
  const [period, setPeriod] = useState<Period>(() => currentPeriod('month'));
  // Desktop sidebar collapse (icon rail). localStorage guarded: it can throw
  // in storage-blocked browsers, and this runs during render.
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_KEY) === 'collapsed';
    } catch {
      return false;
    }
  });
  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_KEY, next ? 'collapsed' : 'expanded');
      } catch {
        /* storage unavailable — state still applies this visit */
      }
      return next;
    });
  };
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountsLoaded, setAccountsLoaded] = useState(false);
  const [categoriesLoaded, setCategoriesLoaded] = useState(false);
  const [availableYears, setAvailableYears] = useState<number[]>([]);
  // Local copy so hasPassword/hasGoogle/currency can refresh after /settings changes.
  const [account, setAccount] = useState<User>(user);

  const refreshCategories = useCallback(async () => {
    try {
      setCategories(await api.categories.list());
    } catch {
      // pages surface real errors; a failed refresh here is non-fatal
    } finally {
      setCategoriesLoaded(true);
    }
  }, []);

  // Balances change with any transaction/transfer mutation, so this refreshes
  // alongside categories via onDataChanged.
  const refreshAccounts = useCallback(async () => {
    try {
      setAccounts(await api.accounts.list());
    } catch {
      // non-fatal
    } finally {
      setAccountsLoaded(true);
    }
  }, []);

  const refreshAccount = useCallback(async () => {
    try {
      const me = await api.auth.me();
      if (me.user) setAccount(me.user);
    } catch {
      // non-fatal
    }
  }, []);

  // Years with transactions change only when a tx lands in a new year, so this
  // rides along with the other refreshes rather than getting its own trigger.
  const refreshYears = useCallback(async () => {
    try {
      setAvailableYears(await api.reports.years());
    } catch {
      // non-fatal
    }
  }, []);

  useEffect(() => {
    void refreshCategories();
    void refreshAccounts();
    void refreshYears();
  }, [refreshCategories, refreshAccounts, refreshYears]);

  const [dataVersion, setDataVersion] = useState(0);
  const onDataChanged = useCallback(() => {
    void refreshCategories();
    void refreshAccounts();
    void refreshYears();
    setDataVersion((v) => v + 1);
  }, [refreshCategories, refreshAccounts, refreshYears]);

  const reminders = useReminders(account.id, accounts, dataVersion);
  const [remindersOpen, setRemindersOpen] = useState(false);

  const ctx: AppContext = {
    period,
    setPeriod,
    categories,
    accounts,
    accountsLoaded,
    categoriesLoaded,
    availableYears,
    onDataChanged,
    dataVersion,
    user: account,
    refreshUser: refreshAccount,
  };

  return (
    <div className="app">
      {/* Mobile-only top bar: brand + account actions (hidden on desktop). The
          nav itself lives in the bottom .tabbar on mobile, like a native app. */}
      <header className="mobile-topbar">
        <div className="logo">
          <span className="logo-badge">
            <WalletIcon size={17} />
          </span>
          SpendTracker
        </div>
        <div className="mobile-topbar-actions">
          <ReminderBell unseen={reminders.unseen} onClick={() => setRemindersOpen(true)} />
          <ThemeToggle />
          <button
            className="btn-icon"
            onClick={() => navigate('/settings')}
            title="Settings"
            aria-label="Settings"
          >
            <SettingsIcon />
          </button>
          <button
            className="btn-icon logout-btn"
            onClick={confirmLogout}
            title="Sign out"
            aria-label="Sign out"
          >
            <LogoutIcon />
          </button>
        </div>
      </header>

      <aside className={`sidebar ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
        <div className="sidebar-top">
          <div className="logo">
            <span className="logo-badge">
              <WalletIcon size={17} />
            </span>
            <span className="logo-text">SpendTracker</span>
          </div>
          <button
            className="btn-icon sidebar-toggle"
            onClick={toggleSidebar}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!sidebarCollapsed}
          >
            <ChevronsLeftIcon />
          </button>
        </div>
        <nav className="nav">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              title={item.label}
            >
              {item.icon}
              <span className="nav-label">{item.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="user-line" title={account.email}>
            <span className="user-email">{account.name || account.email}</span>
            <div className="user-actions">
              <ReminderBell unseen={reminders.unseen} onClick={() => setRemindersOpen(true)} />
              <ThemeToggle />
              <button className="btn-icon" onClick={() => navigate('/settings')} title="Settings">
                <SettingsIcon />
              </button>
              <button className="btn-icon logout-btn" onClick={confirmLogout} title="Sign out">
                <LogoutIcon />
              </button>
            </div>
          </div>
          <div className="sidebar-legal">
            <a href="/privacy" target="_blank" rel="noopener noreferrer">
              Privacy
            </a>
            <span aria-hidden="true">·</span>
            <a href="/terms" target="_blank" rel="noopener noreferrer">
              Terms
            </a>
          </div>
        </div>
      </aside>
      <main className="main">
        <ChunkBoundary>
          <Suspense fallback={<div className="loading">Loading…</div>}>
            <Outlet context={ctx} />
          </Suspense>
        </ChunkBoundary>
      </main>

      {remindersOpen && (
        <RemindersPanel
          state={reminders}
          accounts={accounts}
          categories={categories}
          onClose={() => setRemindersOpen(false)}
          onSaved={onDataChanged}
          onPlanner={() => {
            setRemindersOpen(false);
            navigate('/schedule');
          }}
        />
      )}

      {/* Floating AI chat, bottom right on every page (hidden when the
          server has no AI configured). */}
      <AssistantWidget userId={account.id} userName={account.name} />

      {/* Mobile-only bottom tab bar (hidden on desktop). */}
      <nav className="tabbar" aria-label="Primary">
        {NAV.filter((item) => item.tab !== false).map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) => `tab-item ${isActive ? 'active' : ''}`}
          >
            {item.icon}
            <span className="tab-label">{item.shortLabel ?? item.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
