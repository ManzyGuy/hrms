# HRMS Implementation Status and Gaps

**Reference:** [Product Requirements and Technical Design Specification v1.1](KFC_HRMS_PRS_SDS_v1.1.md)  
**Repository review date:** 2026-12-30  
**Scope reviewed:** current frontend and backend source, migrations, project documentation, and `todo.md`.

## How to read this review

- **Present** means the relevant UI/API/schema is present in source. It does not by itself mean the complete requirement has passed acceptance testing.
- **Partial** means a meaningful part exists, but the specification calls for additional behavior or a user-facing workflow.
- **Missing** means no working implementation was found in the reviewed source. A database table by itself does not count as a delivered module.
- **Not assessed** means source review cannot establish the operational or legal outcome; it needs evidence, a deployment decision, or stakeholder confirmation.

The backend progress report records successful historical test runs, including 121 Newman checks and Phase 5 smoke checks. Those results are reported here as documentation, not independently rerun during this review. Current `todo.md` claims were compared with source because some progress notes are older and conflict with the current code.

## Executive summary

The implemented vertical slices cover authentication and access, organisation records, employee administration, document handling, employee self-service, leave, approvals, announcements, notifications, workforce and leave reports, and onboarding/lifecycle workflows. The current frontend contains screens for the later additions in `todo.md`; its first approval-inbox item is stale and should be marked complete there.

Attendance and payroll are **schema foundations only**: migrations define their data structures and payroll immutability triggers, but there are no corresponding backend route/service modules or frontend workflows. Other notable functional gaps include profile-correction submission in the employee portal, user/role administration screens, grade administration, audit-log UI, attendance/payroll reports, and the additional Phase 8 modules.

The project is not yet demonstrably production-ready against Phase 9. Source includes security controls and backup/restore scripts, but this review cannot establish production HTTPS/secret handling, encrypted off-server daily backups, tested recovery objectives, full WCAG 2.1 AA conformance, operational performance targets, or completion of the data-protection governance work required by the specification.

## Status against functional requirements

| Specification area | Status | Present in the project | Gaps against v1.1 |
|---|---|---|---|
| **FR-AUTH-001–009 Authentication and access** | **Partial** | Cookie sessions, CSRF protection, Argon2id, company memberships and role-based permissions, company selection, MFA enrollment/challenge, lock/rate-limit middleware, password-reset API, account activation/deactivation API, company scoping. | Frontend has no password-reset journey and no general user, membership, role, or permission administration screens. Verify password policy against the spec's minimum length and breached/common-password check, and verify the five-failure/15-minute lock behavior: environment defaults and code need to agree with the requirement. |
| **FR-EMP-001–004, 006–008 Employee records** | **Partial** | HR create/edit form and directory; employee profile, contacts, addresses, emergency contacts, bank accounts, employment records and assignments in API/schema; employee portal profile with masked bank data. | The portal profile editor covers only a subset of personal fields. Review complete create/edit coverage for all required employee fields, dependants, and restricted access to bank/payment information. There is no separate employee-facing employment/contact correction workflow. |
| **FR-EMP-009–010 Profile corrections** | **Partial** | Backend correction request and approval APIs; approval inbox can display correction context. | No employee portal UI to submit or resubmit a correction request. The approval inbox does not replace the submitter journey. |
| **FR-ORG-001–007 Organisation management** | **Partial** | Multi-company data model and company-scoped API; branch, department, designation and employment-type management screens; assignment/reporting relationship support. | Grade table exists, but no grade API/UI was found. Company-level settings and an explicit organisation administration surface for all company configuration need confirmation. Historical preservation and reporting-loop validation need acceptance coverage. |
| **FR-LIFE-001–010 Lifecycle** | **Present / partial** | Onboarding templates/tasks and employee onboarding, probation reviews, confirmation, employment-change requests, exit records, clearance/interviews, lifecycle history; frontend template and employee lifecycle pages. | Verify all lifecycle variants, especially contract renewal, re-employment, historical employment episode rules, and approval edge cases in the spec. A status of “present” here describes feature paths, not complete acceptance evidence. |
| **FR-LEAVE-001–010, 013 Leave** | **Present / partial** | Leave types, policies, holidays, blackout periods, allocations, adjustments/ledger, balances, employee applications/cancellation, HR application list, and generic approval actions. Submission holds and transactional balance logic are described in backend implementation notes. | Covering colleagues and manager routing, supporting documents for applications, configurable workflow administration, edge cases, and full UAT need confirmation against the configured business rules. Exact entitlement and approval policy remain organisational decisions. |
| **FR-ATT-001–008 Attendance** | **Missing as a delivered module** | Migration defines shifts/rules/devices/events/daily records/corrections. | No attendance routes, service, frontend screens, or reports. Check-in/out, shift assignment, calculations, corrections, retained event flows, and future integration adapter remain to build. |
| **FR-PAY-001–011 Payroll** | **Missing as a delivered module** | Migration defines salary structures/components/assignments, periods, runs, entries, statutory configuration, payslips, adjustments, and database triggers protecting finalised records. | No payroll API/service, calculation engine, approvals UI, payroll screens, payslip workflow or reports. Malawi statutory formulas/rates and effective-dated rules need confirmation before implementation. Schema presence is not payroll functionality. |
| **FR-DOC-001–006 Documents** | **Present / partial** | Protected document API, category management API, employee portal listing, upload and download UI, storage references and access checks. | Confirm file validation, storage encryption-at-rest decision, retention/deletion policy, HR document-management UI and complete role/category permissions. |
| **FR-COM-001–005 Announcements and notifications** | **Present / partial** | HR announcement create/edit/publish/archive and employee announcement views; audience selection support; notification list, unread count, read-all, read and dismiss UI/API. | Verify publication/expiry behavior and audience isolation in end-to-end tests; confirm notification delivery and failure handling for all lifecycle/approval events. |
| **FR-REP-001–004, 007 Workforce and leave reporting** | **Present / partial** | Workforce dashboard and directory filtering; leave reports and balance reports; backend company/permission-scoped report endpoints. | Confirm filters, pagination, totals and access boundaries with acceptance data. Export and advanced analytics are not evidenced as implemented. |
| **FR-REP-005–006 Attendance and payroll reporting** | **Missing** | No report API/UI found for these modules. | Depends on delivered attendance and payroll modules. |
| **Phase 8 scope: recruitment, performance, training, compensation/benefits, expenses, fleet** | **Missing / not designed** | No module implementation found. | SDS says table designs and migrations are not yet defined. Each area needs requirements, data design, APIs, UI and tests before delivery. |

## Frontend reconciliation with `todo.md`

The current frontend source contains the following items that `todo.md` still lists as incomplete or phrases as unfinished:

| `todo.md` item | Current source finding | Suggested backlog status |
|---|---|---|
| HR approvals inbox and approve/reject actions | `HRApprovals.jsx`, route and permission gate present. | Mark implemented; keep delegation management as a separate follow-up if needed. |
| Leave administration and reports | `HRLeaveAdmin.jsx` and `HRLeaveReports.jsx` present with the described workflows. | Mark implemented; track UAT/polish separately. |
| Organisation editing | `HROrganisation.jsx` includes branch, department, designation and employment-type workflows. | Mark implemented for those entities; add grade management as a gap. |
| Announcement management | `HRAnnouncements.jsx` is present. | Mark implemented; retain audience/expiry verification as acceptance work. |
| Notifications | `Notifications.jsx` is present. | Mark implemented; retain event-delivery verification as acceptance work. |
| Lifecycle tools | `HROnboardingTemplates.jsx` and `HREmployeeLifecycle.jsx` are present. | Mark implemented; validate the full lifecycle requirement matrix. |
| Profile, documents, leave and portal screens | `Profile.jsx`, `Documents.jsx`, `TimeOff.jsx`, `Announcements.jsx` and `Portal.jsx` are present. | Mark core screens implemented; separately track profile-correction submission and outstanding UX/accessibility polish. |
| Attendance/payroll screens blocked on APIs | Migrations exist, but route/service modules and UI do not. | Keep blocked, and track backend implementation as the prerequisite. |

The statement in `todo.md` that “the current frontend organisation page primarily reads” lists is stale: the current page has management actions. Its “Priority 1” approval backlog is also stale. This document records that reconciliation; `todo.md` itself has not been changed.

## Technical design and non-functional status

| Specification | Status | Evidence and remaining work |
|---|---|---|
| **Architecture and modularity (NFR-MNT-001–003)** | **Present** | React/Vite frontend, Express modules, Knex models/services/routes and migrations are in place. Continue to keep business rules in service/domain code and schema changes in migrations. |
| **Database design and company scope** | **Present / verify** | Migrations 001–010 cover foundation through payroll. Verify all tenant-scoped reads/writes and cross-company denial through repeatable automated tests. |
| **Authentication/session security (NFR-SEC-001–005)** | **Partial** | Argon2id, CSRF, cookie sessions, MFA, rate-limit middleware, permissions and company context are present. Reconcile exact password/lock requirements and prove every protected API's authentication, authorization and tenant scoping. |
| **Document and sensitive-data protection (NFR-SEC-006, 008–009)** | **Partial** | Local protected storage and field-level encryption utilities/configuration exist; production startup requires key settings. Confirm production secret storage, document-at-rest encryption decision, access matrix, key rotation/recovery and backup treatment. |
| **HTTPS and deployment configuration (NFR-SEC-007)** | **Not assessed** | Development Docker Compose serves HTTP. Production HTTPS enforcement and deployment topology are not established by this repository review. |
| **Performance (NFR-PERF-001–005)** | **Not assessed** | API pagination helpers and indexes exist in places, but no performance results were found here. Measure server API latency, page usability on target connection, list limits/index usage, and background-job behavior for long reports. |
| **Availability and recovery (NFR-AVL-001–005)** | **Partial** | Backup/restore scripts and a documented prior restore check exist. Need evidence for daily encrypted backups, an off-server copy, monitoring/availability target, RPO/RTO exercise, and quarterly restore process. |
| **Usability and accessibility (NFR-USE-001–002)** | **Partial / not assessed** | Responsive Tailwind layout and focus styles exist, and prototypes include mobile/desktop screens. No comprehensive 360px, keyboard, screen-reader or WCAG 2.1 AA audit evidence was found. |
| **Auditability (NFR-AUD-001–002)** | **Partial** | Audit API and audit utilities/schema are present; progress docs report audit events. No audit-log UI was found. Verify coverage of all required changes and decisions, append-only database privileges, and integrity of actor/company context. |
| **Data protection governance (NFR-DP-001–007)** | **Not assessed / outstanding** | The SDS itself calls for legal confirmation. Privacy notice, lawful basis/purpose register, access/correction/deletion process, breach process, processing register, registration/DPO/impact assessment decision, and cross-border storage assessment require organisational/legal evidence. |
| **Testing strategy (Section 19)** | **Partial** | Backend smoke/security scripts and Newman collection/report exist; progress docs report prior successful runs. No frontend automated test suite was found in the reviewed tree. Re-run relevant checks against current source and add acceptance coverage for current frontend/API workflows and uncovered requirements. |

## Remaining work, in dependency order

### 1. Close current Phase 1–5 workflow gaps

- Add employee profile-correction submission and resubmission journeys, with status/history visible to the employee.
- Add frontend password reset and account recovery flows for the existing API.
- Add user, membership, role and permission administration screens if these are required for the operating HR/admin users.
- Add grade administration or formally record that grade maintenance is outside the current release.
- Decide whether HR needs a document administration interface and an audit-log viewer; expose them with the required permissions if in scope.
- Validate employee, leave, approval and lifecycle journeys against the full SDS acceptance cases, including self-approval, missing manager, delegation, company isolation and historical records.
- Update `todo.md` to reflect the current source and separate implementation tasks from testing, accessibility and operational readiness tasks.

### 2. Build Phase 6 attendance

Implement backend services/routes and frontend workflows for shift definitions/assignments, attendance events, daily summaries, corrections with retained original events, and attendance reports. Then cover authorized check-in methods and future device/biometric integration boundaries.

### 3. Build Phase 7 payroll

Confirm Malawi PAYE/pension rules, pay periods, components and approval roles with Finance and legal/tax advisers. Implement effective-dated calculations, salary assignment, payroll review/approval/finalisation, payslips, adjustments and reports. Test database enforcement against changes to finalised payroll.

### 4. Design Phase 8 modules

Recruitment, performance, training, compensation/benefits, expenses and fleet require approved scope and data models before implementation. Advanced analytics also belongs here.

### 5. Complete Phase 9 operational readiness before real employee data

Document and verify production HTTPS, secrets and encryption-key operations, access controls, backup encryption and off-server retention, restore rehearsal against RPO/RTO, monitoring, migration/data-import procedures, administrator training, privacy notices/processes and legal data-protection decisions. Complete performance and accessibility audits and release UAT.

## Organisational decisions still needed

The SDS lists decisions that should remain configurable until approved. The key open items include leave entitlement/accrual/carry-forward rules, approval hierarchy and fallback approvers, probation and contract policies, attendance rules and shifts, payroll frequency/cut-offs and statutory calculations, salary/benefit components, document retention, employee-number format, reporting permissions, performance/availability targets, escalation periods, and data-protection registration/DPO/impact-assessment obligations.

## Reviewed project areas

- Requirements and design: `KFC_HRMS_PRS_SDS_v1.1.md`, root `README.md`, `todo.md`, frontend/backend progress documents.
- Frontend: `hrms-front/src/App.jsx`, pages, API client, auth context and shell.
- Backend: `hrms-back/src/app.js`, module routes/services, environment configuration and middleware.
- Schema and operations: migrations 001–010, seeders, Docker Compose, scripts and test/verification documentation.
