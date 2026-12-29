# KFC HRMS Backend — Progress Summary

**Specification reference:** `KFC_HRMS_PRS_SDS_v1.1.md`  
**Stack:** Node.js (ESM), Express.js 5, Knex.js (`mysql2` driver), MariaDB 10.11 LTS+, Argon2id, Zod

---

## Current Status (as of 2026-12-29)

- Phases 1–4 are implemented and verified against MariaDB 10.11 in Docker. Phase 4 smoke checks (24) and security checks (12) passed, and backup/restore was checked live.
- The Postman collection was run with Newman against the live Docker API: **PASS — 121 requests, 121 checks, 0 failed**. Report: `docs/POSTMAN_NEWMAN_REPORT.md`.
- No git repository exists; nothing is committed. The dev database holds test artefacts from earlier phases and from the Newman runs.
- **Phase 5 — Onboarding and Lifecycle** implemented and verified:
  - New module `src/modules/lifecycle/` with routes, service, and approval handlers.
  - Tables: `employee_lifecycle_events`, `onboarding_templates`, `onboarding_tasks`, `employee_onboarding`, `employee_onboarding_tasks`, `probation_reviews`, `employment_changes`, `employee_exit_records`, `exit_interviews`.
  - Approval workflows seeded: `EMPLOYMENT_CHANGE` (HR_ADMIN), `EMPLOYEE_EXIT` (HR_ADMIN), `PROBATION_REVIEW` (HR_ADMIN).
  - Onboarding templates/tasks CRUD; employee onboarding start and task completion; probation review create/update (passed sets confirmation date); confirmation endpoint; employment change create/get/approve with on-approval apply (new primary assignment + employment record updates); exit record create/update with clearance; exit interview create/list; lifecycle events list.
  - Smoke test `scripts/phase5-smoke-test.mjs`: **23 checks passed** against the live Docker API (template CRUD, onboarding start/task complete, lifecycle events, probation review pass, confirmation, employment change approve, exit record + interview + clearance, plus approver session).
- **Next:** Phase 6 or further hardening as requested.

---

## Completed Work

### Phase 1, Step 1 — Project & Application Foundation

1. **Dependencies & ESM Alignment (`package.json`)**
   - Configured `"type": "module"` and `"main": "src/server.js"`.
   - Added npm scripts: `start`, `dev`, `migrate:latest`, `migrate:rollback`, `migrate:status`, `seed:run`, and `test`.
   - Replaced `mariadb` with `mysql2` (per SDS Section 7.2) and installed `knex`, `mysql2`, `argon2`, `cookie-parser`, and `zod`.

2. **Environment & Database Configuration**
   - Created `.env.example` and `.gitignore`.
   - Created `src/config/env.js` with Zod-validated environment configuration (app port, `Africa/Blantyre` default timezone, CORS origin, MariaDB connection & pool settings, session timeout settings, and local storage root).
   - Created `knexfile.js` and `src/database/knex.js` configured with:
     - `client: 'mysql2'` and `charset: 'utf8mb4'`
     - `dateStrings: ['DATE']` and `timezone: 'Z'`
     - `SET time_zone = '+00:00'` in `pool.afterCreate` (SDS Section 9.3)
     - `checkDatabaseConnection()` and `closeDatabase()` helpers.

3. **Modular `src/` Directory Structure (SDS Section 7.4)**
   - Established `src/config/`, `src/database/{migrations,seeders}`, `src/middleware/`, `src/services/`, `src/utils/`, `src/validators/`, and `src/modules/` (`announcements`, `approvals`, `attendance`, `audit`, `auth`, `documents`, `employees`, `leave`, `lifecycle`, `notifications`, `onboarding`, `organisation`, `payroll`, `reports`, `users`).
   - Moved migrations `001`–`010` into `src/database/migrations/`.
   - Split and organised the 17 model classes into `src/modules/<module>/models/`.

4. **Express Application Shell, Logging & Error Handling**
   - `src/utils/errors.js`: Standard operational error classes (`AppError`, `ValidationError`, `BadRequestError`, `UnauthorizedError`, `ForbiddenError`, `NotFoundError`, `ConflictError`, `TooManyRequestsError`).
   - `src/utils/response.js`: Standardised `sendSuccess` JSON envelope (`{ success: true, message, data, meta? }`) per SDS Section 14.3.
   - `src/utils/logger.js`: Structured JSON logger with automatic redaction of sensitive keys (`password`, `password_hash`, `token`, `secret`, `authorization`, `cookie`, `national_id*`, `account_number*`).
   - `src/middleware/notFoundHandler.js` and `src/middleware/errorHandler.js`: Consistent JSON error responses (`{ success: false, message, errors? }`) handling `AppError`, `ZodError`, and malformed JSON without leaking internal details.
   - `src/app.js` and `src/server.js`: Express 5 app with `helmet`, `cors` (`credentials: true`), `morgan`, `cookie-parser`, CSRF protection, `GET /api/v1/health` (with optional `?db=true` connectivity check), and graceful `SIGINT`/`SIGTERM` shutdown.

---

### Phase 1, Step 2 — Migration Audit, Model Fixes & Initial KFC Seeders

1. **Migration Fixes (`src/database/migrations/001`–`010`)**
   - **Knex `mysql2` column builder fixes:** Replaced `table.char(..., 36)` with `table.uuid(...)` (`CHAR(36)`), `table.char(..., 64)` with `table.specificType(..., 'CHAR(64)')`, and `table.varbinary(..., 255)` with `table.binary(..., 255)` (`VARBINARY(255)`), as `table.char` and `table.varbinary` emitted `undefined` column types under `mysql2`.
   - **Duplicate column fixes:** Removed duplicate column declarations in `005` (`approval_instances.status`, `approval_delegations.end_date`), `006` (`cycle_end_date`, `end_date`), `009` (`effective_to`), and `010` (`effective_to`, `end_date`), moving multi-column date `CHECK` constraints to `ALTER TABLE ... ADD CONSTRAINT ... CHECK (...)`.
   - **Composite foreign key fixes:** Changed composite `['company_id', '<nullable_col>']` foreign keys across `001`, `003`, `004`, `005`, `006`, `008`, `009`, and `010` from `ON DELETE SET NULL` to `ON DELETE RESTRICT` so InnoDB/MariaDB accepts them when `company_id` is `NOT NULL`.
   - **SDS v1.1 schema alignment:**
     - `002_authentication_and_access.js`: Added `UNIQUE (company_id, id)` on `company_memberships`; replaced `user_roles` with `membership_roles`; added `user_mfa_recovery_codes`; added `mfa_verified_at` and `revoked_at` to `user_sessions`.
     - `003_employee_management.js`: Added `UNIQUE (company_id, national_id_blind_index)` on `employees`, `account_number_last4` (`CHAR(4)`) on `employee_bank_accounts`, and `UNIQUE (company_id, user_id)` + composite FK to `company_memberships` on `employee_accounts`.
     - `005_approval_workflows_and_corrections.js`: Added `approval_tasks` and renamed `employee_correction_requests` to `profile_correction_requests`.
     - `006_leave_management.js`: Added `idempotency_key` (`UNIQUE (company_id, idempotency_key)`) on `leave_transactions` and added the `leave_balances` cache table.
     - `010_payroll.js`: Enforced `ON DELETE RESTRICT` / `ON UPDATE RESTRICT` on payroll foreign keys and added `BEFORE INSERT` immutability triggers on `payroll_entries` and `payroll_entry_components`.

2. **Model Fixes (`src/modules/*/models/` — 17 models)**
   - Replaced unsupported `.returning('*')` calls across all models with `mysql2`-compatible `insert` + `SELECT` and `update` + `SELECT`, and added optional transaction (`db = knex`) support.
   - Updated `PermissionModel`, `RoleModel`, and `ApprovalInstanceModel` to use `membership_roles` and `approval_tasks` instead of `user_roles`.
   - Fixed the broken `requesters` join alias in `ApprovalInstanceModel.listPendingForApprover`.
   - Added `public_id` generation on inserts for `role_permissions`, `employee_documents`, and `employee_accounts`, and enforced company scoping on `RoleModel.assignPermission` / `removePermission` and `LeaveApplicationModel.listByEmployee`.

3. **Repeatable Initial KFC Seeders (`src/database/seeders/`)**
   - `01_permissions.js`: Idempotently seeds the global permissions catalogue.
   - `02_kfc_organisation.js`: Idempotently seeds **Kingdom First Capital Limited** (`KFC`, `MWK`, `Africa/Blantyre`), default `company_settings`, **Lilongwe** and **Blantyre** branches, the 5 initial departments (`Management`, `Operations`, `Digital Operations and IT`, `Finance and Administration`, `Human Resources`), and the 7 standard company-scoped roles with `role_permissions` mappings (without inventing employees, leave entitlements, or salary structures, per SDS Section 17.5).

---

## Verification Performed

- Verified `argon2id` hashing and verification on Node.js.
- Verified `knexfile.js` loads with `mysql2`, `dateStrings: ['DATE']`, and `timezone: 'Z'`.
- Verified `GET /api/v1/health` (`200`, `success: true`) and `GET /api/v1/unknown` (`404`, `success: false`) on `src/app.js` using an ephemeral local port.
- Verified all 17 model files import cleanly with no `.returning(` or `user_roles` references.
- Generated and validated all 615 DDL statements across `up()` and `down()` for migrations `001`–`010` using Knex's `mysql2` dialect (confirming no `undefined` column types, no duplicate columns, and no composite `ON DELETE SET NULL` foreign keys).
- Verified both seeder files import cleanly.

> **Note:** This note was true at this step. Live MariaDB execution (`migrate:latest`, `seed:run`, and `GET /api/v1/health?db=true`) passed later in Docker. See "Docker Development Environment & Live Verification" below.

---

## Current File Tree (`src/`)

```text
src/
├── app.js
├── server.js
├── config/
│   └── env.js
├── database/
│   ├── knex.js
│   ├── migrations/
│   │   ├── 001_organisation_foundation.js
│   │   ├── 002_authentication_and_access.js
│   │   ├── 003_employee_management.js
│   │   ├── 004_documents_and_audit.js
│   │   ├── 005_approval_workflows_and_corrections.js
│   │   ├── 006_leave_management.js
│   │   ├── 007_announcements_and_notifications.js
│   │   ├── 008_employee_lifecycle_and_onboarding.js
│   │   ├── 009_attendance.js
│   │   └── 010_payroll.js
│   └── seeders/
│       ├── 01_permissions.js
│       └── 02_kfc_organisation.js
├── middleware/
│   ├── csrfProtection.js
│   ├── errorHandler.js
│   ├── notFoundHandler.js
│   ├── rateLimit.js
│   ├── requirePermission.js
│   └── sessionAuth.js
├── modules/
│   ├── approvals/models/
│   │   ├── ApprovalActionModel.js
│   │   ├── ApprovalInstanceModel.js
│   │   └── ApprovalWorkflowModel.js
│   ├── audit/models/
│   │   └── AuditLogModel.js
│   ├── auth/
│   │   ├── auth.routes.js
│   │   ├── mfa.service.js
│   │   └── models/
│   │       ├── MfaModel.js
│   │       └── SessionModel.js
│   ├── documents/models/
│   │   ├── DocumentCategoryModel.js
│   │   └── DocumentModel.js
│   ├── employees/models/
│   │   └── EmployeeModel.js
│   ├── leave/models/
│   │   ├── LeaveAllocationModel.js
│   │   ├── LeaveApplicationModel.js
│   │   └── LeaveTransactionModel.js
│   ├── organisation/
│   │   ├── organisation.routes.js
│   │   ├── organisation.service.js
│   │   └── models/
│   │       ├── BranchModel.js
│   │       ├── CompanyModel.js
│   │       ├── DepartmentModel.js
│   │       └── DesignationModel.js
│   └── users/
│       ├── roles.routes.js
│       ├── roles.service.js
│       ├── users.routes.js
│       ├── users.service.js
│       └── models/
│           ├── MembershipModel.js
│           ├── PermissionModel.js
│           ├── RoleModel.js
│           └── UserModel.js
└── utils/
    ├── audit.js
    ├── encryption.js
    ├── errors.js
    ├── logger.js
    ├── pagination.js
    ├── response.js
    ├── security.js
    └── totp.js
```

---

## Phase 1, Step 3 — Authentication Foundation (implemented)

- Added cookie-session helpers and `user_sessions` create/find/touch/revoke operations.
- Added `HttpOnly`, `SameSite=Lax` session cookies (and `Secure` cookies in production), inactivity enforcement, and 12-hour absolute session expiry.
- Added double-submit-cookie CSRF protection for unsafe HTTP methods and `GET /api/v1/auth/csrf` token issuance.
- Added `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, and `GET /api/v1/auth/me`.
- Added Argon2id password verification, 5-failure/15-minute account lockout, and authentication audit events.
- Added privileged-role and platform-admin inactivity handling (15 minutes) with the standard 30-minute inactivity default.

### Authentication Review Fixes

- **Lockout reset:** An expired `locked_until` now starts the failure count again from 0, so the account locks only after 5 new consecutive failures. The 5-attempt limit and 15-minute lock are named constants in `auth.routes.js`.
- **No numeric IDs in `/auth/me`:** `memberships` now returns only `membership_public_id`, `company_public_id`, `company_name`, and `company_code` (SDS Section 14.1).
- **CSRF rotation:** Sign-in sets a new CSRF cookie and returns `csrf_token` in the response. Logout clears the CSRF cookie.
- **Equal timing for unknown emails:** `/auth/login` now always runs `argon2.verify`, using a fixed dummy Argon2id hash when the user does not exist or is inactive.
- **Per-IP auth rate limit:** New `src/middleware/rateLimit.js` (in-memory fixed window per IP). All auth routes allow 60 requests per 15 minutes per IP; `/auth/login` allows 10. Settings: `AUTH_RATE_LIMIT_WINDOW_MINUTES`, `AUTH_RATE_LIMIT_MAX`, `LOGIN_RATE_LIMIT_MAX` in `src/config/env.js` and `.env.example`. The store resets on restart and is per process.
- **Privileged inactivity with no active company:** When a session has no active company, `sessionAuth` now reads the user's roles across all memberships, so admins keep the 15-minute inactivity limit.

### Authentication Verification

- `src/app.js`, auth routes, session middleware, and auth session model pass Node syntax/import checks.
- A direct check of the rate limiter passed: 2 requests allowed, the 3rd blocked with `TooManyRequestsError`, and another IP allowed.
- `npm test` passes (currently 0 repository test cases).
- Live login/session/audit execution and the lockout, `/auth/me`, and CSRF changes passed later in the Docker smoke test. See "Docker Development Environment & Live Verification" below.

---

## Phase 2 — Organisation and Access Management (implemented)

### 1. Permission enforcement
- `src/middleware/requirePermission.js`: `requirePermission(code)` checks the user's permissions in the active company through `membership_roles` and `role_permissions`. It never grants access from `is_platform_admin`.
- `src/utils/audit.js`: `writeAudit(req, ...)` writes audit records and never breaks a request.
- `src/utils/pagination.js`: standard pagination (default 25, maximum 100 rows).

### 2. Organisation endpoints (`src/modules/organisation/`)
- `GET/PATCH /api/v1/companies/current`
- `GET/POST /api/v1/branches`, `GET/PATCH/DELETE /api/v1/branches/:publicId`
- `GET/POST /api/v1/departments`, `GET/PATCH/DELETE /api/v1/departments/:publicId`
- `GET/POST /api/v1/designations`, `GET/PATCH/DELETE /api/v1/designations/:publicId`
- DELETE deactivates the record (`is_active = false`). Codes are unique per company. Responses use `public_id` only. Changes are audited.
- `POST /api/v1/auth/company` selects the active company for a session and issues a new session identifier and CSRF token.

### 3. Users and memberships (`src/modules/users/users.*`, `MembershipModel`)
- `GET/POST /api/v1/users`, `GET/PATCH /api/v1/users/:publicId`
- `POST /api/v1/users/:publicId/activate` and `/deactivate`
- `GET/POST /api/v1/users/:publicId/memberships`, `DELETE /api/v1/memberships/:publicId`
- Creating a user creates the account and the company membership in one transaction, with optional role assignments. Passwords use Argon2id and must be 12–256 characters.
- Deactivation or membership removal revokes the user's sessions. Admins cannot deactivate themselves or remove their own membership.
- Only a platform administrator can change `is_platform_admin`.

### 4. Roles and permissions (`src/modules/users/roles.*`)
- `GET /api/v1/roles`, `GET/POST/PATCH /api/v1/roles/:publicId`, `GET /api/v1/permissions`
- `PUT /api/v1/roles/:publicId/permissions`, `POST /api/v1/roles/:publicId/permissions`, `DELETE /api/v1/roles/:publicId/permissions/:permissionCode`
- `GET/POST /api/v1/memberships/:publicId/roles`, `DELETE /api/v1/memberships/:publicId/roles/:rolePublicId`
- Assigning or removing a role revokes the target user's sessions. System roles cannot be deactivated or have their code changed.

### 5. MFA for privileged roles (`src/modules/auth/mfa.service.js`)
- `POST /api/v1/auth/mfa/setup`, `/mfa/enable`, `/mfa/verify`
- TOTP (RFC 6238) implemented with Node crypto in `src/utils/totp.js`. Secrets are encrypted with AES-256-GCM (`src/utils/encryption.js`) using `MFA_ENCRYPTION_KEY` and stored in `user_mfa_factors`.
- 8 hashed one-time recovery codes are returned once at enrolment and stored in `user_mfa_recovery_codes`.
- Login returns `mfa_required` and `mfa_enrollment_required`. A pending session can only call the MFA routes, logout, and nothing else. After MFA the session identifier and CSRF token change.
- MFA is required for `SYSTEM_ADMIN`, `HR_ADMIN`, `PAYROLL_ADMIN`, platform administrators, and any user with a verified factor.
- `MFA_ENCRYPTION_KEY` is required in production. New env settings: `MFA_ENCRYPTION_KEY`, `MFA_ENCRYPTION_KEY_ID`, `MFA_ISSUER`, `PASSWORD_RESET_TOKEN_IN_RESPONSE`.

### 6. Password reset (FR-AUTH-003)
- `POST /api/v1/auth/forgot-password` and `POST /api/v1/auth/reset-password`.
- Tokens are random, stored as SHA-256 hashes, expire after 30 minutes, and are single use. A successful reset revokes all sessions and invalidates other reset tokens.
- The response is always generic for unknown emails. No email delivery channel is configured yet, so in development `PASSWORD_RESET_TOKEN_IN_RESPONSE=true` returns the token in the response. Production forces this to false; email delivery must be chosen before production use.
- Rate limits: login, MFA verify, and password reset each have a separate 10-per-15-minute per-IP limit.

### Phase 2 Verification

- `src/app.js` and all new services, models, and middleware import cleanly.
- Smoke checks passed: health 200, protected routes 401 without a session, POST without CSRF 403, POST with CSRF and no session 401.
- TOTP generate/verify, AES-256-GCM encrypt/decrypt, and pagination checks passed.
- `npm test` passes (currently 0 repository test cases).
- Not tested live at this step: all database-backed flows (migrations, seeders, organisation/users/roles CRUD, MFA enrolment, password reset). These passed later against MariaDB 10.11 in Docker. See "Docker Development Environment & Live Verification" below.
- Not implemented: reassigning pending `approval_tasks` on user deactivation (SDS Section 12.3). That needs the approver-resolution logic from the approval engine (Phase 3).

---

## Docker Development Environment & Live Verification

### Docker and MariaDB setup

- Added `Dockerfile` (Node 22, `node:22-bookworm-slim`), `.dockerignore`, `docker-entrypoint.sh`, and `docker-compose.yml` with two services:
  - `db`: MariaDB 10.11 (`mariadb:10.11`), utf8mb4, health check, persistent `db_data` volume, host port 3306.
  - `api`: built from the project, waits for the healthy database, runs `npx knex migrate:latest`, `npx knex seed:run`, then starts `node src/server.js` on host port 4000.
- Added `src/database/scripts/create-admin.js` and `npm run create:admin` (`--email --password [--company KFC]`): creates or updates a user and gives it the `SYSTEM_ADMIN` role.
- Added a local `.env` (gitignored) with generated database passwords, `MFA_ENCRYPTION_KEY`, `AUTH_RATE_LIMIT_MAX=200`, `LOGIN_RATE_LIMIT_MAX=50`, and `PASSWORD_RESET_TOKEN_IN_RESPONSE=true` for development. `.env.example` lists all variables, including `DB_ROOT_PASSWORD`.
- Development admin: `admin@kfc.mw` / `Admin@Kfc2026!`.

### Migration bugs found and fixed by the live MariaDB run

- **CHECK constraints on `specificType` columns (005, 006, 007, 008, 009, 010):** `table.specificType('status', "VARCHAR(50) CHECK (...)").notNullable()` produced invalid SQL because Knex put `NOT NULL` after the inline `CHECK`. Changed to `"VARCHAR(50) NOT NULL DEFAULT ... CHECK (...)"` inside `specificType`.
- **Identifier names longer than 64 characters (005, 006, 007, 008, 009, 010):** added short explicit names for 13 indexes, unique keys, and foreign keys (MariaDB limit is 64 characters).
- Fixes were checked on a scratch database (`kfc_hrms_ddl_check`, dropped afterwards) with the root credentials from `.env`.

### Live verification against MariaDB 10.11 in Docker

- All 10 migrations ran on an empty database; full rollback (`migrate:rollback --all`) and re-migrate passed.
- Seeders ran twice without duplicates: 1 company, 2 branches, 5 departments, 7 roles, 31 permissions, 92 role-permission rows.
- `GET /api/v1/health?db=true` returned 200 with `database: connected`.
- Test admin created for development: `admin@kfc.mw`.

### Smoke test (`scripts/smoke-test.mjs`)

`scripts/smoke-test.mjs` is an end-to-end HTTP test against the running Docker stack. Run it with `node scripts/smoke-test.mjs`. It uses the admin credentials from `ADMIN_EMAIL` and `ADMIN_PASSWORD` (defaults are the development admin). The admin must have no MFA factor yet, because the test runs MFA setup and enable.

All smoke checks passed:

- Health with database connection.
- CSRF token issue.
- Login returns the MFA challenge; a pending session is blocked from protected routes.
- MFA setup, enable, and 8 recovery codes.
- `/auth/me` returns no numeric IDs.
- Company selection.
- Seeded data: company `KFC`, 2 branches, 5 departments.
- Branch create, duplicate code conflict (409), update.
- Department create and update with branch link; designation create and get.
- Roles and permission catalogue (31 permissions).
- Role create and permission replace, add, and remove.
- User create with membership and role; user update, list, memberships, roles.
- User deactivate and activate.
- Password reset: token works once, a second use fails (400), sessions are revoked, and the next sign-in requires MFA.
- Logout, sign in again with MFA verify.
- Deactivate of temporary records (role, department, branch, designation) and logout clears the session.

Notes:

- The test leaves a temporary user `hr.admin.<timestamp>@kfc.mw` and an inactive `AUDITOR` role in the database.
- Test script fixes made during this work: a POST without CSRF returns 403 before 401, so the test checks responses in the right order; logout clears the CSRF cookie, so the test gets a new CSRF token before the next POST.
- The admin keeps MFA enrolled after the test. Use a fresh database or a fresh admin to run the test again.

### Postman collection and verification

- Added `scripts/generate-postman-collection.mjs` and `postman/KFC_HRMS_Backend.postman_collection.json` (4 folders: Auth, Organisation, Users, Roles; 44 requests).
- The collection uses `{{baseUrl}}` = `http://localhost:4000/api/v1` and collection variables such as `csrfToken` and `employeeRolePublicId`.
- The collection JSON was generated and parsed to check it is valid.
- The collection includes a CSRF token request and test scripts that save the CSRF token from auth responses (login, company selection, MFA enable and verify) for later requests.
- The requests match the routes checked live by the smoke test.
- Postman run order: Get CSRF Token, Login (Admin), MFA Setup (add the secret to an authenticator app, set the `mfaCode` variable), MFA Enable, then run the Organisation, Users, and Roles folders. Run List Roles before Create User to fill `employeeRolePublicId`. For later sign-ins, use MFA Verify after Login.
- The collection was not run inside the Postman app by the assistant; the user runs it in Postman.

### Docker notes

- After code edits, rebuild the API service: `docker compose up -d --build api`. The API container has no live reload.
- Logs: `docker compose logs api`.
- Wipe the database: drop and create `kfc_hrms`, then restart the `api` service.
- Keep the compose port mapping as `"4000:4000"`. `${PORT:-4000}` picked up a shell `PORT` value (55231) on this machine.

---

### Source Layout

- Canonical model files live with their feature modules at `src/modules/<module>/models/`.
- The redundant top-level `models/` directory contained stale copies and has been removed; no application code imports it.

---

## Phase 3 — Employee Management and Documents (implemented)

### 1. Field encryption (`src/utils/fieldCrypto.js`)
- AES-256-GCM for the national ID and bank account number, with a key version (`FIELD_ENCRYPTION_KEY_ID`).
- HMAC-SHA-256 blind index for exact-match lookup and uniqueness.
- Keys: `FIELD_ENCRYPTION_KEY` and `FIELD_INDEX_KEY` (32 bytes, base64). Production requires both. In development, missing keys are derived from `MFA_ENCRYPTION_KEY` with HKDF.
- Stored ciphertext was checked in MariaDB: national ID and account numbers are binary ciphertext with blind indexes. No plaintext is stored.

### 2. Employees (`src/modules/employees/`)
- `GET/POST /api/v1/employees`, `GET/PATCH/DELETE /api/v1/employees/:publicId` (DELETE deactivates).
- Employee numbers are generated from `company_settings` (`employee_number_prefix`, `employee_number_padding`) inside a transaction. A given `employee_number` is also accepted.
- Directory filters: `search`, `branch_public_id`, `department_public_id`, `designation_public_id`, `status`.
- Profile returns contacts, addresses, emergency contacts, dependants, qualifications, experiences, current employment, current assignment, employment history, assignments, and linked user.
- Sensitive values (national ID, full account number) need `employees.read_sensitive`. Without it, the API returns `national_id_recorded` and a masked account number (`****1234`).
- Self access: `employees.read_self` lets a linked user read only their own profile.
- `POST/DELETE /api/v1/employees/:publicId/linked-user` links or unlinks a company member's user account.
- Contacts, addresses, emergency contacts, dependants, qualifications, and experiences: `GET/POST /employees/:publicId/<resource>` and `PATCH/DELETE /employees/:publicId/<resource>/:itemPublicId`.
- Bank accounts: `GET/POST /employees/:publicId/bank-accounts`, `PATCH/DELETE .../:itemPublicId`. Account numbers are encrypted; duplicates are rejected.
- Employment records: `GET/POST /employees/:publicId/employment-records`, `PATCH .../:recordPublicId`. Overlaps are rejected inside a transaction that locks the employee row and checks with `FOR UPDATE`.
- Assignments: `GET/POST /employees/:publicId/assignments`, `PATCH .../:assignmentPublicId`. Primary assignment overlaps are rejected in a transaction that locks the employee and employment record first. Dates must fall within the employment record. A reporting line cannot point to self and cannot create a loop.
- Added `GET/POST/PATCH/DELETE /api/v1/employment-types` to the organisation module. Seeded types: `PERMANENT`, `CONTRACT`, `PART_TIME`, `INTERN`.

### 3. Documents and audit (`src/modules/documents/`, `src/modules/audit/`)
- Categories: `GET/POST /api/v1/document-categories`, `PATCH/DELETE /api/v1/document-categories/:publicId` (DELETE deactivates).
- Documents: `GET /api/v1/documents`, `POST /api/v1/documents`, `GET/PATCH /api/v1/documents/:publicId`, `GET /api/v1/documents/:publicId/download`.
- Upload input: JSON with `content_base64`, or raw binary body with query metadata. Allowed types: PDF, PNG, JPEG, WEBP, plain text, DOCX, XLSX. The server checks the MIME type and the file signature, enforces `DOCUMENT_MAX_BYTES` (default 10 MB), computes a SHA-256 checksum, and assigns a generated storage name.
- Files are saved under `STORAGE_ROOT/documents/company/{companyId}/`. The API does not expose `storage_key` or server paths.
- Employee documents: `GET /employees/:publicId/documents`, `DELETE /employees/:publicId/documents/:documentPublicId` (unlink).
- Download access: `documents.read` for public, internal, and confidential documents; `documents.manage` for restricted documents. A user with `employees.read_self` can download documents linked to their own employee record.
- Audit endpoints: `GET /api/v1/audit-logs` with `action`, `entity_type`, `entity_public_id`, `from`, `to`, and pagination (`audit.read`).
- Audit records are written for employee, sub-resource, bank account, employment record, assignment, document, workflow, approval, and profile correction actions. Sensitive values are never written to audit details.

### 4. Approval engine (`src/modules/approvals/`)
- Workflow management: `GET/POST /api/v1/approval-workflows`, `GET/PATCH /api/v1/approval-workflows/:publicId`, `POST /api/v1/approval-workflows/:publicId/versions`.
- Steps support `role`, `line_manager`, and `named_user` approvers, with fallback role, escalation role, and timeout hours.
- Approvals: `GET /api/v1/approvals`, `GET /api/v1/approvals/pending`, `GET /api/v1/approvals/:publicId`, `POST /api/v1/approvals/:publicId/actions` (`approve`, `reject`, `return`, `cancel`).
- Approver resolution: role assignment, named user, line manager from the requester's current primary assignment, then fallback role (`fallback_role_id` or `approval_fallback_role_code` from company settings, default `HR_ADMIN`). If no eligible approver exists, the task is marked `blocked`.
- Self-approval is rejected, including for role-based tasks. A requester can cancel their own pending request.
- Delegations: `GET/POST /api/v1/approval-delegations`, `DELETE /api/v1/approval-delegations/:publicId`. Active delegations are included in pending lists and action checks.
- Multi-stage approval creates the next task on each approval and calls the entity handler on the final action. Actions are append-only in `approval_actions`.
- Workflow versions: the previous version is deactivated when a new version is created. Completed approvals keep their original workflow.

### 5. Profile corrections (`profileCorrections.*`, `profileCorrection.effects.js`)
- `GET/POST /api/v1/profile-corrections`, `GET /api/v1/profile-corrections/:publicId`, `POST /api/v1/profile-corrections/:publicId/resubmit`.
- Allowed fields: `first_name`, `middle_name`, `last_name`, `date_of_birth`, `gender`, `marital_status`, `nationality`.
- A submitted request starts a `PROFILE_CORRECTION` approval instance. On final approval the new value is written to the employee record in the same transaction. Rejection, return, and cancel update the request status.
- A returned request can be resubmitted. Resubmission creates a new approval instance from the first step and keeps the earlier history.
- Seeder `03_phase3_defaults.js` creates a default `PROFILE_CORRECTION` workflow with one HR review step (role `HR_ADMIN`) and a seeded step timeout of 72 hours.

### 6. Reports (`src/modules/reports/`)
- `GET /api/v1/reports/workforce` and `/api/v1/reports/workforce/headcount` (`reports.workforce`).
- Returns total active employees, headcount by branch, department, designation, employment status, and gender. Optional filters: `branch_public_id`, `department_public_id`.
- Directory filtering is available through `GET /api/v1/employees`.

### 7. Phase 3 verification (Docker + MariaDB 10.11)
- Rebuilt `api` in Docker. All migrations were already current. All 3 seeders ran again with no duplicates (default employment types, document categories, and the profile correction workflow).
- `scripts/phase3-smoke-test.mjs` passed all 29 checks against the live stack: employee create with generated number and encrypted national ID, duplicate national ID and bank account checks, directory search, update, contacts/addresses/emergency contacts/dependants/qualifications/experiences, bank account create/update with masking, employment record create and overlap rejection, primary assignment overlap rejection and history across episodes, document upload with signature validation, employee document listing and download, restricted/confidential document access, employee self profile with masked fields, seeded workflow, profile correction submit/approve/return/resubmit/reject/cancel, self-approval blocked, workflow create/deactivate/new version, workforce report with filters and permission check, audit log endpoints, and cleanup.
- Bugs found and fixed by the smoke test:
  - Employee create response hid the national ID because the sensitive-read flag was not passed to the profile serializer.
  - The self-approval guard sat behind a null-task check, so a requester with the approver role could approve their own request. Fixed in `approvals.service.js`.
- Smoke test notes: the admin account must not have MFA enrolled yet (the test enrols it). Each run creates a fresh HR user and employee user, and deactivates the employee and test users at the end. The test uses unique national ID and bank account numbers per run.
- Test artefacts left in the development database from earlier failed runs: several `phase3.admin*@kfc.mw` users with MFA, failed-run HR/employee users, inactive test employees, test documents, and a few test workflow versions. Use a fresh database if you want a clean state.
- Postman collection regenerated as `KFC HRMS Backend — Phases 2 & 3` with a Phase 3 folder (employees, documents, approvals, profile corrections, reports, audit). Run that folder while signed in as an `HR_ADMIN` user.
- `notifications` and announcement delivery are not implemented in this phase. Approval events do not yet create notification rows.
- Pending approval tasks are not yet reassigned automatically when a user is deactivated. The engine can now resolve approvers, so this can be added in Phase 4.

---

## Phase 4 — Employee Self-Service, Leave, Announcements & Notifications (implemented)

### 1. Employee portal (`src/modules/portal/portal.routes.js`)
- `GET /portal/profile` — the signed-in user's linked employee profile, sensitive fields always masked (no `employees.read_sensitive` on the portal).
- `GET /portal/leave/balances`, `GET/POST /portal/leave/applications` (POST needs `leave.apply`), `GET /portal/leave/applications/:publicId`, `POST .../:publicId/cancel`, `POST .../:publicId/resubmit`.
- `GET /portal/announcements` — published, in-date announcements whose audience matches the user.
- `GET /portal/documents` — documents linked to the user's own employee record.
- A user with no linked employee record gets 403 on portal routes. Applications from another employee are refused with 403.

### 2. Leave configuration (`src/modules/leave/leave.service.js`)
- Leave types: `GET/POST /leave/types`, `PATCH/DELETE /leave/types/:publicId` (DELETE deactivates). Fields: `is_paid`, `allows_negative_balance`, `requires_supporting_document`. Duplicate `code` gives 409.
- Leave policies: `GET/POST /leave/policies`, `GET/PATCH/DELETE /leave/policies/:publicId`. Entitlements carry `leave_type_public_id`, `entitlement_days`, `accrual_type`, `accrual_rate`, `max_carry_forward_days`, `carry_forward_expiry_months`. Replacing entitlements updates existing rows, adds new ones and soft-deactivates removed ones (allocations keep their FK). Only active entitlements are returned.
- Public holidays: `GET/POST /leave/holidays`, `PATCH/DELETE /leave/holidays/:publicId`. Duplicate `holiday_date` gives 409.
- Blackout periods: `GET/POST /leave/blackout-periods`, `PATCH/DELETE /leave/blackout-periods/:publicId`. A blackout with no leave type applies to all types.
- Allocations: `GET/POST /leave/allocations`, `POST /leave/allocations/apply-policy`, `POST /leave/allocations/:publicId/adjustments`, `GET /leave/allocations/:publicId/ledger`.
  - Manual allocation takes `entitlement_days`, or `leave_policy_public_id` to copy the entitlement days for that leave type.
  - `apply-policy` creates one allocation per active policy entitlement for the employee and cycle, and skips existing ones.
  - Creating an allocation posts an `allocation` ledger entry and creates the cached balance row in the same transaction.
  - Adjustments need a signed `days` value (not zero) and a `reason`; they post an `adjustment` ledger entry.
  - Duplicate employee + leave type + cycle start gives 409.
  - Non-HR users can list only their own allocations, balances and ledger; `employee_public_id` filters are ignored for them.
- Balances: `GET /leave/balances` (filters `employee_public_id`, `leave_type_public_id`; own-scoped unless `leave.manage`).

### 3. Balance ledger and cache (`src/modules/leave/leaveLedger.js`)
- `leave_transactions` is append-only and stays the source of truth; `leave_balances` is the cache, updated in the same transaction as each ledger row.
- `postLedgerEntry` computes `balance_after` from the sum of earlier entries, inserts the ledger row, and updates the cache fields by transaction type: allocation/accrual/carry_forward add to the matching bucket and to available; hold subtracts from available and adds to pending; hold_release adds to available and removes from pending; usage adds to taken and subtracts from available; adjustment/reversal/expiry/encashment change available.
- Lock order is always employee row, then balance row (`FOR UPDATE`). Submissions and adjustments retry the whole transaction on deadlock (3 attempts).
- `idempotency_key` is tied to the approval instance (`hold:<instanceId>`, `release:<instanceId>`, `usage:<instanceId>`), so a resubmission (new instance) can post a new hold and a double action cannot double-post.
- `GET /leave/allocations/:publicId/ledger` lists entries in posting order (no numeric ids). For the tested flows the ledger sum equals the cached `available_days`.

### 4. Leave applications and approvals (`leaveApplications.service.js`, `leave.effects.js`)
- `GET/POST /leave/applications`, `GET /leave/applications/:publicId`, `POST /leave/applications/:publicId/cancel`, `POST /leave/applications/:publicId/resubmit`.
- Duration rules: working days from company setting `leave_working_days` (ISO weekdays, default Monday–Friday); public holidays excluded unless `leave_count_public_holidays` is true (recurring holidays matched by month and day); half days supported (`full`, `first_half`, `second_half`); weekend-only or holiday-only ranges are refused.
- Submit checks, in one transaction: lock employee, reject overlapping pending/approved applications (409), reject blackout periods, find the allocation covering the dates (must exist), lock the balance, check available days unless the leave type `allows_negative_balance`. Then: create the approval instance, insert the application, point the instance at it, post the `hold` entry and update the cache.
- Supporting document (`supporting_document_public_id`): must be an available document in the company and is linked to the employee record; required when the leave type sets `requires_supporting_document`. The application table has no document column (SDS schema), so the link is on `employee_documents`.
- Leave approvals use the shared engine: entity type `leave_application`, workflow code `LEAVE_APPROVAL`. The engine records approval history in `approval_actions`.
- Approval results: final approve posts `hold_release` and `usage` and sets `approved`; reject, return and cancel post `hold_release`, restore the balance and set the matching status. Resubmitting a returned application creates a new approval instance and a new hold with the new dates.
- A manager can view an application when they have `leave.manage` or are the requester/assigned approver; other employees get 403.
- Seeded default `LEAVE_APPROVAL` workflow (`04_phase4_defaults.js`): one step, line manager review, fallback role `HR_ADMIN`, timeout 48 hours. Seeded leave types: `ANNUAL`, `SICK` (needs supporting document), `MATERNITY`, `UNPAID` (not paid, negative balance allowed). No allocations or entitlements are seeded: KFC must confirm leave rules and entitlements (SDS 6, 17.5).

### 5. Notifications (`src/modules/notifications/`)
- One notification row per recipient with a `notification_reads` row (`read_at`, `dismissed_at`), so messages are personal and read state is per user.
- Routes (any signed-in company member): `GET /notifications` (filters `notification_type`, `unread_only`, `include_dismissed`, pagination), `GET /notifications/unread-count`, `POST /notifications/:publicId/read`, `POST /notifications/read-all`, `POST /notifications/:publicId/dismiss`.
- Approval engine hooks (`approvals.service.js`): new task → notify the assigned user, or members of the assigned role excluding the requester; blocked task → notify `HR_ADMIN`; final approved/rejected/returned → notify the requester. Notifications are created in the same transaction as the action.
- Notification types in use: `approval_request`, `approval_action`, `announcement`. References carry `approval_instance` or `announcement` plus the public id.

### 6. Announcements (`src/modules/announcements/`)
- `GET/POST /announcements`, `GET/PATCH /announcements/:publicId`, `POST /announcements/:publicId/publish`, `POST /announcements/:publicId/archive` (`announcements.read` / `announcements.manage`).
- Fields: title, content, summary, `publish_at`, `expires_at`, `is_pinned`, status `draft`/`published`/`archived`, and audiences.
- Audience rules: `all`, `branch`, `department`, `designation`, `employment_type`, `user`. Targets are company-validated at save time. No rules means `all`.
- Publishing (or creating/updating with status `published`) creates one announcement notification for each matching active user, skipping users already notified (dedupe by announcement). A future `publish_at` is respected by readers; notifications are created at publish time because no scheduler exists yet.
- Readers see only published announcements that are in date range. The portal feed matches audiences: `all`, the user, or the user's current primary assignment (branch/department/designation) or active employment type. `is_read` follows the user's announcement notification read state.
- Archive sets `status = archived`; archived and expired announcements are hidden from readers.

### 7. Leave reports (`src/modules/reports/`)
- `GET /reports/leave` (`reports.leave`): filters `branch_public_id`, `department_public_id`, `leave_type_public_id`, `from`, `to` (default current year). Returns a status summary (applications and days), by leave type (applications, approved/pending/rejected/taken days), by department and by branch (employees, applications, approved/pending/taken days). Unassigned employees are grouped as "Unassigned".
- `GET /reports/leave/balances` (`reports.leave`): paginated balances with the same branch/department/leave-type filters.
- `taken_days` comes from `usage` ledger entries of the filtered applications; it matches approved days for approved requests.

### 8. Phase 4 verification
- Rebuilt `api` in Docker. Seeders ran again with no duplicates (4 files, including `04_phase4_defaults.js`).
- `scripts/phase4-smoke-test.mjs`: **24 checks passed** against the live stack — leave types, policies and entitlements, holiday exclusion (weekday holiday reduces 5 days to 4), blackout blocking, supporting-document rule, insufficient balance, no allocation, weekend-only, hold on submit, overlap rejection, approver notification + mark read, approve (cache and ledger: allocation → adjustment → hold → hold_release → usage; ledger sum equals available), reject (hold released), return → resubmit (new approval instance) → approve, half day 0.5, cancel and double-cancel 409, announcements (draft hidden, publish, duplicate publish 409, audience all/user/department, notification, read state, archive), notifications read-all/unread/dismiss, leave reports and balance report with filters and permissions, HR-only configuration, own-scope checks, cleanup.
- `scripts/phase4-security-test.mjs`: **12 checks passed** — 401 without session, 403 without CSRF token, MFA-pending session blocked, employee blocked from HR/config/report/audit routes, masked sensitive data, own-scope balances/allocations/ledger, no numeric ids, document access rules, second-company isolation (reads/writes 404, own role list, cross-company role assignment refused), concurrent leave submissions (3 parallel 2-day requests on a 2-day balance: one 201, two 400, one hold entry, available 0), audit trail entries.
- Backup/restore: `scripts/backup.sh` and `scripts/restore.sh` written and checked live. A backup was restored into a scratch database (`kfc_hrms_restore_check`) and a scratch storage folder: 84 tables restored, row counts matched the source for employees, leave applications, leave transactions, leave balances, approval instances, notifications, notification reads, announcements, audit logs and documents; storage files extracted. The encrypted round-trip (`BACKUP_PASSPHRASE`, openssl AES-256-CBC) also matched. Scratch databases and test backups were removed.
- `docs/UAT_PHASE4.md`: UAT guide with 20 acceptance journeys, security and backup checks, and known limits.
- Postman collection regenerated as `KFC HRMS Backend — Phases 2, 3 & 4`: 7 folders, 117 requests, 37 variables. Phase 4 has an HR folder (leave configuration, allocations, ledger, reports, announcements, notifications) and an Employee Portal folder (run as a linked EMPLOYEE user). JSON parses. It was not run inside the Postman app by the assistant.
- Bugs found and fixed during verification:
  - Policy detail returned soft-deactivated entitlements; now only active entitlements are returned (`leave.service.js` `loadEntitlements`).
  - Ledger listed rows by transaction date, so an adjustment dated today appeared before the 2030 allocation; now listed in posting order (`id`), which matches `balance_after`.
  - Test expectation fixes: a deleted check for `days: 0` returns 422 (Zod), report checks pass an explicit date range, internal documents are company-readable per the existing Phase 3 rule.

### Phase 4 notes and limits
- No background scheduler yet: monthly accrual, carry-forward expiry, task reminders/escalation, and notification for a future `publish_at` do not run automatically.
- Pending approval tasks are not reassigned when a user is deactivated (SDS 12.3).
- Leave balances need an allocation for the leave type and period; unpaid leave can go negative only when the leave type allows it (seeded `UNPAID` does) and an allocation exists.
- Balance cache is updated with each ledger entry but there is no nightly ledger-vs-cache reconciliation job yet.
- Leave-day rules come from company settings (`leave_working_days`, `leave_count_public_holidays`); KFC must confirm the rules (SDS 10.5).
- Daily scheduled backups, off-server copy, key backup and privilege splitting remain for Phase 9; the scripts and passphrase-based encryption exist now.
- Development DB now also holds artefacts from failed Phase 4 test runs (`p4.admin*`, `p4sec.admin*`, test users, employees, leave records and a disabled second company). Use a fresh database for a clean state.
- Running the scripts from Git Bash: the shell has an invalid `PORT` value, so prefix `PORT=4000` for scripts that import `src/` (`phase4-security-test.mjs`). Smoke test does not import `src/`.

### Newman run of the Postman collection (`scripts/run-postman-collection.mjs`)
- `newman` 6.2.3 added as a dev dependency. Run with `PORT=4000 node scripts/run-postman-collection.mjs` against the live Docker API; it exits 1 when any check fails.
- The runner creates fresh fixtures: a collection admin (SYSTEM_ADMIN + HR_ADMIN, no MFA beforehand), a setup admin (MFA enrolled by the runner, used only to build fixtures), and an EMPLOYEE user linked to a new employee record with an ANNUAL allocation for 2030-01-01 to 2035-12-31. It fills in the TOTP code before `MFA Enable` and `MFA Verify` from the secret returned by `MFA Setup` (the Newman sandbox has no crypto module).
- Run 1 covers all folders except the portal as the collection admin; run 2 covers the portal folder as the linked employee. Result: **PASS — 121 requests, 121 checks passed, 0 failed**. Report: `docs/POSTMAN_NEWMAN_REPORT.md` (summary by folder, failures, all request results, fixtures).
- Collection changes needed for an in-order run (generator updated, 121 requests, 39 variables):
  - Auth: `Current User (Me)` and `Select Active Company` moved after `MFA Enable` (an MFA-pending session gets 401 on them); `Logout`, a fresh CSRF token, a second `Login` and `MFA Verify` complete the sign-in; `Select Active Company` now has a status test.
  - `Forgot Password` and `Reset Password` moved to the end of Users & Memberships, after `Create User` (they target the new user).
  - `Roles & Permissions` runs before `Users & Memberships`, so the EMPLOYEE role id is available to `Create User`.
  - The portal folder starts with its own `Get CSRF Token (Employee)` and `Login (Employee)` using `employeeEmail` / `employeePassword`.
  - Renamed the top-level `const data` in the `Current User (Me)`, `Forgot Password` and `Apply Policy to Employee` scripts (it clashes with the Postman sandbox `data` global, so the script did not run and the variable stayed empty).
  - Fixture codes and names for branch, department, designation, role, leave type and policy use `{{$timestamp}}`, so the collection can run again on the same database (fixed codes gave 409 on a rerun and the update calls failed with 404).
- Run notes: the collection was run with Newman only, not inside the Postman desktop app. The dev DB now holds `postman.*` users and Postman fixtures from the runs (`postman.admin.*`, `postman.setup.*`, `postman.employee.*`, `postman.user.*`).

---

## Next Up (Phase 5 — Onboarding and Employee Lifecycle)

- Onboarding templates and tasks.
- Probation and confirmation.
- Promotions, transfers and contract changes.
- Resignation, termination and exit.
- Lifecycle history.
