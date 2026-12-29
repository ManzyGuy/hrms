# Phase 4 — User Acceptance Testing (UAT) and Prototype Checks

This guide is for HR, managers and selected employees who test the Phase 4
prototype (SDS 19.4). Use controlled test data only. Do not use real employee
data in the development environment.

## 1. Before you start

1. Start the stack: `docker compose up -d`, then check `docker compose logs api`.
2. Create a test HR administrator without MFA (first sign-in enrols MFA):

   ```bash
   docker compose exec -T api node src/database/scripts/create-admin.js \
     --email uat.admin@kfc.mw --password 'Admin@Kfc2026!'
   ```

3. Sign in to Postman with the collection
   `postman/KFC_HRMS_Backend.postman_collection.json`:
   - Auth folder: Get CSRF Token, Login (Admin), MFA Setup / Enable, Select
     Active Company.
   - Create an `HR_ADMIN` user, a `LINE_MANAGER` user and two `EMPLOYEE` users
     (Users folder or `POST /users`).
   - Phase 3 folder as `HR_ADMIN`: create two employees, employment records,
     assignments (make the manager the `reports_to` of the employee), link the
     users, create a line manager report line.
   - Phase 4 HR folder as `HR_ADMIN`: leave types, policy, allocations,
     holiday, blackout, announcements, notifications, leave reports.
   - Phase 4 portal folder as the `EMPLOYEE` user.

Or run the automated end-to-end script instead of clicking:

```bash
ADMIN_EMAIL=uat.admin@kfc.mw node scripts/phase4-smoke-test.mjs
```

## 2. Acceptance scenarios

Each row is one user journey. Mark Pass or Fail and note anything confusing.

| # | As | Journey | Expected |
|---|----|---------|----------|
| 1 | HR Admin | Sign in with MFA and select the company | MFA required for HR_ADMIN |
| 2 | HR Admin | Create a leave type, a policy with entitlements, and apply the policy to an employee | Balances appear with allocated and available days |
| 3 | HR Admin | Add an adjustment ("Carry forward") with a reason | Available balance changes; ledger shows the entry |
| 4 | HR Admin | Add a public holiday in a leave week | Leave days in that week are reduced by one |
| 5 | HR Admin | Add a blackout period for Annual Leave | Employee cannot apply in that period |
| 6 | Employee | Open the portal: profile, balances, documents | Profile shows masked national ID / bank account |
| 7 | Employee | Submit a leave request for a full week | Request is pending; available balance is reduced at once (hold) |
| 8 | Employee | Submit a second request that overlaps | Request is refused (conflict) |
| 9 | Employee | Submit more days than the available balance | Request is refused (insufficient balance) |
| 10 | Manager | Open notifications and pending approvals | Task notification and pending leave request are visible |
| 11 | Manager | Approve the request | Employee gets a notification; pending days become taken days |
| 12 | Manager | Reject another request | Hold is released; available balance is restored |
| 13 | Manager | Return a request; employee changes dates and resubmits; manager approves | New approval history is kept; only the new dates are charged |
| 14 | Employee | Cancel a pending request | Hold is released; the request shows cancelled |
| 15 | Employee | Submit a half day | Duration is 0.5 days |
| 16 | HR Admin | Publish an announcement to all staff | Employees see it in the portal and get a notification |
| 17 | HR Admin | Publish an announcement to one department or one user | Only that audience sees it |
| 18 | Employee | Mark a notification read; portal shows the announcement as read | Read state stays after refresh |
| 19 | HR Admin | Open the leave report and the leave balance report | Totals match the approvals; filters by branch, department and leave type work |
| 20 | Employee | Try to open HR routes (leave types, allocations, reports, audit) | Refused (403) |

Cross-check: for any leave application, the ledger of its allocation must sum
to the cached available balance. Every step is recorded in the audit log.

## 3. Prototype security and database checks

Automated security checks (SDS 19.3):

```bash
docker compose exec -T api node src/database/scripts/create-admin.js \
  --email uat.sec.admin@kfc.mw --password 'Admin@Kfc2026!'
PORT=4000 ADMIN_EMAIL=uat.sec.admin@kfc.mw node scripts/phase4-security-test.mjs
```

Checks: no session (401), missing CSRF token (403), MFA-pending session (401),
employee on HR routes (403), masked sensitive data, own-scope on balances and
ledger, no numeric ids, document access rules, cross-company reads/writes
(404), cross-company role assignment refused, concurrent leave submissions
cannot overspend the balance, audit trail entries.

## 4. Backup and restore check (NFR-AVL-004, NFR-AVL-005)

Run a full backup, restore it into a scratch database and folder, compare row
counts, then remove the scratch database:

```bash
scripts/backup.sh backups/uat-check
# Optional encryption: BACKUP_PASSPHRASE="secret" scripts/backup.sh backups/uat-check

scripts/restore.sh backups/uat-check kfc_hrms_restore_check /tmp/storage_restore_check
# Compare a few table counts between kfc_hrms and kfc_hrms_restore_check.

docker compose exec -T db sh -c \
  'mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" -e "DROP DATABASE kfc_hrms_restore_check;"'
```

- `scripts/restore.sh <backup-dir>` with no extra arguments restores into the
  live database (`DB_NAME` in `.env`) and into `./storage`. It drops the target
  database first. Use that only for a real recovery.
- Daily backup scheduling is not set up in the prototype. The production
  deployment must schedule `scripts/backup.sh` (SDS Phase 9), keep a copy off
  the server, and keep the passphrase separately from the backup files.
- A backup without the field encryption keys cannot be read after the keys are
  lost. Back up `FIELD_ENCRYPTION_KEY`, `FIELD_INDEX_KEY` and
  `MFA_ENCRYPTION_KEY` separately from the database backup.

## 5. Known limits of the prototype

- No background scheduler: monthly accrual, carry-forward expiry, approval
  reminders/escalation and notification at a future `publish_at` do not run by
  themselves. Announcement notifications are created when the announcement is
  published.
- Pending approval tasks are not reassigned when a user is deactivated.
- Leave balances need an allocation for the leave type and period. Unpaid
  leave can go negative only if HR allocates it and the leave type allows a
  negative balance.
- Leave-day rules are company settings: `leave_working_days` (ISO weekdays,
  default Monday–Friday) and `leave_count_public_holidays` (default false).
  KFC must confirm these rules (SDS 10.5).
- Documents classified `internal` or `confidential` can be downloaded by any
  user with `documents.read`; only `restricted` needs `documents.manage`.
- The database uses one application user in development. Split privileges
  (including append-only `audit_logs` and `leave_transactions`) are for the
  production setup.
- Records of this UAT should be kept with the Phase 9 deployment records.
