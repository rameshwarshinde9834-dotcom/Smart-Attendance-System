import React, { useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  ClipboardCheck,
  GraduationCap,
  History,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { ASSET_CREST_LOGO, resolveAssetUrl } from '../assets/branding';
import { useAttendance } from '../store/AttendanceContext';
import type { AppRoute } from '../types/attendance';
import { SessionDetailModal } from './SessionDetailModal';
import { SettingsModal } from './SettingsModal';
import { SupportModal } from './SupportModal';

interface NavItem {
  route: AppRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ADMIN_NAV: NavItem[] = [
  { route: 'overview', label: 'Overview', icon: LayoutDashboard },
  { route: 'faculty', label: 'Faculty', icon: Users },
  { route: 'subjects', label: 'Subjects', icon: BookOpen },
  { route: 'academic-setup', label: 'Academic Setup', icon: GraduationCap },
  { route: 'students', label: 'Students', icon: Users },
  { route: 'reports', label: 'Reports', icon: BarChart3 },
  { route: 'audit', label: 'Audit Logs', icon: History },
];

const FACULTY_NAV: NavItem[] = [
  { route: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { route: 'take-attendance', label: 'Take Attendance', icon: ClipboardCheck },
  { route: 'attendance-marks', label: 'Attendance & Marks', icon: Award },
  { route: 'history', label: 'Session History', icon: History },
];

interface AppShellProps {
  children: React.ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const { currentUser, institution, activeRoute, navigateTo, signOut } = useAttendance();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  if (!currentUser) return null;

  const navItems = currentUser.role === 'admin' ? ADMIN_NAV : FACULTY_NAV;
  const portalTitle = currentUser.role === 'admin' ? 'Admin Portal' : 'Faculty Portal';
  const currentNavLabel =
    navItems.find((n) => n.route === activeRoute)?.label ?? portalTitle;

  const handleNavClick = (route: AppRoute) => {
    navigateTo(route);
    setMobileNavOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-background text-on-background">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-64 h-screen fixed left-0 top-0 z-30 bg-surface-container-low border-r border-outline-variant p-4 justify-between">
        <div className="space-y-6">
          <div className="flex items-center gap-3 px-2 py-2">
            <div className="w-10 h-10 rounded-lg bg-surface-container-lowest border border-outline-variant overflow-hidden shrink-0">
              <img
                src={ASSET_CREST_LOGO}
                alt="Institution Crest"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="min-w-0">
              <div className="font-display text-sm font-bold text-primary truncate">
                {portalTitle}
              </div>
              <div className="text-xs text-on-surface-variant truncate">{institution.campus}</div>
            </div>
          </div>

          <nav aria-label="Workspace Navigation" className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeRoute === item.route;
              return (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => handleNavClick(item.route)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-primary-container text-on-primary'
                      : 'text-on-surface-variant hover:bg-surface-variant hover:text-on-surface'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="pt-4 border-t border-outline-variant space-y-2">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-outline-variant bg-surface-container-lowest text-sm font-medium text-on-surface hover:border-primary hover:text-primary transition-colors whitespace-nowrap"
          >
            <Settings className="w-4 h-4" />
            <span>{currentUser.role === 'admin' ? 'System Settings' : 'Preferences'}</span>
          </button>

          <div className="space-y-1 pt-1">
            <button
              type="button"
              onClick={() => setSupportOpen(true)}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-on-surface-variant hover:bg-surface-variant hover:text-on-surface transition-colors whitespace-nowrap"
            >
              <LifeBuoy className="w-4 h-4 shrink-0" />
              <span>Help &amp; Support</span>
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-error hover:bg-error-container hover:text-on-error-container transition-colors whitespace-nowrap"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Slide-Out Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-on-surface/40"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-surface-container-low h-full p-4 flex flex-col justify-between border-r border-outline-variant">
            <div className="space-y-5">
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2.5">
                  <img
                    src={ASSET_CREST_LOGO}
                    alt="Institution Crest"
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 rounded-lg object-cover border border-outline-variant"
                  />
                  <div>
                    <div className="font-display text-sm font-bold text-primary">{portalTitle}</div>
                    <div className="text-xs text-on-surface-variant">{institution.campus}</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  aria-label="Close navigation menu"
                  className="p-1.5 text-on-surface-variant hover:text-on-surface"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <nav className="space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeRoute === item.route;
                  return (
                    <button
                      key={item.route}
                      type="button"
                      onClick={() => handleNavClick(item.route)}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                        isActive
                          ? 'bg-primary-container text-on-primary'
                          : 'text-on-surface-variant hover:bg-surface-variant hover:text-on-surface'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="pt-4 border-t border-outline-variant space-y-1">
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  setSettingsOpen(true);
                }}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-on-surface-variant hover:bg-surface-variant"
              >
                <Settings className="w-4 h-4" />
                <span>Settings</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  setSupportOpen(true);
                }}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-on-surface-variant hover:bg-surface-variant"
              >
                <LifeBuoy className="w-4 h-4" />
                <span>Help &amp; Support</span>
              </button>
              <button
                type="button"
                onClick={() => void signOut()}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-error hover:bg-error-container"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        {/* Top Bar Contract: Brand/Breadcrumb — Contextual Nav — User Action */}
        <header className="sticky top-0 z-20 bg-surface-container-lowest border-b border-outline-variant">
          <div className="flex items-center justify-between gap-4 sm:gap-8 px-4 sm:px-8 py-3 max-w-7xl mx-auto">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open menu"
                className="lg:hidden p-2 rounded-lg text-on-surface-variant hover:bg-surface-container-low"
              >
                <Menu className="w-5 h-5" />
              </button>
              <span className="font-display text-base sm:text-lg font-bold text-primary whitespace-nowrap shrink-0">
                {institution.name}
              </span>
              <span className="hidden sm:inline text-outline-variant">/</span>
              <span className="hidden sm:inline text-sm text-on-surface-variant truncate">
                {currentNavLabel}
              </span>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setSupportOpen(true)}
                aria-label="Help and Support"
                className="p-2 rounded-lg text-on-surface-variant hover:text-primary hover:bg-surface-container-low transition-colors"
              >
                <LifeBuoy className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-2.5 pl-2 border-l border-outline-variant">
                <img
                  src={resolveAssetUrl(currentUser.avatarUrl, currentUser.role)}
                  alt={currentUser.name}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover border border-outline-variant shrink-0"
                />
                <div className="hidden md:block text-left leading-tight">
                  <div className="text-xs font-semibold text-on-surface whitespace-nowrap">
                    {currentUser.name}
                  </div>
                  <div className="text-[11px] text-on-surface-variant whitespace-nowrap">
                    {currentUser.title}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-8 py-6 sm:py-8">
          {children}
        </main>

        <footer className="bg-surface-container-low border-t border-outline-variant mt-auto">
          <div className="flex flex-col sm:flex-row justify-between items-center w-full px-4 sm:px-8 py-4 max-w-7xl mx-auto gap-3 text-xs text-on-surface-variant">
            <span>
              © 2026 {institution.name} · {institution.timezone}
            </span>
            <div className="flex flex-wrap items-center gap-5">
              <button
                type="button"
                onClick={() => setSupportOpen(true)}
                className="hover:text-primary transition-colors"
              >
                Help &amp; Support
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="hover:text-primary transition-colors"
              >
                Policy &amp; Settings
              </button>
              <button
                type="button"
                onClick={signOut}
                className="hover:text-primary transition-colors"
              >
                Sign Out
              </button>
            </div>
          </div>
        </footer>
      </div>

      <SessionDetailModal />
      <SupportModal open={supportOpen} onClose={() => setSupportOpen(false)} />
      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
