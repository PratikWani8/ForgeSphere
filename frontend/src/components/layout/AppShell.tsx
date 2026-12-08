import React, { useEffect, useMemo, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { useShallow } from 'zustand/react/shallow';
import {
  Activity,
  BarChart3,
  Bell,
  Bot,
  Box,
  CheckCheck,
  ChevronRight,
  Cpu,
  FileBarChart,
  FlaskConical,
  LayoutDashboard,
  LogOut,
  Menu,
  Pause,
  Play,
  Search,
  Settings,
  ShieldAlert,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { useAuthStore } from '../../stores/useAuthStore';
import { useFactoryStore } from '../../stores/useFactoryStore';
import { api } from '../../services/api';
import { ForgeLogo } from '../common/UiFeedback';
import { StatusBadge } from '../common/StatusBadge';

const NAV_ITEMS = [
  { path: '/', label: 'Command Center', icon: LayoutDashboard },
  { path: '/digital-twin', label: 'Digital Twin', icon: Box },
  { path: '/machines', label: 'Machine Intelligence', icon: Cpu },
  { path: '/production', label: 'Production Analytics', icon: BarChart3 },
  { path: '/energy', label: 'Energy Intelligence', icon: Zap },
  { path: '/decisions', label: 'AI Decision Center', icon: ShieldAlert },
  { path: '/simulator', label: 'What-If Simulator', icon: FlaskConical },
  { path: '/maintenance', label: 'Maintenance Center', icon: Wrench },
  { path: '/copilot', label: 'Factory Copilot', icon: Bot },
  { path: '/reports', label: 'Reports & Insights', icon: FileBarChart },
  { path: '/settings', label: 'Settings', icon: Settings },
];

export const AppShell: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuthStore(
    useShallow((s) => ({ user: s.user, logout: s.logout }))
  );
  const {
    connected,
    machinesById,
    simulation,
    notifications,
    unreadCount,
    toasts,
    dismissToast,
    hydrateNotifications,
    activeFactoryId,
  } = useFactoryStore(
    useShallow((s) => ({
      connected: s.connected,
      machinesById: s.machinesById,
      simulation: s.simulation,
      notifications: s.notifications,
      unreadCount: s.unreadCount,
      toasts: s.toasts,
      dismissToast: s.dismissToast,
      hydrateNotifications: s.hydrateNotifications,
      activeFactoryId: s.activeFactoryId,
    }))
  );

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [notifDrawer, setNotifDrawer] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenu(false);
        setNotifDrawer(false);
        setMobileSearchOpen(false);
        setSearchFocused(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const activeNav = useMemo(() => {
    if (location.pathname === '/') return NAV_ITEMS[0];
    return (
      NAV_ITEMS.slice(1).find((n) => location.pathname.startsWith(n.path)) || NAV_ITEMS[0]
    );
  }, [location.pathname]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const machineMatches = Object.values(machinesById)
      .filter(
        (m) =>
          m.machineId.toLowerCase().includes(q) ||
          m.name.toLowerCase().includes(q) ||
          m.productionStage.toLowerCase().includes(q)
      )
      .map((m) => ({
        label: `${m.machineId} — ${m.name}`,
        sub: `${m.productionStage} (${m.status})`,
        path: `/machines/${m.machineId}`,
      }));

    const navMatches = NAV_ITEMS.filter((n) => n.label.toLowerCase().includes(q)).map((n) => ({
      label: n.label,
      sub: 'Module',
      path: n.path,
    }));

    return [...machineMatches, ...navMatches].slice(0, 7);
  }, [searchQuery, machinesById]);

  const handleToggleSim = async () => {
    if (!activeFactoryId) return;
    try {
      if (simulation?.status === 'running') {
        await api.post('/simulation/pause', { factoryId: activeFactoryId });
      } else {
        await api.post('/simulation/start', { factoryId: activeFactoryId });
      }
    } catch {
      // ignore if read-only role
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.patch('/notifications/read-all', { factoryId: activeFactoryId });
      hydrateNotifications(notifications.map((n) => ({ ...n, isRead: true })));
    } catch {
      // ignore
    }
  };

  const canControlSim =
    user?.role &&
    ['Admin', 'Factory Manager', 'Production Manager', 'Maintenance Engineer'].includes(user.role);

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-[#101418] text-[#F3F6F8]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-md focus:border focus:border-[#00D5FF] focus:bg-[#171D23] focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-[#00D5FF]"
      >
        Skip to main content
      </a>

      {/* Desktop Sidebar */}
      <aside
        aria-label="Primary navigation"
        className={`hidden md:flex shrink-0 flex-col border-r border-[#34414C] bg-[#171D23] transition-all duration-200 ${
          sidebarOpen ? 'w-64' : 'w-[72px]'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-[#34414C] px-4">
          <ForgeLogo compact={!sidebarOpen} />
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            className="rounded p-1.5 text-[#9BAAB6] hover:bg-[#202830] hover:text-[#F3F6F8]"
            title="Toggle navigation"
            aria-label={sidebarOpen ? 'Collapse navigation sidebar' : 'Expand navigation sidebar'}
            aria-expanded={sidebarOpen}
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-2.5 py-4" aria-label="Main modules">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.path === '/'
                ? location.pathname === '/'
                : location.pathname.startsWith(item.path);
            return (
              <Link
                key={item.path}
                to={item.path}
                title={item.label}
                aria-current={active ? 'page' : undefined}
                className={`flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? 'border border-[#00D5FF]/40 bg-[#00D5FF]/10 text-[#00D5FF]'
                    : 'border border-transparent text-[#9BAAB6] hover:bg-[#202830] hover:text-[#F3F6F8]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                {sidebarOpen && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-[#34414C] px-3 py-2.5">
          <div
            className="flex items-center gap-2 rounded bg-[#101418] px-2.5 py-1.5 text-[11px] text-[#9BAAB6]"
            aria-live="polite"
          >
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                connected ? 'bg-[#32D583]' : 'bg-[#F5B942]'
              }`}
              aria-hidden="true"
            />
            {sidebarOpen && (
              <span className="truncate">
                {connected ? 'Socket.IO Live Sync' : 'Live Sync Standby'}
              </span>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileMenu && (
          <div
            className="fixed inset-0 z-50 flex md:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation menu"
          >
            <motion.div
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ duration: 0.18 }}
              className="flex h-full w-64 max-w-[85vw] flex-col border-r border-[#34414C] bg-[#171D23] p-4"
            >
              <div className="mb-4 flex items-center justify-between">
                <ForgeLogo />
                <button
                  type="button"
                  onClick={() => setMobileMenu(false)}
                  className="rounded p-1 text-[#9BAAB6] hover:bg-[#202830]"
                  aria-label="Close navigation"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>

              <div className="mb-3 rounded border border-[#34414C] bg-[#101418] p-2.5 text-xs">
                <div className="font-semibold text-[#F3F6F8] truncate">{user?.name}</div>
                <div className="text-[11px] text-[#00D5FF]">{user?.role}</div>
              </div>

              <nav className="flex-1 space-y-1 overflow-y-auto pr-1" aria-label="Mobile modules">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active =
                    item.path === '/'
                      ? location.pathname === '/'
                      : location.pathname.startsWith(item.path);
                  return (
                    <Link
                      key={item.path}
                      to={item.path}
                      onClick={() => setMobileMenu(false)}
                      aria-current={active ? 'page' : undefined}
                      className={`flex items-center gap-3 rounded px-3 py-2 text-sm transition-colors ${
                        active
                          ? 'border border-[#00D5FF]/40 bg-[#00D5FF]/10 text-[#00D5FF]'
                          : 'text-[#9BAAB6] hover:bg-[#202830] hover:text-[#F3F6F8]'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </nav>

              <div className="mt-3 space-y-2 border-t border-[#34414C] pt-3">
                <div className="flex items-center justify-between rounded bg-[#202830] px-2.5 py-2 text-xs">
                  <span className="flex items-center gap-1.5 text-[#9BAAB6]">
                    <Activity className="h-3.5 w-3.5 text-[#00D5FF]" aria-hidden="true" />
                    SIM #{simulation?.tickCount ?? 0}
                  </span>
                  <StatusBadge status={simulation?.status || 'idle'} showDot />
                </div>
                <div className="flex items-center gap-2 rounded bg-[#101418] px-2.5 py-1.5 text-[11px] text-[#9BAAB6]">
                  <span
                    className={`h-2 w-2 rounded-full ${connected ? 'bg-[#32D583]' : 'bg-[#F5B942]'}`}
                    aria-hidden="true"
                  />
                  <span>{connected ? 'Socket.IO Live Sync' : 'Live Sync Standby'}</span>
                </div>
              </div>
            </motion.div>
            <div className="flex-1 bg-black/60" onClick={() => setMobileMenu(false)} />
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Navigation */}
        <header className="shrink-0 border-b border-[#34414C] bg-[#171D23]">
          <div className="flex h-14 sm:h-16 items-center justify-between gap-2 sm:gap-4 px-3 sm:px-4 lg:px-6">
            <div className="flex min-w-0 items-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={() => setMobileMenu(true)}
                className="rounded p-1.5 text-[#9BAAB6] hover:bg-[#202830] md:hidden"
                aria-label="Open navigation"
                aria-expanded={mobileMenu}
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </button>
              <div className="min-w-0">
                <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-[#9BAAB6]">
                  <span>ForgeSphere</span>
                  <ChevronRight className="h-3 w-3 shrink-0" />
                  <span className="truncate">Detroit Plant 01</span>
                  <ChevronRight className="h-3 w-3 shrink-0" />
                  <span className="truncate text-[#00D5FF]">{activeNav.label}</span>
                </div>
                <h1 className="truncate text-sm sm:text-base font-semibold text-[#F3F6F8]">
                  {activeNav.label}
                </h1>
              </div>
            </div>

            {/* Desktop Search */}
            <div className="relative hidden max-w-xs flex-1 lg:block">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#9BAAB6]" />
              <input
                type="search"
                aria-label="Search machine or module"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                placeholder="Search machine (CNC-001) or module..."
                className="w-full rounded-md border border-[#34414C] bg-[#101418] py-1.5 pl-9 pr-3 text-xs text-[#F3F6F8] placeholder-[#9BAAB6] focus:border-[#00D5FF] focus:outline-none"
              />
              {searchFocused && searchResults.length > 0 && (
                <div
                  role="listbox"
                  aria-label="Search results"
                  className="absolute left-0 right-0 top-10 z-40 rounded-md border border-[#34414C] bg-[#202830] py-1 shadow-xl"
                >
                  {searchResults.map((res) => (
                    <button
                      type="button"
                      role="option"
                      key={res.path + res.label}
                      onMouseDown={() => {
                        navigate(res.path);
                        setSearchQuery('');
                      }}
                      className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-[#252E37]"
                    >
                      <span className="truncate font-medium text-[#F3F6F8]">{res.label}</span>
                      <span className="ml-2 shrink-0 text-[10px] text-[#9BAAB6]">{res.sub}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Right Controls */}
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
              {/* Mobile Search Trigger */}
              <button
                onClick={() => setMobileSearchOpen((v) => !v)}
                className="rounded-md border border-[#34414C] bg-[#202830] p-1.5 sm:p-2 text-[#9BAAB6] hover:text-[#F3F6F8] lg:hidden"
                aria-label="Toggle search"
              >
                <Search className="h-4 w-4" />
              </button>

              {/* Compact Mobile Sim Control */}
              {canControlSim && (
                <button
                  type="button"
                  onClick={handleToggleSim}
                  className="flex sm:hidden items-center gap-1 rounded-md border border-[#34414C] bg-[#202830] px-2 py-1.5 text-[11px] font-mono text-[#00D5FF]"
                  title={simulation?.status === 'running' ? 'Pause simulation' : 'Start simulation'}
                  aria-label={simulation?.status === 'running' ? 'Pause simulation' : 'Start simulation'}
                >
                  {simulation?.status === 'running' ? (
                    <Pause className="h-3.5 w-3.5 text-[#F5B942]" />
                  ) : (
                    <Play className="h-3.5 w-3.5 text-[#32D583]" />
                  )}
                  <span>#{simulation?.tickCount ?? 0}</span>
                </button>
              )}

              {/* Simulation Pill (sm+) */}
              <div className="hidden sm:flex items-center gap-2 rounded-md border border-[#34414C] bg-[#202830] px-2.5 py-1.5">
                <Activity className="h-3.5 w-3.5 text-[#00D5FF]" />
                <span className="hidden md:inline text-[11px] font-medium text-[#9BAAB6]">SIM</span>
                <StatusBadge status={simulation?.status || 'idle'} showDot />
                <span className="font-mono text-[11px] text-[#9BAAB6]">
                  #{simulation?.tickCount ?? 0}
                </span>
                {canControlSim && (
                  <button
                    type="button"
                    onClick={handleToggleSim}
                    className="ml-1 rounded bg-[#252E37] p-1 text-[#00D5FF] hover:bg-[#34414C]"
                    title={simulation?.status === 'running' ? 'Pause simulation' : 'Start simulation'}
                    aria-label={simulation?.status === 'running' ? 'Pause simulation' : 'Start simulation'}
                  >
                    {simulation?.status === 'running' ? (
                      <Pause className="h-3 w-3" />
                    ) : (
                      <Play className="h-3 w-3" />
                    )}
                  </button>
                )}
              </div>

              {/* Notification Bell */}
              <button
                type="button"
                onClick={() => setNotifDrawer((v) => !v)}
                className="relative rounded-md border border-[#34414C] bg-[#202830] p-1.5 sm:p-2 text-[#9BAAB6] hover:text-[#F3F6F8]"
                aria-label={`Notifications (${unreadCount} unread)`}
                aria-expanded={notifDrawer}
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#FF8A32] px-1 text-[10px] font-bold text-[#101418]">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {/* User Pill */}
              <div className="flex items-center gap-2 border-l border-[#34414C] pl-2 sm:pl-3">
                <div className="hidden text-right md:block">
                  <p className="text-xs font-semibold text-[#F3F6F8]">{user?.name}</p>
                  <p className="text-[10px] text-[#00D5FF]">{user?.role}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="rounded-md border border-[#34414C] bg-[#202830] p-1.5 sm:p-2 text-[#9BAAB6] hover:border-[#F04438]/50 hover:text-[#F04438]"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          {/* Expandable Mobile/Tablet Search Bar */}
          {mobileSearchOpen && (
            <div className="border-t border-[#34414C] px-3 py-2 lg:hidden">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#9BAAB6]" />
                <input
                  type="search"
                  aria-label="Search machine or module"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                  placeholder="Search machine (CNC-001) or module..."
                  className="w-full rounded-md border border-[#34414C] bg-[#101418] py-1.5 pl-9 pr-3 text-xs text-[#F3F6F8] placeholder-[#9BAAB6] focus:border-[#00D5FF] focus:outline-none"
                />
                {searchFocused && searchResults.length > 0 && (
                  <div className="absolute left-0 right-0 top-10 z-40 rounded-md border border-[#34414C] bg-[#202830] py-1 shadow-xl">
                    {searchResults.map((res) => (
                      <button
                        key={res.path + res.label}
                        onMouseDown={() => {
                          navigate(res.path);
                          setSearchQuery('');
                          setMobileSearchOpen(false);
                        }}
                        className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-[#252E37]"
                      >
                        <span className="truncate font-medium text-[#F3F6F8]">{res.label}</span>
                        <span className="ml-2 shrink-0 text-[10px] text-[#9BAAB6]">{res.sub}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </header>

        {/* Page Viewport */}
        <main id="main-content" tabIndex={-1} className="flex-1 overflow-y-auto p-3 sm:p-4 lg:p-6 focus:outline-none">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16 }}
            className="mx-auto max-w-[1600px]"
          >
            <Outlet />
          </motion.div>
        </main>
      </div>

      {/* Notification Drawer */}
      <AnimatePresence>
        {notifDrawer && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Operational alerts"
            initial={{ opacity: 0, x: 280 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 280 }}
            className="fixed bottom-0 right-0 top-14 sm:top-16 z-40 flex w-full sm:w-80 flex-col border-l border-[#34414C] bg-[#171D23] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#34414C] px-4 py-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#F3F6F8]">
                Operational Alerts ({unreadCount})
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="flex items-center gap-1 text-[11px] text-[#00D5FF] hover:underline"
                >
                  <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" /> Read all
                </button>
                <button
                  type="button"
                  onClick={() => setNotifDrawer(false)}
                  className="rounded p-1 text-[#9BAAB6] hover:text-[#F3F6F8]"
                  aria-label="Close alerts panel"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto p-3">
              {notifications.length === 0 ? (
                <p className="p-4 text-center text-xs text-[#9BAAB6]">No notifications yet.</p>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n._id}
                    className={`rounded-md border p-3 text-xs ${
                      n.isRead
                        ? 'border-[#34414C]/60 bg-[#101418]/60'
                        : 'border-[#00D5FF]/40 bg-[#202830]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#F3F6F8]">{n.title}</span>
                      <StatusBadge status={n.severity} />
                    </div>
                    <p className="mt-1 text-[#9BAAB6]">{n.message}</p>
                    <p className="mt-1.5 text-[10px] text-[#9BAAB6]/70">
                      {new Date(n.createdAt).toLocaleTimeString()}
                    </p>
                  </div>
                ))
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Live Toast Alerts */}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed bottom-3 left-3 right-3 sm:bottom-4 sm:left-auto sm:right-4 z-50 flex sm:w-80 flex-col gap-2"
      >
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              role="status"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              className="pointer-events-auto rounded-lg border border-[#34414C] bg-[#202830] p-3 shadow-xl"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={t.severity} />
                    <span className="truncate text-xs font-semibold text-[#F3F6F8]">{t.title}</span>
                  </div>
                  <p className="mt-1 text-xs text-[#9BAAB6]">{t.message}</p>
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(t.id)}
                  className="shrink-0 rounded p-0.5 text-[#9BAAB6] hover:text-[#F3F6F8]"
                  aria-label={`Dismiss ${t.title}`}
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
};
