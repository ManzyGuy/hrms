# Postman collection — Newman run report

- **Result: PASS** — 121 of 121 checks passed, 0 failed, across 121 requests.
- Run started: 2026-12-29T12:04:37.201Z
- Run finished: 2026-12-29T12:04:53.092Z
- API base URL: `http://127.0.0.1:4000/api/v1` (live Docker stack)
- Collection: `postman/KFC_HRMS_Backend.postman_collection.json`
- Runner: `scripts/run-postman-collection.mjs` (Newman)

## Fixtures created for this run

| Purpose | Email | Roles / notes |
|---|---|---|
| Collection admin (run as this user) | `postman.admin.1798545877201@kfc.mw` | SYSTEM_ADMIN + HR_ADMIN in company KFC. No MFA before the run; the Auth folder enrols it. |
| Setup admin (fixtures only) | `postman.setup.1798545877201@kfc.mw` | SYSTEM_ADMIN + HR_ADMIN. MFA enrolled by the runner, then signed out. |
| Linked employee user (portal folder) | `postman.employee.1798545877201@kfc.mw` | EMPLOYEE role, linked to employee `989e2757-4c1e-4dc0-80b1-64c3e505fcfc`, ANNUAL allocation 20 days for 2030-01-01 to 2035-12-31. |
| User created by the collection | `postman.user.1798545877201@kfc.mw` | Created in Users & Memberships with the EMPLOYEE role, updated, deactivated, activated, then password reset. |

The runner fills in the MFA code before `MFA Enable` and `MFA Verify` from the secret that `MFA Setup` returns. All other requests use the collection variables and scripts as they are.

## Results by folder

| Folder | Requests | Checks passed | Checks failed |
|---|---:|---:|---:|
| Auth | 11 | 11 | 0 |
| Organisation | 15 | 15 | 0 |
| Roles & Permissions | 8 | 8 | 0 |
| Users & Memberships | 12 | 12 | 0 |
| Phase 3 — Employees, Documents, Approvals, Reports | 36 | 36 | 0 |
| Phase 4 — Leave, Announcements & Notifications (HR_ADMIN) | 29 | 29 | 0 |
| Phase 4 — Employee Portal (EMPLOYEE user linked to an employee) | 10 | 10 | 0 |
| **Total** | **121** | **121** | **0** |

## Failures

None. Every request passed all of its checks.

## Request results

| # | Folder | Request | Method | HTTP | Checks | Result |
|---:|---|---|---|---:|---|---|
| 1 | Auth | Health | GET | 200 | 1 passed, 0 failed | PASS |
| 2 | Auth | Get CSRF Token | GET | 200 | 1 passed, 0 failed | PASS |
| 3 | Auth | Login (Admin) | POST | 200 | 1 passed, 0 failed | PASS |
| 4 | Auth | MFA Setup | POST | 200 | 1 passed, 0 failed | PASS |
| 5 | Auth | MFA Enable | POST | 200 | 1 passed, 0 failed | PASS |
| 6 | Auth | Current User (Me) | GET | 200 | 1 passed, 0 failed | PASS |
| 7 | Auth | Select Active Company | POST | 200 | 1 passed, 0 failed | PASS |
| 8 | Auth | Logout | POST | 200 | 1 passed, 0 failed | PASS |
| 9 | Auth | Get CSRF Token (after logout) | GET | 200 | 1 passed, 0 failed | PASS |
| 10 | Auth | Login (Admin, next sign-in) | POST | 200 | 1 passed, 0 failed | PASS |
| 11 | Auth | MFA Verify | POST | 200 | 1 passed, 0 failed | PASS |
| 12 | Organisation | Get Current Company | GET | 200 | 1 passed, 0 failed | PASS |
| 13 | Organisation | Update Current Company | PATCH | 200 | 1 passed, 0 failed | PASS |
| 14 | Organisation | List Branches | GET | 200 | 1 passed, 0 failed | PASS |
| 15 | Organisation | Create Branch | POST | 201 | 1 passed, 0 failed | PASS |
| 16 | Organisation | Get Branch | GET | 200 | 1 passed, 0 failed | PASS |
| 17 | Organisation | Update Branch | PATCH | 200 | 1 passed, 0 failed | PASS |
| 18 | Organisation | Deactivate Branch | DELETE | 200 | 1 passed, 0 failed | PASS |
| 19 | Organisation | List Departments | GET | 200 | 1 passed, 0 failed | PASS |
| 20 | Organisation | Create Department | POST | 201 | 1 passed, 0 failed | PASS |
| 21 | Organisation | Update Department | PATCH | 200 | 1 passed, 0 failed | PASS |
| 22 | Organisation | Deactivate Department | DELETE | 200 | 1 passed, 0 failed | PASS |
| 23 | Organisation | List Designations | GET | 200 | 1 passed, 0 failed | PASS |
| 24 | Organisation | Create Designation | POST | 201 | 1 passed, 0 failed | PASS |
| 25 | Organisation | Update Designation | PATCH | 200 | 1 passed, 0 failed | PASS |
| 26 | Organisation | Deactivate Designation | DELETE | 200 | 1 passed, 0 failed | PASS |
| 27 | Roles & Permissions | List Permissions | GET | 200 | 1 passed, 0 failed | PASS |
| 28 | Roles & Permissions | List Roles | GET | 200 | 1 passed, 0 failed | PASS |
| 29 | Roles & Permissions | Create Role | POST | 201 | 1 passed, 0 failed | PASS |
| 30 | Roles & Permissions | Get Role | GET | 200 | 1 passed, 0 failed | PASS |
| 31 | Roles & Permissions | Update Role | PATCH | 200 | 1 passed, 0 failed | PASS |
| 32 | Roles & Permissions | Replace Role Permissions | PUT | 200 | 1 passed, 0 failed | PASS |
| 33 | Roles & Permissions | Add Role Permission | POST | 201 | 1 passed, 0 failed | PASS |
| 34 | Roles & Permissions | Remove Role Permission | DELETE | 200 | 1 passed, 0 failed | PASS |
| 35 | Users & Memberships | List Users | GET | 200 | 1 passed, 0 failed | PASS |
| 36 | Users & Memberships | Create User | POST | 201 | 1 passed, 0 failed | PASS |
| 37 | Users & Memberships | Get User | GET | 200 | 1 passed, 0 failed | PASS |
| 38 | Users & Memberships | Update User | PATCH | 200 | 1 passed, 0 failed | PASS |
| 39 | Users & Memberships | Deactivate User | POST | 200 | 1 passed, 0 failed | PASS |
| 40 | Users & Memberships | Activate User | POST | 200 | 1 passed, 0 failed | PASS |
| 41 | Users & Memberships | List User Memberships | GET | 200 | 1 passed, 0 failed | PASS |
| 42 | Users & Memberships | Assign Membership Role | POST | 201 | 1 passed, 0 failed | PASS |
| 43 | Users & Memberships | List Membership Roles | GET | 200 | 1 passed, 0 failed | PASS |
| 44 | Users & Memberships | Remove Membership Role | DELETE | 200 | 1 passed, 0 failed | PASS |
| 45 | Users & Memberships | Forgot Password | POST | 200 | 1 passed, 0 failed | PASS |
| 46 | Users & Memberships | Reset Password | POST | 200 | 1 passed, 0 failed | PASS |
| 47 | Phase 3 — Employees, Documents, Approvals, Reports | List Employment Types | GET | 200 | 1 passed, 0 failed | PASS |
| 48 | Phase 3 — Employees, Documents, Approvals, Reports | List Branches (pick reference) | GET | 200 | 1 passed, 0 failed | PASS |
| 49 | Phase 3 — Employees, Documents, Approvals, Reports | List Departments (pick reference) | GET | 200 | 1 passed, 0 failed | PASS |
| 50 | Phase 3 — Employees, Documents, Approvals, Reports | List Designations (pick reference) | GET | 200 | 1 passed, 0 failed | PASS |
| 51 | Phase 3 — Employees, Documents, Approvals, Reports | Create Designation (if needed) | POST | 409 | 1 passed, 0 failed | PASS |
| 52 | Phase 3 — Employees, Documents, Approvals, Reports | List Employees | GET | 200 | 1 passed, 0 failed | PASS |
| 53 | Phase 3 — Employees, Documents, Approvals, Reports | Create Employee | POST | 201 | 1 passed, 0 failed | PASS |
| 54 | Phase 3 — Employees, Documents, Approvals, Reports | Get Employee Profile | GET | 200 | 1 passed, 0 failed | PASS |
| 55 | Phase 3 — Employees, Documents, Approvals, Reports | Update Employee | PATCH | 200 | 1 passed, 0 failed | PASS |
| 56 | Phase 3 — Employees, Documents, Approvals, Reports | Add Contact | POST | 201 | 1 passed, 0 failed | PASS |
| 57 | Phase 3 — Employees, Documents, Approvals, Reports | Add Address | POST | 201 | 1 passed, 0 failed | PASS |
| 58 | Phase 3 — Employees, Documents, Approvals, Reports | Add Emergency Contact | POST | 201 | 1 passed, 0 failed | PASS |
| 59 | Phase 3 — Employees, Documents, Approvals, Reports | Add Bank Account | POST | 201 | 1 passed, 0 failed | PASS |
| 60 | Phase 3 — Employees, Documents, Approvals, Reports | List Bank Accounts | GET | 200 | 1 passed, 0 failed | PASS |
| 61 | Phase 3 — Employees, Documents, Approvals, Reports | Create Employment Record | POST | 201 | 1 passed, 0 failed | PASS |
| 62 | Phase 3 — Employees, Documents, Approvals, Reports | List Employment Records | GET | 200 | 1 passed, 0 failed | PASS |
| 63 | Phase 3 — Employees, Documents, Approvals, Reports | Create Assignment | POST | 201 | 1 passed, 0 failed | PASS |
| 64 | Phase 3 — Employees, Documents, Approvals, Reports | List Assignments | GET | 200 | 1 passed, 0 failed | PASS |
| 65 | Phase 3 — Employees, Documents, Approvals, Reports | List Document Categories | GET | 200 | 1 passed, 0 failed | PASS |
| 66 | Phase 3 — Employees, Documents, Approvals, Reports | Upload Document | POST | 201 | 1 passed, 0 failed | PASS |
| 67 | Phase 3 — Employees, Documents, Approvals, Reports | Get Document | GET | 200 | 1 passed, 0 failed | PASS |
| 68 | Phase 3 — Employees, Documents, Approvals, Reports | Download Document | GET | 200 | 1 passed, 0 failed | PASS |
| 69 | Phase 3 — Employees, Documents, Approvals, Reports | List Employee Documents | GET | 200 | 1 passed, 0 failed | PASS |
| 70 | Phase 3 — Employees, Documents, Approvals, Reports | Update Document Classification | PATCH | 200 | 1 passed, 0 failed | PASS |
| 71 | Phase 3 — Employees, Documents, Approvals, Reports | List Approval Workflows | GET | 200 | 1 passed, 0 failed | PASS |
| 72 | Phase 3 — Employees, Documents, Approvals, Reports | Submit Profile Correction | POST | 201 | 1 passed, 0 failed | PASS |
| 73 | Phase 3 — Employees, Documents, Approvals, Reports | List Profile Corrections | GET | 200 | 1 passed, 0 failed | PASS |
| 74 | Phase 3 — Employees, Documents, Approvals, Reports | Get Profile Correction | GET | 200 | 1 passed, 0 failed | PASS |
| 75 | Phase 3 — Employees, Documents, Approvals, Reports | List Pending Approvals | GET | 200 | 1 passed, 0 failed | PASS |
| 76 | Phase 3 — Employees, Documents, Approvals, Reports | List Approvals | GET | 200 | 1 passed, 0 failed | PASS |
| 77 | Phase 3 — Employees, Documents, Approvals, Reports | Get Approval | GET | 200 | 1 passed, 0 failed | PASS |
| 78 | Phase 3 — Employees, Documents, Approvals, Reports | Cancel Own Approval | POST | 200 | 1 passed, 0 failed | PASS |
| 79 | Phase 3 — Employees, Documents, Approvals, Reports | Resubmit Profile Correction | POST | 400 | 1 passed, 0 failed | PASS |
| 80 | Phase 3 — Employees, Documents, Approvals, Reports | Get Workforce Report | GET | 200 | 1 passed, 0 failed | PASS |
| 81 | Phase 3 — Employees, Documents, Approvals, Reports | List Audit Logs for Employee | GET | 200 | 1 passed, 0 failed | PASS |
| 82 | Phase 3 — Employees, Documents, Approvals, Reports | List Audit Logs (all) | GET | 200 | 1 passed, 0 failed | PASS |
| 83 | Phase 4 — Leave, Announcements & Notifications (HR_ADMIN) | List Leave Types | GET | 200 | 1 passed, 0 failed | PASS |
| 84 | Phase 4 — Leave, Announcements & Notifications (HR_ADMIN) | Create Leave Type | POST | 201 | 1 passed, 0 failed | PASS |
| 85 | Phase 4 — Leave, Announcements & Notifications (HR_ADMIN) | Update Leave Type | PATCH | 200 | 1 passed, 0 failed | PASS |
| 86 | Phase 4 — Leave, Announcements & Notifications (HR_ADMIN) | List Leave Policies | GET | 200 | 1 passed, 0 failed | PASS |
| 87 | Phase 4 — Leave, Announcements & Notifications (HR_ADMIN) | Create Leave Policy | POST | 201 | 1 passed, 0 failed | PASS |
| 88 | Phase 4 — Leave, Announcements & Notifications (HR_ADMIN) | Apply Policy to Employee | POST | 200 | 1 passed, 0 failed | PASS |
| 89 | Phase 4 — Leave, Announcements & Notifications (HR_ADMIN) | List Leave Allocations | GET | 200 | 1 passed, 0 failed | PASS |
| 90 | Phase 4 — Leave, Announcements & Notifications (HR_ADMIN) | Adjust Allocation | POST | 200 | 1 passed, 0 failed | PASS |
| 91 | Phase 4 — Leave, Announcements & Notifications (HR_ADMIN) | Allocation Ledger | GET | 200 | 1 passed, 0 failed | PASS |
| 92 | Phase 4 — Leave, Announcements & Notifications (HR_ADMIN) | List Leave Balances | GET | 200 | 1 passed, 0 failed | PASS |
| 93 | Phase 4 — Leave, Announcements & Notifications (HR_ADMIN) | List Leave Applications | GET | 200 | 1 passed, 0 failed | PASS |
| 94 | Phase 4 — Leave, Announcements & Notifications (HR_ADMIN) | Create Public Holiday | POST | 409 | 1 passed, 0 failed | PASS |
| 95 | Phase 4 — Leave, Announcements & Notifications (HR_ADMIN) | List Public Holidays | GET | 200 | 1 passed, 0 failed | PASS |
| 96 | Phase 4 — Leave, Announcements & Notifications (HR_ADMIN) | Create Blackout Period | POST | 201 | 1 passed, 0 failed | PASS |
| 97 | Phase 4 — Leave, Announcements & Notifications (HR_ADMIN) | List Blackout Periods | GET | 200 | 1 passed, 0 failed | PASS |
| 98 | Phase 4 — Leave, Announcements & Notifications (HR_ADMIN) | Deactivate Blackout Period | DELETE | 200 | 1 passed, 0 failed | PASS |
| 99 | Phase 4 — Leave, Announcements & Notifications (HR_ADMIN) | Get Leave Report | GET | 200 | 1 passed, 0 failed | PASS |
| 100 | Phase 4 — Leave, Announcements & Notifications (HR_ADMIN) | Get Leave Balance Report | GET | 200 | 1 passed, 0 failed | PASS |
| 101 | Phase 4 — Leave, Announcements & Notifications (HR_ADMIN) | Create Announcement (Draft) | POST | 201 | 1 passed, 0 failed | PASS |
| 102 | Phase 4 — Leave, Announcements & Notifications (HR_ADMIN) | List Announcements | GET | 200 | 1 passed, 0 failed | PASS |
| 103 | Phase 4 — Leave, Announcements & Notifications (HR_ADMIN) | Publish Announcement | POST | 200 | 1 passed, 0 failed | PASS |
| 104 | Phase 4 — Leave, Announcements & Notifications (HR_ADMIN) | Get Announcement | GET | 200 | 1 passed, 0 failed | PASS |
| 105 | Phase 4 — Leave, Announcements & Notifications (HR_ADMIN) | Update Announcement | PATCH | 200 | 1 passed, 0 failed | PASS |
| 106 | Phase 4 — Leave, Announcements & Notifications (HR_ADMIN) | Archive Announcement | POST | 200 | 1 passed, 0 failed | PASS |
| 107 | Phase 4 — Leave, Announcements & Notifications (HR_ADMIN) | List Notifications | GET | 200 | 1 passed, 0 failed | PASS |
| 108 | Phase 4 — Leave, Announcements & Notifications (HR_ADMIN) | Unread Notification Count | GET | 200 | 1 passed, 0 failed | PASS |
| 109 | Phase 4 — Leave, Announcements & Notifications (HR_ADMIN) | Read Notification | POST | 200 | 1 passed, 0 failed | PASS |
| 110 | Phase 4 — Leave, Announcements & Notifications (HR_ADMIN) | Dismiss Notification | POST | 200 | 1 passed, 0 failed | PASS |
| 111 | Phase 4 — Leave, Announcements & Notifications (HR_ADMIN) | Read All Notifications | POST | 200 | 1 passed, 0 failed | PASS |
| 112 | Phase 4 — Employee Portal (EMPLOYEE user linked to an employee) | Get CSRF Token (Employee) | GET | 200 | 1 passed, 0 failed | PASS |
| 113 | Phase 4 — Employee Portal (EMPLOYEE user linked to an employee) | Login (Employee) | POST | 200 | 1 passed, 0 failed | PASS |
| 114 | Phase 4 — Employee Portal (EMPLOYEE user linked to an employee) | Get Portal Profile | GET | 200 | 1 passed, 0 failed | PASS |
| 115 | Phase 4 — Employee Portal (EMPLOYEE user linked to an employee) | Portal Leave Balances | GET | 200 | 1 passed, 0 failed | PASS |
| 116 | Phase 4 — Employee Portal (EMPLOYEE user linked to an employee) | Portal Leave Applications | GET | 200 | 1 passed, 0 failed | PASS |
| 117 | Phase 4 — Employee Portal (EMPLOYEE user linked to an employee) | Submit Portal Leave Application | POST | 201 | 1 passed, 0 failed | PASS |
| 118 | Phase 4 — Employee Portal (EMPLOYEE user linked to an employee) | Get Portal Leave Application | GET | 200 | 1 passed, 0 failed | PASS |
| 119 | Phase 4 — Employee Portal (EMPLOYEE user linked to an employee) | Cancel Portal Leave Application | POST | 200 | 1 passed, 0 failed | PASS |
| 120 | Phase 4 — Employee Portal (EMPLOYEE user linked to an employee) | Portal Announcements | GET | 200 | 1 passed, 0 failed | PASS |
| 121 | Phase 4 — Employee Portal (EMPLOYEE user linked to an employee) | Portal Documents | GET | 200 | 1 passed, 0 failed | PASS |

## Notes

- The collection was updated so it can run in order: in Auth, Current User (Me) and Select Active Company now run after MFA Enable; Logout, a fresh CSRF token, a second Login and MFA Verify complete the sign-in; Forgot Password and Reset Password moved to the end of Users & Memberships, after Create User; Roles & Permissions runs before Users & Memberships so the EMPLOYEE role id is available; the portal folder now starts with its own employee sign-in.
- The Phase 4 HR folder runs as the admin (SYSTEM_ADMIN + HR_ADMIN). HR_ADMIN covers the HR routes and SYSTEM_ADMIN adds roles.manage for the Roles folder.
- The portal folder runs in a separate Newman run so the employee session is clean and the annual leave type id is available from the fixtures.
- The fixture users and the data created by the collection stay in the development database, as with the other test scripts.
- The run does not touch production data. It uses only the local Docker API at the address above.
