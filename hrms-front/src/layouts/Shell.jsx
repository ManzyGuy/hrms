import { useState, useEffect, useCallback } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api } from '../api';

const NAV = [
  { label: 'Portal', icon: 'dashboard', path: '/portal' },
  { label: 'My Profile', icon: 'person', path: '/profile' },
  { label: 'Time Off', icon: 'event_available', path: '/time-off' },
  { label: 'My Documents', icon: 'description', path: '/documents' },
  { label: 'Announcements', icon: 'campaign', path: '/announcements' },
  { label: 'Notifications', icon: 'notifications', path: '/notifications', showUnread: true },
];

// Permissions that give access to the HR Administration section. These are the
// HR-management permissions from the active company roles. organisation.read is
// not listed because every standard role (including EMPLOYEE) has it; an HR
// item that only needs organisation.read is still shown once the user has one
// of these HR permissions in the active company.
const HR_ACCESS_PERMISSIONS = [
  'employees.read',
  'reports.workforce',
  'reports.leave',
  'approvals.read',
  'leave.manage',
  'announcements.manage',
  'lifecycle.manage',
  'organisation.manage',
];

// Each item lists the backend permission that guards its screen.
const HR_NAV = [
  { label: 'HR Dashboard', icon: 'analytics', path: '/hr/dashboard', permission: 'reports.workforce' },
  { label: 'Approvals', icon: 'approvals', path: '/hr/approvals', permission: 'approvals.read' },
  { label: 'Employee Directory', icon: 'groups', path: '/hr/employees', permission: 'employees.read' },
  { label: 'Leave Administration', icon: 'event_note', path: '/hr/leave', permission: 'leave.manage' },
  { label: 'Leave Reports', icon: 'assessment', path: '/hr/leave-reports', permission: 'reports.leave' },
  { label: 'Organisation Setup', icon: 'apartment', path: '/hr/organisation', permission: 'organisation.read' },
  { label: 'Announcement Management', icon: 'campaign', path: '/hr/announcements', permission: 'announcements.manage' },
  { label: 'Onboarding Templates', icon: 'checklist', path: '/hr/onboarding-templates', permission: 'lifecycle.manage' },
];

function NavItem({ item, active, onClick, unread = 0 }) {
  return (
    <button
      key={item.path}
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded-DEFAULT text-left transition-colors duration-state-change w-full ${
        active
          ? 'bg-primary-tint text-royal-purple font-label text-label-md'
          : 'text-on-surface hover:bg-surface-container-high font-label text-label-md'
      }`}
    >
      <span className="material-symbols-outlined text-[20px]" aria-hidden="true">{item.icon}</span>
      <span className="flex-1">{item.label}</span>
      {item.showUnread && unread > 0 && (
        <span
          className="min-w-[22px] h-[22px] px-1.5 inline-flex items-center justify-center rounded-full bg-capital-gold text-on-capital-gold font-label text-label-sm"
          aria-label={`${unread} unread`}
        >
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </button>
  );
}

export default function Shell() {
  const { user, permissions, activeCompany, memberships, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [unread, setUnread] = useState(0);

  // Permissions and roles come from the membership in the active company.
  // Show no HR navigation until a company is selected and the membership exists.
  const activeCompanyId =
    typeof activeCompany === 'string' ? activeCompany : activeCompany?.public_id;
  const activeMembership = activeCompanyId
    ? memberships.find((m) => m.company_public_id === activeCompanyId)
    : null;
  const can = (code) => !!activeMembership && (permissions || []).includes(code);
  const hasHrAccess = activeMembership ? HR_ACCESS_PERMISSIONS.some(can) : false;
  const hrNav = hasHrAccess
    ? HR_NAV.filter((item) => can(item.permission))
    : [];
  const showHr = hrNav.length > 0;

  const isActive = (path) => location.pathname === path || location.pathname.startsWith(path + '/');

  const loadUnread = useCallback(async () => {
    try {
      const r = await api('GET', '/notifications/unread-count');
      if (r.status === 200) setUnread(r.body?.data?.unread || 0);
    } catch {
      // Ignore network errors for the badge.
    }
  }, []);

  useEffect(() => {
    if (!user) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const r = await api('GET', '/notifications/unread-count');
        if (!cancelled && r.status === 200) setUnread(r.body?.data?.unread || 0);
      } catch {
        // Ignore network errors for the badge.
      }
    })();
    const onChange = () => loadUnread();
    window.addEventListener('notifications:changed', onChange);
    return () => {
      cancelled = true;
      window.removeEventListener('notifications:changed', onChange);
    };
  }, [user, location.pathname, loadUnread]);

  // Close drawer on Escape
  useEffect(() => {
    if (!drawerOpen) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  // Lock body scroll when drawer open
  useEffect(() => {
    document.body.style.overflow = drawerOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [drawerOpen]);

  async function handleLogout() {
    await logout();
    setUnread(0);
    navigate('/');
  }

  function go(path) {
    navigate(path);
    setDrawerOpen(false);
  }

  const sidebarContent = (
    <>
      <div className="p-gutter-lg border-b border-outline-variant flex items-center gap-gutter-sm">
        <div className="w-9 h-9 rounded-DEFAULT bg-royal-purple flex items-center justify-center text-on-royal-purple font-display text-title-md">
          K
        </div>
        <div>
          <h1 className="font-display text-title-lg text-on-surface leading-tight">KFC HRMS</h1>
          <p className="font-body text-body-sm text-on-surface-variant">Kingdom First Capital</p>
        </div>
      </div>
      <nav className="flex-1 p-gutter-md flex flex-col gap-gutter-xs overflow-auto" aria-label="Main navigation">
        {NAV.map((item) => (
          <NavItem
            key={item.path}
            item={item}
            active={isActive(item.path)}
            unread={unread}
            onClick={() => go(item.path)}
          />
        ))}
        {showHr && (
          <div className="mt-gutter-md pt-gutter-md border-t border-outline-variant">
            <p className="font-label text-label-sm text-on-surface-variant px-gutter-md mb-gutter-xs uppercase tracking-wide">HR Administration</p>
            {hrNav.map((item) => (
              <NavItem key={item.path} item={item} active={isActive(item.path)} onClick={() => go(item.path)} />
            ))}
          </div>
        )}
      </nav>
      <div className="p-gutter-md border-t border-outline-variant">
        <div className="flex items-center gap-gutter-sm mb-gutter-sm">
          <div className="w-9 h-9 rounded-full bg-primary-tint flex items-center justify-center text-royal-purple font-label text-label-md">
            {(user?.first_name?.[0] || user?.email?.[0] || '?').toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-body text-body-sm text-on-surface truncate">{user?.first_name ? `${user.first_name} ${user.last_name || ''}`.trim() : user?.email}</p>
            <p className="font-body text-body-sm text-on-surface-variant truncate">{user?.email}</p>
          </div>
        </div>
        <button
          onClick={handleLogout}
          className="w-full flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded-DEFAULT text-on-surface-variant hover:bg-surface-container-high hover:text-error transition-colors duration-state-change font-label text-label-md"
        >
          <span className="material-symbols-outlined text-[20px]" aria-hidden="true">logout</span>
          <span>Sign out</span>
        </button>
      </div>
    </>
  );

  return (
    <div className="min-h-screen bg-surface-container-low flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-surface-container-lowest border-r border-outline-variant fixed inset-y-0 left-0 z-40">
        {sidebarContent}
      </aside>

      {/* Mobile top bar */}
      <header className="lg:hidden fixed top-0 inset-x-0 z-40 bg-surface-container-lowest border-b border-outline-variant h-14 flex items-center px-gutter-md gap-gutter-sm">
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          aria-label="Open navigation menu"
          className="w-10 h-10 flex items-center justify-center rounded-DEFAULT text-on-surface hover:bg-surface-container"
        >
          <span className="material-symbols-outlined text-[24px]" aria-hidden="true">menu</span>
        </button>
        <div className="flex items-center gap-gutter-sm flex-1">
          <div className="w-8 h-8 rounded-DEFAULT bg-royal-purple flex items-center justify-center text-on-royal-purple font-display text-title-sm">
            K
          </div>
          <span className="font-display text-title-md text-on-surface">KFC HRMS</span>
        </div>
        {unread > 0 && (
          <span
            className="min-w-[22px] h-[22px] px-1.5 inline-flex items-center justify-center rounded-full bg-capital-gold text-on-capital-gold font-label text-label-sm"
            aria-label={`${unread} unread notifications`}
          >
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </header>

      {/* Mobile drawer backdrop */}
      {drawerOpen && (
        <div
          className="lg:hidden fixed inset-0 bg-inverse-surface/40 z-50 transition-opacity duration-surface-exit"
          onClick={() => setDrawerOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Mobile drawer */}
      <aside
        className={`lg:hidden fixed inset-y-0 left-0 z-50 w-72 max-w-[80vw] bg-surface-container-lowest shadow-elevated transform transition-transform duration-surface-enter ${
          drawerOpen ? 'translate-x-0' : '-translate-x-full'
        } flex flex-col`}
        aria-label="Mobile navigation"
      >
        {sidebarContent}
      </aside>

      {/* Main content */}
      <main className="flex-1 lg:ml-64 pt-14 lg:pt-0 min-h-screen">
        <div className="max-w-[1120px] mx-auto px-gutter-md sm:px-gutter-lg lg:px-gutter-xl py-gutter-lg">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
