import { Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const NAV = [
  { label: 'Portal', icon: 'dashboard', path: '/portal' },
  { label: 'My Profile', icon: 'person', path: '/profile' },
  { label: 'Time Off', icon: 'event_available', path: '/time-off' },
  { label: 'My Documents', icon: 'description', path: '/documents' },
  { label: 'Announcements', icon: 'campaign', path: '/announcements' },
];

const HR_NAV = [
  { label: 'HR Dashboard', icon: 'analytics', path: '/hr/dashboard' },
  { label: 'Employee Directory', icon: 'groups', path: '/hr/employees' },
  { label: 'Leave Reports', icon: 'assessment', path: '/hr/leave-reports' },
  { label: 'Organisation Setup', icon: 'apartment', path: '/hr/organisation' },
];

const HR_ROLE_CODES = ['HR_ADMIN', 'SYSTEM_ADMIN', 'PAYROLL_ADMIN'];

export default function Shell() {
  const { user, memberships, logout } = useAuth();
  const navigate = useNavigate();

  const showHr = (memberships || []).some((m) =>
    (m.roles || []).some((r) => HR_ROLE_CODES.includes(r)),
  );

  return (
    <div className="min-h-screen bg-surface-container-low flex">
      <aside className="w-64 bg-surface-container-lowest border-r border-outline-variant flex flex-col">
        <div className="p-gutter-lg border-b border-outline-variant">
          <h1 className="font-display text-title-lg text-on-surface">KFC HRMS</h1>
        </div>
        <nav className="flex-1 p-gutter-md flex flex-col gap-gutter-xs overflow-auto">
          {NAV.map((item) => (
            <button
              key={item.path}
              onClick={() => navigate(item.path)}
              className="flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded-DEFAULT text-on-surface hover:bg-primary-tint text-left"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">{item.icon}</span>
              <span className="font-label text-label-md">{item.label}</span>
            </button>
          ))}
          {showHr && (
            <div className="mt-gutter-md pt-gutter-md border-t border-outline-variant">
              <p className="font-label text-label-sm text-on-surface-variant px-gutter-md mb-gutter-xs">HR Administration</p>
              {HR_NAV.map((item) => (
                <button
                  key={item.path}
                  onClick={() => navigate(item.path)}
                  className="flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded-DEFAULT text-on-surface hover:bg-primary-tint text-left"
                >
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">{item.icon}</span>
                  <span className="font-label text-label-md">{item.label}</span>
                </button>
              ))}
            </div>
          )}
        </nav>
        <div className="p-gutter-md border-t border-outline-variant">
          <p className="font-body text-body-sm text-on-surface-variant truncate">{user?.email}</p>
          <button onClick={logout} className="mt-gutter-sm text-label-md text-royal-purple hover:underline">
            Sign out
          </button>
        </div>
      </aside>
      <main className="flex-1 p-gutter-xl overflow-auto">
        <Outlet />
      </main>
    </div>
  );
}
