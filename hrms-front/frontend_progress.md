# Frontend Progress

**Project:** KFC HRMS Frontend (`hrms-front/`)
**Stack:** React 19 + Vite 8 + Tailwind CSS 3
**Backend API:** http://localhost:4000/api/v1
**Design system:** Kingdom First Capital (Royal Purple #4E1E80, Capital Gold #D19D29)

---

## Completed

### 1. Project setup
- Vite + React scaffold with Tailwind CSS 3 configured.
- Tailwind config includes all design tokens (colors, fonts, spacing, radii) from `prototype/kingdom_first_capital_design_system.md`.
- Google Fonts (Afacad Flux, Instrument Sans, Source Code Pro) and Material Symbols loaded.
- Dockerized: `Dockerfile` (multi-stage: node build + nginx serve) and `web` service added to `docker-compose.yml` (port 5173).

### 2. Sign-in screen (`src/pages/SignIn.jsx`)
- Follows `prototype/sign_in_desktop/code.html`.
- Email/password form with show-password toggle and keep-signed-in checkbox.
- Wired to backend auth API: `/auth/csrf`, `/auth/login`, `/auth/mfa/verify`.
- CSRF token handled automatically via `src/api.js`.
- MFA step shown when `mfa_required` is true.
- Fixed host mismatch: API calls use `localhost` (not `127.0.0.1`) so CSRF cookies are shared with the page origin.

### 3. Routing (`src/App.jsx`)
- React Router with routes: `/` (sign-in), `/company-select`, `/portal`, catch-all redirect.

### 4. Company select (`src/pages/CompanySelect.jsx`)
- Loads memberships from `/auth/me`.
- Shows dropdown when user has multiple companies.
- Calls `/auth/company` on submit, then navigates to `/portal`.

### 5. Portal placeholder (`src/pages/Portal.jsx`)
- Welcome message with user name from `/auth/me`.
- Sign-out button calling `/auth/logout`.

### 6. API client (`src/api.js`)
- `getCsrf()` and `api(method, path, body)` helpers.
- Credentials included, CSRF token attached automatically.

## Test credentials
- Email: `test.employee@kfc.mw`
- Password: `TestEmployee2026!`
- Role: Employee (no MFA required)

## Remaining work
- Employee portal home (dashboard with announcements, leave summary).
- My profile page.
- My documents page.
- Time off request form.
- Announcements list/detail.
- HR admin dashboard, employee directory, leave reports, organisation setup.
- Attendance, payroll, and other modules (future phases).
---

## Completed (continued)

### 7. Employee portal home (`src/pages/Portal.jsx`)
- Replaced placeholder with a dashboard.
- Shows welcome message with user name from `/auth/me`.
- Quick links to My Profile, Time Off, My Documents.
- Announcements list from `/announcements` (title + body).
- Sign-out button.

### 8. Placeholder pages
- `src/pages/Placeholder.jsx` reusable component.
- Routes: `/profile`, `/time-off`, `/documents` (marked "Coming soon").

### 9. Routing updates
- Added routes for portal sub-pages.

## Remaining work
- My profile page (view/edit employee details).
- My documents page (upload/download).
- Time off request form (leave application).
- Announcements detail view.
- HR admin dashboard, employee directory, leave reports, organisation setup.
- Attendance, payroll, and other modules (future phases).

---

## Completed (continued)

### 10. Auth context (`src/context/AuthContext.jsx`)
- `AuthProvider` wraps the app in `main.jsx`.
- Provides `user`, `memberships`, `activeCompany`, `loading`, `login`, `selectCompany`, `logout`, `refresh`.

### 11. UI components (`src/components/ui/`)
- `Button` — primary/secondary/ghost/danger variants.
- `Input` — styled text input.
- `Card` — surface card container.
- `Badge` — status badge with color variants.

### 12. Layout (`src/layouts/Shell.jsx`)
- Sidebar navigation with quick links.
- Wraps protected routes via `ProtectedLayout` in `App.jsx`.

### 13. Pages updated to use context
- `SignIn.jsx` uses `useAuth().login`.
- `Portal.jsx` uses `useAuth()` for user info and logout.

## Remaining work
- My profile page (view/edit employee details).
- My documents page (upload/download).
- Time off request form (leave application).
- Announcements detail view.
- HR admin dashboard, employee directory, leave reports, organisation setup.
- Attendance, payroll, and other modules (future phases).EOF
echo done

---

## Frontend build against PRS/SDS v1.1 and backend API (Phases 1-5)

### Employee portal pages (wired to `/api/v1/portal/*`)
- **My Profile** (`pages/Profile.jsx`) — reads `/portal/profile`; shows personal details, current employment, current assignment, contacts, addresses, bank accounts (masked), and employment history.
- **Time Off** (`pages/TimeOff.jsx`) — reads `/portal/leave/balances` and `/portal/leave/applications`; "Apply for Leave" modal posts to `/portal/leave/applications`; cancel calls `/portal/leave/applications/:publicId/cancel`. Leave type list is derived from the employee's balances (employees may not have `leave.read`).
- **My Documents** (`pages/Documents.jsx`) — reads `/portal/documents`; download calls `/documents/:publicId/download` with cookies and saves the file.
- **Announcements** (`pages/Announcements.jsx`) — reads `/portal/announcements`; list + detail view with publish date and publisher.
- **Portal Home** (`pages/Portal.jsx`) — rewritten to use `useAuth()` and `/portal/announcements`; quick links to Profile, Time Off, Documents.

### HR administration pages (HR_ADMIN / permissions)
- **HR Dashboard** (`pages/HRDashboard.jsx`) — reads `/reports/workforce`; total headcount, headcount by branch, department, and employment status.
- **Employee Directory** (`pages/HREmployees.jsx`) — reads `/employees` with search; shows name, number, designation, branch, active badge.
- **Leave Reports** (`pages/HRLeaveReports.jsx`) — reads `/reports/leave`; status summary, by leave type, by department.
- **Organisation Setup** (`pages/HROrganisation.jsx`) — reads `/branches`, `/departments`, `/designations`; tabbed view.

### Routing and shell
- `App.jsx` routes added: `/profile`, `/time-off`, `/documents`, `/announcements`, `/hr/dashboard`, `/hr/employees`, `/hr/leave-reports`, `/hr/organisation`.
- `layouts/Shell.jsx` adds an "HR Administration" nav group.
- `components/ui/` (Button, Input, Card, Badge) and `context/AuthContext.jsx` are used by the new pages.

### Verification
- `npm run build` passes; Docker `web` container rebuilt and serves the new bundle at http://localhost:5173.
- API check script `scripts/frontend-api-check.mjs`:
  - Linked employee user: `/portal/profile` 200, `/portal/leave/balances` 200, `/portal/leave/applications` 200, `/portal/announcements` 200, `/portal/documents` 200.
  - `test.employee@kfc.mw` has no linked employee record yet, so portal routes return 403 "No employee record is linked to your user account" (expected).
  - Admin login requires MFA, so HR endpoints were not called by the script (they are covered by the Newman run, 121/121 checks).

### Notes / limits
- Profile correction request UI, announcements composer, and HR employee create/edit forms are not built yet.
- HR nav is now permission-based: each sidebar item appears only when the signed-in user has the matching backend permission in the active company; the HR section appears only when at least one HR permission is present (excluding `organisation.read`, which every standard role has). Route guards (`RequirePermission`) still enforce access on the backend side.
- MFA enrollment is handled in the sign-in flow (setup key, 6-digit confirmation, recovery codes, "Start over").
- Route guards: `RequireAuth` redirects unauthenticated users to `/`; `RequirePermission` wraps each HR route and renders `AccessDenied` when permission is missing.

---

## Completed (continued): Priorities 1–6 and authentication/access

### Priority 1: HR approvals inbox
- **HR Approvals** (`pages/HRApprovals.jsx`) — pending approvals list from `/approvals`, detail view with related request/employee context, approve and reject actions with optional comments, success/error feedback.

### Priority 2: Leave administration
- **HR Leave Admin** (`pages/HRLeaveAdmin.jsx`) — HR view of leave applications with status filters and pagination; review and approve/reject through the approvals workflow; leave type, policy, holiday and blackout-period management (list/create/edit/deactivate); leave allocation and adjustment workflows with allocation ledger access; improved leave reports filtering.

### Priority 3: Organisation setup editing
- **Organisation Setup** (`pages/HROrganisation.jsx`) — create/edit/deactivate for branches, departments, designations and employment types; validation errors and deactivation confirmation.

### Priority 4: Announcements management
- **HR Announcements** (`pages/HRAnnouncements.jsx`) — create/edit announcements, publish and archive actions, draft/published/archived states.

### Priority 5: Notifications
- **Notifications** (`pages/Notifications.jsx`) — notification menu/page, unread count and details, mark-as-read, mark-all-as-read and dismiss actions.

### Priority 6: Employee lifecycle tools
- **HR Onboarding Templates** (`pages/HROnboardingTemplates.jsx`) — onboarding template and task management screens.
- **HR Employee Lifecycle** (`pages/HREmployeeLifecycle.jsx`) — onboarding setup and task completion on employee records, probation review creation/editing and confirmation, employment change request/review, exit record/clearance/exit interview workflows, lifecycle events display.
- **HR Employee Form** (`pages/HREmployeeForm.jsx`) — create/edit employee records (used by the directory).

### Authentication and access
- `App.jsx` route guards: `RequireAuth` redirects unauthenticated users to `/`; `RequirePermission` wraps each HR route and renders `AccessDenied` (`components/AccessDenied.jsx`) when permission is missing.
- `SignIn.jsx` MFA enrollment flow: setup key, 6-digit confirmation, recovery codes, "Start over".
- `Shell.jsx` HR nav visibility aligned with backend permissions and active company roles (see note above).
- `AuthContext.jsx` exposes `permissions`, `memberships`, `activeCompany`.

### Routing (current)
- Employee: `/portal`, `/profile`, `/time-off`, `/documents`, `/announcements`, `/notifications`.
- HR: `/hr/dashboard`, `/hr/approvals`, `/hr/employees`, `/hr/employees/new`, `/hr/employees/:publicId/edit`, `/hr/leave`, `/hr/leave-reports`, `/hr/organisation`, `/hr/announcements`, `/hr/onboarding-templates`, `/hr/employees/:publicId/lifecycle`.

### Remaining work
- Attendance and payroll screens (blocked on backend APIs).
- Employee profile viewing/editing polish, document upload, leave cancellation UX, announcements detail, responsive layouts and accessibility (see `todo.md` "Existing frontend areas to refine").
