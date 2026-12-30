# Frontend TODO

Backlog based on the current React frontend and the backend routes available as of 2026-12-30.

## Priority 1: HR approvals inbox

- [ ] Add an approvals page and navigation entry for users with approval permissions.
- [ ] List pending approvals from the approvals API.
- [ ] Show approval details and the related request or employee context.
- [ ] Add approve and reject actions with optional comments and clear success/error feedback.
- [ ] Consider approval delegation management after the inbox is available.

Backend support: pending approval list, approval details, actions, and delegations are implemented.

## Priority 2: Leave administration

- [x] Add an HR view of leave applications with status filters and pagination.
- [x] Let HR review requests and take approval actions through the approvals workflow.
- [x] Add leave type management: list, create, edit, deactivate.
- [x] Add leave policy management: list, create, edit, deactivate.
- [x] Add holiday and blackout-period management.
- [x] Add leave allocation and adjustment workflows, including access to an allocation ledger.
- [x] Make existing leave reports easier to filter and inspect.

Backend support: leave types, policies, holidays, blackout periods, allocations, balances and applications have API routes. Approval actions are exposed through the approvals module.

## Priority 3: Organisation setup editing

- [x] Add create, edit and deactivate actions for branches.
- [x] Add create, edit and deactivate actions for departments.
- [x] Add create, edit and deactivate actions for designations.
- [x] Add employment type management.
- [x] Show validation errors and confirm deactivation where appropriate.

Backend support: CRUD routes exist for branches, departments, designations and employment types. The current frontend organisation page primarily reads branch, department and designation lists.

## Priority 4: Announcements management

- [x] Add an HR announcements management page.
- [x] Create and edit announcements.
- [x] Add publish and archive actions.
- [x] Show draft, published and archived states.

Backend support: announcement list/detail, create, update, publish and archive routes exist. The current UI is for employee viewing of published announcements.

## Priority 5: Notifications

- [x] Add a notification menu or page.
- [x] Display unread count and notification details.
- [x] Add mark-as-read, mark-all-as-read and dismiss actions.

Backend support: notification list, unread count, read-all, mark-read and dismiss routes exist.

## Priority 6: Employee lifecycle tools

- [x] Build onboarding template and task management screens.
- [x] Add onboarding setup and task completion views on employee records.
- [x] Add probation review creation and editing, plus employee confirmation.
- [x] Add employment change request and review screens.
- [x] Add exit record, clearance and exit interview workflows.
- [x] Display employee lifecycle events in the employee record.

Backend support: routes exist for onboarding templates and tasks, employee onboarding, lifecycle events, probation reviews, confirmations, employment changes, exit records, clearance updates and exit interviews.

## Authentication and access improvements

- [x] Add route guards so unauthenticated users are redirected to sign-in.
- [x] Handle MFA enrollment in the sign-in flow, including setup, code confirmation and recovery-code display.
- [x] Show access-denied states when a signed-in user lacks permission for an HR screen.
- [x] Keep HR navigation visibility aligned with backend permissions and available company roles.

Backend support: session authentication, permission checks, MFA setup/enable/verify and company membership APIs exist.

## Attendance and payroll: blocked on backend APIs

- [ ] Once backend routes and services are implemented, add attendance screens and workflows.
- [ ] Once backend routes and services are implemented, add payroll screens and workflows.

Backend dependency: attendance and payroll database migrations exist, but there are currently no corresponding backend route/service modules to integrate with.

## Existing frontend areas to refine

These features already have frontend screens and backend endpoints; improve them as needed while implementing the workflows above.

- [ ] Employee profile viewing and editing.
- [ ] Employee document listing, upload and download.
- [ ] Employee leave balances, applications and cancellation.
- [ ] Employee announcements list and portal summary.
- [ ] HR workforce dashboard and employee directory/forms.
- [ ] Leave reports and organisation lists.
- [ ] Add consistent loading, empty, validation, success and API error states across screens.
- [ ] Check responsive layouts and keyboard accessibility on new and existing forms.

## Suggested implementation order

1. HR approvals inbox.
2. Leave administration.
3. Organisation editing.
4. Announcement management and notifications.
5. Employee lifecycle tools.
6. Authentication and access improvements.
7. Attendance and payroll after backend API support is available.
