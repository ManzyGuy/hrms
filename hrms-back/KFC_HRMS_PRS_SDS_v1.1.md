# KINGDOM FIRST CAPITAL LIMITED
# EMPLOYEE & HR MANAGEMENT SYSTEM
## Product Requirements and Technical Design Specification

**Document type:** Product Requirements Specification (PRS) and Software Design Specification (SDS)  
**Project:** KFC Employee & HR Management System  
**Initial deployment organisation:** Kingdom First Capital Limited  
**Version:** 1.1 – Revised Design Draft  
**Status:** Development specification  
**Technology:** React, Express.js, MariaDB  
**Deployment model:** Self-hosted  

---

# DOCUMENT CONTROL

| Item | Description |
|---|---|
| Project name | Kingdom First Capital Limited – Employee & HR Management System |
| System abbreviation | KFC HRMS |
| Document version | 1.1 |
| Document status | Draft for technical implementation |
| Initial organisation | Kingdom First Capital Limited |
| Frontend | React |
| Backend | Express.js |
| Database | MariaDB |
| Deployment | Self-hosted |
| Initial target | Functional KFC prototype, extensible to multiple organisations |

## Revision history

| Version | Date | Author | Description |
|---|---|---|---|
| 0.1 | [date] | [author] | Initial product requirements and design specification |
| 0.2 | [date] | [author] | Expanded functional requirements and prototype design |
| 0.3 | [date] | [author] | Detailed database architecture and physical schema planning |
| 1.0 | [date] | [author] | Consolidated PRS and SDS |
| 1.1 | 14 December 2026 | [author] | Design review corrections. See Appendix A (change log) |

## Sign-off

Signature confirms acceptance of this version as the baseline for development, subject to the outstanding decisions in Section 22.

| Role | Name | Signature | Date |
|---|---|---|---|
| KFC project sponsor (Management) | | | |
| KFC Human Resources | | | |
| KFC Finance and Administration | | | |
| KFC Digital Operations and IT | | | |
| Development lead | | | |

---

# PART A: PRODUCT REQUIREMENTS SPECIFICATION

# 1. Introduction

## 1.1 Background

Kingdom First Capital Limited requires a centralised Employee and Human Resource Management System to support the management of its workforce and associated administrative processes.

The organisation currently operates with administrative processes that require better coordination, centralised records, improved visibility and more reliable access to employee information.

The proposed system will provide a digital platform for managing employee information, organisational structures, leave, attendance, payroll, employee lifecycle processes, documents and other HR operations.

The initial implementation will be developed around the operational requirements of Kingdom First Capital Limited. However, the underlying architecture will support additional organisations without requiring a complete redesign.

## 1.2 Product vision

To develop a modular, secure and extensible Human Resource Management System that centralises employee administration, automates HR workflows and improves organisational visibility through accessible digital tools.

## 1.3 Product objectives

The system aims to:

1. Centralise employee records and employment information.
2. Digitise employee onboarding and lifecycle management.
3. Improve the administration and tracking of leave applications.
4. Introduce digital attendance and working-time management.
5. Support integrated payroll processing.
6. Provide employees with a self-service portal.
7. Improve approval processes and accountability.
8. Provide management with reliable HR reports and workforce information.
9. Reduce dependence on fragmented spreadsheets and paper-based records.
10. Establish a reusable architecture capable of supporting multiple organisations.

## 1.4 Success criteria

The initial implementation will be considered successful when:

- Authorised HR users can create and maintain employee records.
- Organisational structures can be configured without changing application code.
- Employees can access their own authorised information.
- Employees can submit leave requests electronically.
- HR and authorised managers can review and process requests.
- Employee employment history is preserved.
- Documents can be securely uploaded and retrieved.
- User permissions prevent unauthorised access.
- Management can access accurate workforce information.
- The application operates reliably in the intended self-hosted environment.

---

# 2. Product scope

## 2.1 In scope

The HRMS will support the following functional areas:

| No. | Module | Scope |
|---|---|---|
| 1 | Employee Management | Employee profiles, personal details, contacts, bank details, documents and employment information |
| 2 | Organisation Management | Companies, branches, departments, designations, grades and reporting structures |
| 3 | Authentication and Access Control | User accounts, roles, permissions and company membership |
| 4 | Employee Self-Service | Employee portal, profile access, leave applications and document access |
| 5 | Onboarding | Employee onboarding templates, tasks and documentation |
| 6 | Employee Lifecycle | Probation, confirmation, promotion, transfer, contract renewal, resignation and termination |
| 7 | Leave Management | Leave types, policies, allocations, applications, approvals and balances |
| 8 | Attendance Management | Check-in/check-out, shifts, attendance records and corrections |
| 9 | Payroll Management | Salary structures, allowances, deductions, statutory calculations, payroll runs and payslips |
| 10 | Recruitment | Vacancy management, applications and recruitment processes |
| 11 | Performance Management | Performance reviews, objectives and assessments |
| 12 | Training and Development | Training programmes, participation and employee development |
| 13 | Compensation and Benefits | Employee compensation arrangements and benefits |
| 14 | Expense Management | Employee expense claims and approvals |
| 15 | Fleet Management | Organisation vehicle and fleet administration |
| 16 | Announcements and Notifications | Organisational notices and user notifications |
| 17 | Reports and Analytics | Workforce, attendance, leave and payroll reporting |

The initial working prototype covers authentication and access control, organisation setup, employee administration, documents, the employee portal, leave management, announcements and notifications, and basic reporting (workforce headcount, branch and department, directory filtering and leave reports). These are delivered in roadmap Phases 1 to 4. Onboarding and the wider employee lifecycle follow in Phase 5, then the remaining modules.

## 2.2 Out of scope for the initial prototype

The following are not prerequisites for the first working demonstration:

- Onboarding and employee lifecycle processing (Phase 5).
- Attendance (Phase 6) and payroll (Phase 7).
- Biometric attendance integrations.
- Advanced recruitment automation.
- Advanced performance analytics.
- External banking integrations.
- Automated payroll disbursement.
- Advanced accounting integrations.
- Mobile applications.
- External cloud document-storage integrations.

The architecture should not prevent these capabilities from being added later.

---

# 3. Stakeholders and user roles

## 3.1 Stakeholders

| Stakeholder | Interest |
|---|---|
| Management | Workforce visibility, reports and approvals |
| Human Resources | Employee records, leave, lifecycle and administration |
| Finance | Payroll, compensation and financial reporting |
| Operations | Workforce availability and operational staffing |
| Digital Operations and IT | Technical administration, support and system security |
| Employees | Access to personal records and self-service functions |
| System Administrator | Platform configuration and technical maintenance |

## 3.2 Proposed system roles

| Role | Primary responsibilities |
|---|---|
| System Administrator | Technical configuration and system administration |
| HR Administrator | Employee and HR administration |
| HR Viewer | Read-only access to authorised HR information |
| Management | Management-level reporting and authorised approvals |
| Line Manager | Review and approve assigned employee requests |
| Payroll Administrator | Payroll preparation and processing |
| Employee | Access personal information and submit requests |

Roles must be configurable. The system should not rely exclusively on hardcoded role names to determine access.

## 3.3 Access-control principles

- Apply role-based access control.
- Support permissions at module and action level.
- Enforce company membership.
- Restrict access to employee-specific information.
- Allow employees to view their own records.
- Require additional permissions for sensitive records.
- Record important user actions in audit logs.

---

# 4. Functional requirements

## 4.1 Authentication and access management

**FR-AUTH-001:** The system shall allow authorised users to sign in using registered credentials.

**FR-AUTH-002:** The system shall support password hashing and secure authentication.

**FR-AUTH-003:** The system shall support password reset and account recovery.

**FR-AUTH-004:** The system shall support role-based access control.

**FR-AUTH-005:** The system shall associate users with one or more organisations through company memberships.

**FR-AUTH-006:** The system shall allow authorised administrators to activate, deactivate and manage accounts.

**FR-AUTH-007:** The system shall maintain authentication and security-related audit records.

**FR-AUTH-008:** The system shall require multi-factor authentication for System Administrator, HR Administrator and Payroll Administrator accounts.

**FR-AUTH-009:** The system shall grant roles per company. A role held in one company shall confer no access in another.

## 4.2 Employee management

**FR-EMP-001:** HR users shall be able to create employee records.

**FR-EMP-002:** Employee records shall include personal and contact information.

**FR-EMP-003:** The system shall support emergency contacts and dependant information where required.

**FR-EMP-004:** The system shall maintain employee bank and payment information with restricted access.

**FR-EMP-005:** *Withdrawn in v1.1 (duplicate of FR-DOC-001). The identifier is not reused.*

**FR-EMP-006:** HR users shall be able to search and filter employee records.

**FR-EMP-007:** Employee numbers shall be unique within their respective companies.

**FR-EMP-008:** Employees shall be able to view authorised personal and employment information.

**FR-EMP-009:** Employees shall be able to request corrections to their personal records.

**FR-EMP-010:** Authorised HR users shall review and approve or reject correction requests.

## 4.3 Organisation management

**FR-ORG-001:** The system shall support multiple organisations.

**FR-ORG-002:** Each organisation shall maintain its own branches.

**FR-ORG-003:** The system shall support departments and designations.

**FR-ORG-004:** The system shall support employee grades and employment types.

**FR-ORG-005:** The system shall support configurable reporting relationships.

**FR-ORG-006:** Organisation records shall be managed through administrative interfaces.

**FR-ORG-007:** Organisational changes shall preserve relevant historical information.

## 4.4 Employee lifecycle management

**FR-LIFE-001:** The system shall support employee onboarding.

**FR-LIFE-002:** The system shall record probation periods.

**FR-LIFE-003:** The system shall support employee confirmation.

**FR-LIFE-004:** The system shall support promotions and transfers.

**FR-LIFE-005:** The system shall support contract renewals and employment changes.

**FR-LIFE-006:** The system shall support employee resignation and termination.

**FR-LIFE-007:** The system shall maintain historical employment records.

**FR-LIFE-008:** The system shall maintain lifecycle event records.

**FR-LIFE-009:** The system shall support exit interviews and exit documentation.

**FR-LIFE-010:** The system shall support re-employment in the same company by adding a new employment record to the existing employee record. A person employed by two companies has a separate employee record in each.

## 4.5 Leave management

**FR-LEAVE-001:** HR administrators shall configure leave types.

**FR-LEAVE-002:** The system shall support organisation-specific leave policies.

**FR-LEAVE-003:** Employees shall submit leave applications through the portal.

**FR-LEAVE-004:** Applications shall include leave type, start date, end date and duration.

**FR-LEAVE-005:** The system shall calculate requested leave duration according to configured rules.

**FR-LEAVE-006:** The system shall display applicable leave balances.

**FR-LEAVE-007:** Applications shall be routed through configured approval workflows.

**FR-LEAVE-008:** Authorised approvers shall approve or reject applications.

**FR-LEAVE-009:** The system shall retain approval history.

**FR-LEAVE-010:** The system shall record leave allocations, usage, adjustments and reversals.

**FR-LEAVE-011:** The system shall support supporting documents.

**FR-LEAVE-012:** The system shall support covering colleagues and line-manager routing where configured.

**FR-LEAVE-013:** The system shall place a hold on the balance when an application is submitted, so that concurrent applications cannot spend the same days.

## 4.6 Attendance management

**FR-ATT-001:** Employees shall be able to record attendance using supported digital methods.

**FR-ATT-002:** The system shall record check-in and check-out events.

**FR-ATT-003:** The system shall support shift definitions and assignments.

**FR-ATT-004:** The system shall generate daily attendance records.

**FR-ATT-005:** The system shall calculate working hours and configured attendance indicators.

**FR-ATT-006:** Authorised users shall review attendance corrections.

**FR-ATT-007:** Original attendance events shall be retained.

**FR-ATT-008:** The system shall support future biometric and location-based integrations.

## 4.7 Payroll management

**FR-PAY-001:** The system shall support salary structures.

**FR-PAY-002:** The system shall support earnings, allowances and deductions.

**FR-PAY-003:** The system shall maintain employee-specific salary assignments.

**FR-PAY-004:** The system shall support payroll periods.

**FR-PAY-005:** The system shall calculate employee gross and net pay.

**FR-PAY-006:** The system shall support configurable statutory calculations.

**FR-PAY-007:** The system shall support Malawi PAYE and applicable pension contributions.

**FR-PAY-008:** The system shall generate payroll summaries and payslips.

**FR-PAY-009:** Payroll runs shall support review and approval.

**FR-PAY-010:** Finalised payroll records shall be protected against unauthorised modification.

**FR-PAY-011:** Statutory rules shall be effective-dated and configurable.

## 4.8 Document management

**FR-DOC-001:** The system shall support employee document uploads.

**FR-DOC-002:** Documents shall be organised by category.

**FR-DOC-003:** Documents shall have controlled access permissions.

**FR-DOC-004:** Employees shall view only documents authorised for them.

**FR-DOC-005:** The system shall store file metadata and protected storage references.

**FR-DOC-006:** The system shall support secure document viewing and retrieval.

## 4.9 Announcements and notifications

**FR-COM-001:** Authorised users shall publish announcements.

**FR-COM-002:** Announcements shall support publication and expiry dates.

**FR-COM-003:** Announcements shall support audience targeting.

**FR-COM-004:** The system shall provide user notifications.

**FR-COM-005:** Users shall be able to view notification read status.

## 4.10 Reporting and analytics

**FR-REP-001:** The system shall provide workforce headcount reports.

**FR-REP-002:** The system shall provide branch and department reports.

**FR-REP-003:** The system shall provide employee directory filtering.

**FR-REP-004:** The system shall provide leave reports.

**FR-REP-005:** The system shall provide attendance reports.

**FR-REP-006:** The system shall provide payroll reports.

**FR-REP-007:** Reports shall respect user permissions and company boundaries.

---

# 5. Non-functional requirements

Numeric targets below are proposed defaults. KFC must confirm them before they are used as acceptance criteria.

## 5.1 Security

| ID | Requirement |
|---|---|
| NFR-SEC-001 | Passwords shall be hashed with Argon2id. |
| NFR-SEC-002 | Passwords shall be at least 12 characters, allow at least 64, and be checked against a list of common and breached passwords. No forced periodic change unless compromise is suspected. |
| NFR-SEC-003 | Sign-in shall be throttled, and locked for 15 minutes after 5 consecutive failures. |
| NFR-SEC-004 | Sessions shall expire after 30 minutes of inactivity (15 minutes for System, HR and Payroll Administrators) and after 12 hours in any case. |
| NFR-SEC-005 | All protected API endpoints shall enforce authentication, authorisation and company scope on the server. |
| NFR-SEC-006 | Documents shall not be publicly accessible. |
| NFR-SEC-007 | Production traffic shall use HTTPS only. |
| NFR-SEC-008 | Secrets and encryption keys shall be stored outside source control and outside the database. |
| NFR-SEC-009 | National ID and bank account numbers shall be encrypted at application level (Section 15.2). |

## 5.2 Performance

Targets apply at 1,000 employee records and 100 concurrent users.

| ID | Requirement |
|---|---|
| NFR-PERF-001 | 95% of read API requests shall complete within 500 ms at the server. |
| NFR-PERF-002 | 95% of write API requests shall complete within 1 second. |
| NFR-PERF-003 | 95% of page loads shall be usable within 3 seconds on a 5 Mbps connection. |
| NFR-PERF-004 | Lists shall be paginated (default 25, maximum 100 rows) and use indexed search and filtering. |
| NFR-PERF-005 | Reports that take longer than 10 seconds shall run as background jobs. |

## 5.3 Availability and reliability

| ID | Requirement |
|---|---|
| NFR-AVL-001 | Availability shall be at least 99% during KFC business hours, excluding planned maintenance. |
| NFR-AVL-002 | Recovery point objective (RPO): no more than 24 hours of data loss. |
| NFR-AVL-003 | Recovery time objective (RTO): service restored within 8 hours. |
| NFR-AVL-004 | The database and document storage shall be backed up daily, encrypted, with one copy off the server. |
| NFR-AVL-005 | A full restore shall be tested before go-live and every quarter afterwards. |

## 5.4 Maintainability

| ID | Requirement |
|---|---|
| NFR-MNT-001 | Backend and frontend shall use modular structures. |
| NFR-MNT-002 | All schema changes shall be made through version-controlled migrations. |
| NFR-MNT-003 | Business rules shall be separated from HTTP controllers. |

## 5.5 Scalability

| ID | Requirement |
|---|---|
| NFR-SCL-001 | Adding a company, branch or role shall require no code change. |

## 5.6 Usability

| ID | Requirement |
|---|---|
| NFR-USE-001 | Screens shall work from 360 px width upwards, with 390 px and 1280 px as design references. |
| NFR-USE-002 | The interface shall meet WCAG 2.1 level AA. |

## 5.7 Auditability

| ID | Requirement |
|---|---|
| NFR-AUD-001 | Important changes to employee information, payroll, attendance, leave and approval decisions shall be traceable. |
| NFR-AUD-002 | Audit records shall be append-only, enforced by database privileges. |

## 5.8 Data protection

These requirements reference Malawi's Data Protection Act, 2024, reported as in force from 3 June 2024, with the Malawi Communications Regulatory Authority (MACRA) designated as the data protection authority. **The obligations below are a working summary from secondary sources and must be confirmed by a legal adviser against the Act and current regulations.**

| ID | Requirement |
|---|---|
| NFR-DP-001 | KFC's processing shall comply with the Data Protection Act, 2024 and its regulations. |
| NFR-DP-002 | A lawful basis and purpose shall be recorded for each category of personal data, and only necessary data collected. |
| NFR-DP-003 | Employees shall receive a privacy notice and be able to request access, correction and, where the law permits, deletion. |
| NFR-DP-004 | A breach procedure shall support notifying the authority within the statutory period (reported as 72 hours). |
| NFR-DP-005 | A record of processing activities shall be maintained. |
| NFR-DP-006 | Before go-live, KFC shall determine whether it must register as a controller or processor of significant importance, appoint a data protection officer, or complete an impact assessment. |
| NFR-DP-007 | Any storage or backup outside Malawi shall be assessed against the Act's cross-border transfer rules. |

---

# 6. Business rules and assumptions

1. Each employee record belongs to exactly one company through `employees.company_id`, which is authoritative. Employment records are episodes within that company and must carry the same `company_id`.
2. Employee numbers are unique within a company.
3. An employee may have multiple employment episodes over time.
4. An employee may have historical organisational assignments.
5. An employee may have a user account, but the existence of an employee record does not automatically require a login account.
6. A user may have access to multiple companies through explicitly granted memberships.
7. Leave balances must be traceable to allocations and transactions.
8. Approval decisions must be recorded.
9. Finalised payroll must not be silently overwritten.
10. Historical records should be retained according to approved retention policies.
11. Statutory payroll rules must be configurable and effective-dated.
12. Company-specific policies must not be hardcoded.

The exact leave entitlements, payroll rules, statutory rates, employment policies and retention periods require formal organisational confirmation.

---

# PART B: SOFTWARE DESIGN SPECIFICATION

# 7. System architecture

## 7.1 Architecture overview

The application will use a modular monolithic architecture.

The React frontend communicates with the Express.js backend through REST APIs. The backend communicates with MariaDB using a dedicated database access layer.

Documents are stored in protected local/server storage, with metadata maintained in MariaDB.

## 7.2 Technology stack

| Layer | Technology |
|---|---|
| Frontend | React |
| Frontend build tool | Vite |
| Backend | Node.js and Express.js |
| Database | MariaDB 10.11 LTS or later |
| Database driver | `mysql2` (Knex `client: 'mysql2'`), used throughout |
| Query builder and migrations | Knex.js |
| API style | REST |
| Authentication | Server-side sessions in httpOnly, Secure cookies, with CSRF protection |
| File storage | Protected local/server filesystem |
| Version control | Git and GitHub |
| Deployment | Self-hosted server |

Authentication uses server-side sessions stored in `user_sessions` (Section 15.1). Deployment configuration must be specified before production implementation.

Knex has no built-in MariaDB client; its documentation directs MariaDB users to a MySQL driver. The MariaDB Node.js Connector is therefore not used. CHECK constraints are only enforced from MariaDB 10.2.1, and the 10.11 minimum is comfortably above that. Test migrations against the exact production version.

## 7.3 Architecture diagram

```mermaid
flowchart TB
    U[Employees and Administrators]
    FE[React Frontend]
    API[Express.js REST API]
    AUTH[Authentication and Authorisation]
    MOD[Modular Business Services]
    DB[(MariaDB)]
    FILES[Protected Local File Storage]
    AUDIT[Audit Logging]

    U --> FE
    FE --> API
    API --> AUTH
    AUTH --> MOD
    MOD --> DB
    MOD --> FILES
    MOD --> AUDIT
    AUDIT --> DB
```

## 7.4 Backend modules

Recommended backend modules:

```text
src/
├── config/
├── database/
│   ├── migrations/
│   └── seeders/
├── middleware/
├── modules/
│   ├── auth/
│   ├── users/
│   ├── organisation/
│   ├── employees/
│   ├── lifecycle/
│   ├── onboarding/
│   ├── documents/
│   ├── leave/
│   ├── attendance/
│   ├── payroll/
│   ├── approvals/
│   ├── announcements/
│   ├── notifications/
│   └── reports/
├── services/
├── utils/
├── validators/
├── app.js
└── server.js
```

Each module should contain relevant controllers, routes, services, validators and data-access logic.

## 7.5 Frontend modules

Recommended frontend structure:

```text
src/
├── app/
│   ├── App.jsx
│   ├── routes.jsx
│   └── providers/
├── components/
│   ├── layout/
│   ├── forms/
│   ├── tables/
│   ├── modals/
│   └── shared/
├── features/
│   ├── authentication/
│   ├── dashboard/
│   ├── employees/
│   ├── organisation/
│   ├── leave/
│   ├── attendance/
│   ├── payroll/
│   ├── documents/
│   ├── announcements/
│   └── reports/
├── hooks/
├── services/
├── context/
├── utils/
├── styles/
└── main.jsx
```

React Context or providers may be used for authentication, company context, permissions and other genuinely shared state.

---

# 8. User interface and experience design

## 8.1 Design system

The prototype is anchored in the **Kingdom First Capital Design System**.

The existing visual design should be preserved as the reference for implementation. Development should not introduce unnecessary redesigns.

### Colour palette

| Design token | Purpose |
|---|---|
| Royal Purple | Primary actions, active navigation and brand highlights |
| Capital Gold | Key metrics, role indicators and subtle accents |
| White | Cards and primary surfaces |
| Soft Lavender | Main page canvas |
| Outline Variant | Subtle borders and separators |
| Success | Positive status indicators |
| Warning | Pending or attention-required status |
| Error | Rejected or failed status |

Semantic status containers must be accompanied by text labels. Colour alone must not communicate status.

### Typography

| Font | Usage |
|---|---|
| Afacad Flux | Display headings and prominent figures |
| Instrument Sans | Body text, navigation and forms |
| Source Code Pro | Employee identifiers, branch codes and dates |

Employee identifiers should use tabular numerals where supported.

### Spacing and surfaces

- Use a 4px/8px spacing rhythm.
- Use corner radii between 8px and 16px for cards and controls.
- Use fully rounded status pills and avatars.
- Prefer tonal layering over heavy shadows.
- Maintain consistent visual hierarchy.

## 8.2 Responsive application shell

### Desktop layout – 1280px reference

- Persistent 256px left sidebar.
- Company logo and brand identity.
- Role badge.
- Navigation links.
- Signed-in user footer.
- Main content maximum width of approximately 1120px.

### Mobile layout – 390px reference

- Sticky top application bar.
- Brand mark.
- Notifications trigger.
- User avatar.
- Single-column fluid cards.
- Fixed five-item bottom navigation.

## 8.3 Prototype screen inventory

The prototype contains 10 logical screens, each with desktop and mobile variants, resulting in 20 screen variants.

### Authentication

| Screen | Description |
|---|---|
| Staff Portal Sign In – Desktop | Centred single-card authentication |
| Staff Portal Sign In – Mobile | Responsive sign-in interface |

Features include password visibility controls and HR account-activation assistance.

### Employee Portal

| Screen | Description |
|---|---|
| Home | Leave balances, shortcuts, requests and announcements |
| Time Off Request Form | Leave application and live duration calculations. Opens as a modal from Home on desktop and full screen on mobile |
| My Documents | Searchable and categorised documents |
| Announcements | Audience filters and publication information |
| My Profile | Read-only employee record and correction requests |

The Apply for Leave action on Home opens the Time Off Request Form. It is one component, not a second form.

The form should support:

- Leave type selection.
- Date range selection.
- Full-day and half-day options.
- Live balance calculation.
- Covering colleague.
- Line-manager routing.
- Supporting document upload.

### HR Administration

| Screen | Description |
|---|---|
| Dashboard | Workforce metrics and pending HR actions |
| Employee Directory | Search, branch filters and account status |
| Organisation Setup | Branches, departments and designations |
| Leave and Reports | Leave policies and operational reports |

The HR dashboard should include:

- Workforce metrics.
- Pending HR actions.
- Approve, reject and verify actions.
- Branch headcount.
- Employee register.
- Add Employee modal.

The 20 prototype variants do not yet include multi-factor enrolment and challenge, password reset, or a line-manager approval queue. These need designs before Phase 4 is complete.

The employee directory should support account status management, including Active, On Leave and Inactive.

Organisation Setup should provide separate tabs for branches, departments and designations.

## 8.4 Interaction requirements

All prototype screens should support the interactions relevant to their functionality:

- Live search.
- Category filters.
- Modal interactions.
- Form validation.
- Calculated values.
- Status changes.
- Approval actions.
- Responsive navigation.

Prototype interactions must eventually be connected to real backend operations. Demonstration-only state changes must not be mistaken for persisted transactions.

---

# 9. Database design specification

## 9.1 Database architecture

**Database name:** `kfc_hrms`

```sql
CREATE DATABASE kfc_hrms
CHARACTER SET utf8mb4
COLLATE utf8mb4_unicode_ci;
```

The database will use a relational structure with InnoDB tables.

The database should support multiple companies within one installation.

KFC will be the initial company record.

## 9.2 Confirmed database design decisions

| Design area | Decision |
|---|---|
| Employment records | Separate employment episodes |
| User and employee identity | Separate tables linked together |
| Employee number | Unique within each company |
| Approval workflows | Configurable |
| Document storage | Protected local/server storage |
| Database | MariaDB |
| Storage engine | InnoDB |
| Character encoding | utf8mb4 |

## 9.3 Database naming conventions

| Item | Convention |
|---|---|
| Tables | Plural snake_case |
| Columns | snake_case |
| Primary key | `id` |
| Foreign keys | `referenced_table_id` |
| Creation timestamp | `created_at` |
| Modification timestamp | `updated_at` |
| Boolean field | `is_active` |
| Status field | `status` |

Recommended types:

- `BIGINT UNSIGNED` for internal identifiers.
- `CHAR(36)` for UUID public identifiers.
- `VARCHAR` for variable-length text.
- `DATE` for calendar dates.
- `DATETIME` for event timestamps.
- `DECIMAL(15,2)` for monetary values.
- `BOOLEAN`/`TINYINT(1)` for Boolean values.

### Time handling

- Event timestamps are stored as `DATETIME` in UTC and presented in `Africa/Blantyre`. Database sessions use `time_zone = '+00:00'`.
- Attendance work dates, leave dates, holidays and effective dates are `DATE` values meaning calendar days in `Africa/Blantyre`. They are never derived from the UTC date of a timestamp. For example, an event at 00:30 local time is 22:30 UTC on the previous day.
- A shift that crosses midnight belongs to the work date on which it started.
- The driver must return `DATE` columns as strings (`dateStrings: ['DATE']`) and treat `DATETIME` as UTC (`timezone: 'Z'`), so that JavaScript date conversion cannot shift a day.

### Effective-date convention

`effective_from` and `effective_to` are both inclusive. A `NULL` `effective_to` means open-ended.

### Identifiers

Numeric `id` values are internal. Every table exposed through the API also has `public_id CHAR(36) NOT NULL UNIQUE`, and APIs and URLs use only `public_id`.

---

# 10. Database domains and physical table inventory

## 10.1 Organisation management

| Table | Main purpose |
|---|---|
| `companies` | Organisation records |
| `branches` | Company branches |
| `departments` | Organisational departments |
| `designations` | Job titles and positions |
| `employment_types` | Permanent, contract and temporary employment types |
| `grades` | Employee grades |
| `work_locations` | Additional work locations |
| `company_settings` | Company-specific settings |

Relationships:

- One company has many branches.
- One company has many departments.
- One company has many designations.
- One company has many employment types and grades.
- Branches may host departments.
- Departments may be associated with designations.

Department-to-branch association should allow company-wide departments that are not restricted to a single branch.

## 10.2 Identity and access management

| Table | Main purpose |
|---|---|
| `users` | Authentication identities |
| `company_memberships` | User access to companies |
| `roles` | Company-scoped roles |
| `permissions` | Individual permissions |
| `membership_roles` | Roles held by a company membership |
| `role_permissions` | Role-to-permission relationships |
| `password_reset_tokens` | Password recovery |
| `user_sessions` | Session management |
| `user_mfa_factors` | Enrolled MFA factors (secrets encrypted) |
| `user_mfa_recovery_codes` | Hashed one-time recovery codes |

An employee can exist without a user account. A user can also have access without being an employee.

A user may belong to multiple companies through `company_memberships`, which is unique on `(user_id, company_id)` and on `(company_id, id)`. Roles attach to the membership through `membership_roles`, never directly to the user. Each role belongs to one company, and composite foreign keys ensure a membership can only receive roles from its own company. Standard roles are seeded into each new company.

Platform administration is a separate flag, `users.is_platform_admin`. It permits technical configuration only and grants no access to HR or payroll data.

Company membership and permission checks must be performed by the backend for every relevant request.

## 10.3 Employee management

| Table | Main purpose |
|---|---|
| `employees` | A person's stable identity within one company |
| `employee_accounts` | Employee-to-user relationship |
| `employee_contacts` | Phone numbers and email addresses |
| `employee_addresses` | Residential and postal addresses |
| `emergency_contacts` | Emergency contacts |
| `employee_bank_accounts` | Banking information |
| `employment_records` | Employment episodes and contracts |
| `employee_assignments` | Historical organisational assignments |
| `employee_dependants` | Dependants |
| `employee_qualifications` | Academic and professional qualifications |
| `employee_experiences` | Previous work experience |
| `profile_correction_requests` | Employee-requested record corrections |

### Employees table

Proposed columns:

| Column | Type | Description |
|---|---|---|
| `id` | BIGINT UNSIGNED | Primary key |
| `public_id` | CHAR(36) | Public UUID |
| `company_id` | BIGINT UNSIGNED | Owning company (authoritative) |
| `employee_number` | VARCHAR(30) | Company-specific employee number |
| `first_name` | VARCHAR(100) | First name |
| `middle_name` | VARCHAR(100) | Optional middle name |
| `last_name` | VARCHAR(100) | Surname |
| `date_of_birth` | DATE | Date of birth |
| `gender` | VARCHAR(30) | Configurable value |
| `national_id_encrypted` | VARBINARY(512) | Encrypted national ID |
| `national_id_hash` | BINARY(32) | Keyed hash for exact-match lookup |
| `national_id_key_version` | SMALLINT UNSIGNED | Encryption key version |
| `marital_status` | VARCHAR(30) | Optional |
| `nationality` | VARCHAR(100) | Nationality |
| `profile_photo_id` | BIGINT UNSIGNED | Optional document reference; foreign key added in migration 004 |
| `created_at` | DATETIME | Creation timestamp |
| `updated_at` | DATETIME | Modification timestamp |

Required constraints:

- Primary key on `id`.
- Unique `public_id`.
- Foreign key to `companies`.
- Unique `(company_id, employee_number)`.
- Unique `(company_id, id)`, as the target for composite foreign keys.
- Unique `(company_id, national_id_hash)`.

A person who works for two companies has two `employees` rows. The system does not merge them or share data between them. A single user login may link to both through `employee_accounts`, which is unique on `employee_id` and on `(user_id, company_id)`.

Employee numbers may follow a format such as `KFC-EMP-000001`. The generation mechanism should be company-configurable.

### Employment records

The `employment_records` table represents an employment episode or contract relationship.

Proposed fields:

- `id`
- `company_id`
- `employee_id`
- `employment_type_id`
- `start_date`
- `end_date`
- `probation_start_date`
- `probation_end_date`
- `confirmation_date`
- `contract_reference`
- `employment_status`
- `created_at`
- `updated_at`

An employee who leaves and later rejoins the same company retains their employee identity but receives a separate employment record.

This preserves the history of separate employment episodes.

### Employee assignments

The `employee_assignments` table stores effective-dated organisational assignments.

Proposed fields:

- `id`
- `company_id`
- `employee_id`
- `employment_record_id`
- `branch_id`
- `department_id`
- `designation_id`
- `grade_id`
- `reports_to_employee_id`
- `is_primary`
- `effective_from`
- `effective_to`
- `assignment_status`
- `change_reason`
- `created_at`
- `updated_at`

Example:

| Employee | Branch | Department | Designation | Effective period |
|---|---|---|---|---|
| KFC-EMP-0001 | Blantyre | Digital Operations and IT | ICT Officer | Jan–Jun 2026 |
| KFC-EMP-0001 | Lilongwe | Digital Operations and IT | Senior ICT Officer | Jul 2026 onwards |

Historical assignments must remain available after transfers and promotions.

`reports_to_employee_id` points to the manager as a person, so the reporting line survives the manager's own transfer or promotion. It must reference an employee in the same company, must not be the employee themselves, and must not create a reporting loop.

`is_primary` marks the main assignment. Primary assignments in the same employment episode must not overlap.

### Overlap prevention

MariaDB has no exclusion constraints, so overlap rules are enforced inside a transaction:

1. Lock the parent row first (`SELECT … FOR UPDATE` on the employment record).
2. Query for overlapping rows, also with `FOR UPDATE`: `new_from <= COALESCE(effective_to, '9999-12-31') AND COALESCE(new_to, '9999-12-31') >= effective_from`.
3. Reject on any match; otherwise write and commit.

All writes to these tables must go through this path. The same pattern applies to other effective-dated records (shift and salary assignments, statutory configurations).

## 10.4 Employee lifecycle

| Table | Main purpose |
|---|---|
| `employee_lifecycle_events` | Historical lifecycle events |
| `employee_onboarding` | Onboarding records |
| `onboarding_templates` | Reusable onboarding templates |
| `onboarding_tasks` | Task definitions |
| `employee_onboarding_tasks` | Employee task completion |
| `probation_reviews` | Probation assessments |
| `employment_changes` | Approved employment changes |
| `employee_exit_records` | Exit and separation records |
| `exit_interviews` | Exit interviews |

Lifecycle event types include hiring, onboarding, probation, confirmation, promotion, transfer, contract renewal, suspension, resignation, termination and retirement.

Lifecycle events should reference the relevant employee and employment record, effective date, actor and approval information.

## 10.5 Leave management

| Table | Main purpose |
|---|---|
| `leave_types` | Leave categories |
| `leave_policies` | Company leave policies |
| `leave_policy_entitlements` | Entitlement configurations |
| `employee_leave_allocations` | Employee leave allocations |
| `leave_applications` | Leave requests |
| `leave_transactions` | Leave balance movements (source of truth) |
| `leave_balances` | Cached balance per employee, leave type and leave period |
| `public_holidays` | Holiday calendar |
| `leave_blackout_periods` | Restricted leave periods |

Leave approvals use the generic approval engine (Section 12). There is no leave-specific approval table.

`leave_transactions` is the append-only source of truth. `leave_balances` is a cache updated in the same database transaction as the ledger, and checked against it nightly by a scheduled job.

| Transaction type | Effect on available balance |
|---|---|
| `allocation`, `accrual`, `carry_forward` | Adds |
| `hold` | Subtracts when an application is submitted |
| `hold_release` | Restores on approval, rejection, return or withdrawal |
| `usage` | Subtracts on approval (posted with the matching `hold_release`) |
| `reversal` | Offsets an earlier transaction |
| `adjustment` | Adds or subtracts, with a reason |
| `expiry`, `encashment` | Subtracts |

Amounts are signed `DECIMAL(6,2)` days, and available leave is their sum.

To submit an application, in one transaction: lock the employee row, then the balance row (`SELECT … FOR UPDATE`, always in this order); check for overlapping pending or approved applications; check the available balance (negative balances only where policy allows); insert the application, the `hold` transaction and the approval instance; update the cache. A unique `idempotency_key` per transaction prevents double posting. Retry the whole transaction on deadlock.

The system must distinguish allocated, accrued, pending, approved, taken and available leave.

The precise rules for accrual, carry-forward, half-days, public holidays, weekends and encashment must be configurable and confirmed by KFC.

## 10.6 Attendance management

| Table | Main purpose |
|---|---|
| `shifts` | Shift definitions |
| `employee_shift_assignments` | Employee shift allocations |
| `attendance_events` | Original check-in/check-out events |
| `attendance_records` | Daily interpreted attendance |
| `attendance_corrections` | Authorised corrections |
| `attendance_devices` | Registered devices |
| `attendance_rules` | Configurable attendance policies |

Original attendance events should be retained.

Daily attendance records should be derived from those events and applicable rules.

Corrections must preserve the original information and record the requester, approver and reason.

## 10.7 Payroll management

| Table | Main purpose |
|---|---|
| `salary_structures` | Salary structure definitions |
| `salary_components` | Earnings and deduction definitions |
| `salary_structure_components` | Components within salary structures |
| `employee_salary_assignments` | Employee salary arrangements |
| `payroll_periods` | Payroll periods |
| `payroll_runs` | Payroll processing batches |
| `payroll_entries` | Employee payroll results |
| `payroll_entry_components` | Individual payroll amounts |
| `statutory_configurations` | Tax and statutory rules |
| `payslips` | Generated payslip records |
| `payroll_adjustments` | Approved payroll adjustments |

Payroll processing should follow:

1. Create payroll period.
2. Identify eligible employees.
3. Retrieve effective salary assignments.
4. Retrieve applicable earnings and deductions.
5. Apply statutory calculations.
6. Calculate gross and net pay.
7. Validate results.
8. Submit for approval.
9. Approve and finalise.
10. Generate payslips.

Finalised payroll is protected in the database as well as in application logic:

- Triggers reject `INSERT`, `UPDATE` and `DELETE` on `payroll_entries` and `payroll_entry_components` belonging to a finalised run.
- Triggers reject `UPDATE` and `DELETE` on a finalised `payroll_runs` row.
- Payroll foreign keys use `ON DELETE RESTRICT` and `ON UPDATE RESTRICT`, because MariaDB triggers do not fire on cascaded changes.
- The application database user has no `DROP`, `ALTER` or `TRIGGER` privilege. Migrations run under a separate account.
- Corrections are recorded in `payroll_adjustments` and applied in a later run.

Malawi PAYE and pension rules must be verified against applicable requirements and configured with effective dates.

## 10.8 Documents and communication

| Table | Main purpose |
|---|---|
| `document_categories` | Document categories |
| `documents` | Document and upload metadata |
| `employee_documents` | Employee-document relationships |
| `announcements` | Organisational announcements |
| `announcement_audiences` | Announcement audiences |
| `notifications` | User notifications |
| `notification_reads` | Read status |

The actual document files will be stored on protected local/server storage.

MariaDB will store metadata such as:

- Document identifier.
- Original filename.
- Generated storage key.
- MIME type.
- File size.
- Checksum.
- Uploading user.
- Company association.
- Access classification.
- Upload and scan status.
- Creation timestamp.

Storage paths must not be accepted directly from untrusted user input.

## 10.9 Shared infrastructure

| Table | Main purpose |
|---|---|
| `audit_logs` | User action history |
| `system_settings` | Global application settings |
| `approval_workflows` | Workflow definitions |
| `approval_workflow_steps` | Workflow stages |
| `approval_instances` | Workflow executions |
| `approval_tasks` | Pending approver tasks |
| `approval_delegations` | Delegations |
| `approval_actions` | Recorded decisions |
| `scheduled_jobs` | Scheduled background tasks |

---

# 11. Database entity relationships

## 11.1 Organisation and employee relationships

```mermaid
erDiagram
    COMPANIES ||--o{ BRANCHES : has
    COMPANIES ||--o{ DEPARTMENTS : has
    COMPANIES ||--o{ DESIGNATIONS : defines
    COMPANIES ||--o{ EMPLOYEES : employs

    BRANCHES ||--o{ EMPLOYEE_ASSIGNMENTS : locates
    DEPARTMENTS ||--o{ EMPLOYEE_ASSIGNMENTS : assigns
    DESIGNATIONS ||--o{ EMPLOYEE_ASSIGNMENTS : defines

    EMPLOYEES ||--o{ EMPLOYMENT_RECORDS : has
    EMPLOYEES ||--o{ EMPLOYEE_ASSIGNMENTS : receives
    EMPLOYEES |o--o{ EMPLOYEE_ASSIGNMENTS : manages
    EMPLOYMENT_RECORDS ||--o{ EMPLOYEE_ASSIGNMENTS : contains
    EMPLOYEES ||--o{ EMPLOYEE_LIFECYCLE_EVENTS : experiences
```

## 11.2 Identity and access relationships

```mermaid
erDiagram
    USERS ||--o{ COMPANY_MEMBERSHIPS : accesses
    COMPANIES ||--o{ COMPANY_MEMBERSHIPS : grants
    EMPLOYEES ||--o| EMPLOYEE_ACCOUNTS : linked
    USERS ||--o{ EMPLOYEE_ACCOUNTS : represents

    COMPANY_MEMBERSHIPS ||--o{ MEMBERSHIP_ROLES : holds
    ROLES ||--o{ MEMBERSHIP_ROLES : assigned
    COMPANIES ||--o{ ROLES : defines
    ROLES ||--o{ ROLE_PERMISSIONS : grants
    PERMISSIONS ||--o{ ROLE_PERMISSIONS : defines
```

## 11.3 Leave relationships

```mermaid
erDiagram
    EMPLOYEES ||--o{ LEAVE_APPLICATIONS : submits
    LEAVE_TYPES ||--o{ LEAVE_APPLICATIONS : categorises
    LEAVE_APPLICATIONS ||--o{ APPROVAL_INSTANCES : routed_by
    APPROVAL_INSTANCES ||--o{ APPROVAL_ACTIONS : records
    EMPLOYEES ||--o{ LEAVE_BALANCES : holds
    EMPLOYEES ||--o{ EMPLOYEE_LEAVE_ALLOCATIONS : receives
    EMPLOYEES ||--o{ LEAVE_TRANSACTIONS : accumulates
    LEAVE_POLICIES ||--o{ LEAVE_POLICY_ENTITLEMENTS : defines
```

## 11.4 Payroll relationships

```mermaid
erDiagram
    EMPLOYEES ||--o{ EMPLOYEE_SALARY_ASSIGNMENTS : receives
    SALARY_STRUCTURES ||--o{ EMPLOYEE_SALARY_ASSIGNMENTS : defines
    PAYROLL_PERIODS ||--o{ PAYROLL_RUNS : contains
    PAYROLL_RUNS ||--o{ PAYROLL_ENTRIES : produces
    EMPLOYEES ||--o{ PAYROLL_ENTRIES : receives
    PAYROLL_ENTRIES ||--o{ PAYROLL_ENTRY_COMPONENTS : contains
    SALARY_COMPONENTS ||--o{ PAYROLL_ENTRY_COMPONENTS : identifies
```

## 11.5 Database integrity requirements

The physical database should enforce:

- Primary-key constraints.
- Foreign-key constraints.
- Unique company codes.
- Unique employee numbers per company.
- Unique branch codes per company.
- Valid date ranges.
- Required fields through `NOT NULL`.
- Suitable indexes on foreign keys and commonly searched fields.
- Appropriate checks for numeric values and statuses.

Cross-company relationships must be validated. Where appropriate, composite foreign keys should be used to enforce company ownership at database level.

The application must also enforce rules that cannot be represented adequately by ordinary foreign keys, including non-overlapping assignment periods and approval authority.

---

# 12. Configurable approval workflow design

The HRMS should provide a reusable approval engine.

## 12.1 Core tables

| Table | Purpose |
|---|---|
| `approval_workflows` | Workflow definition |
| `approval_workflow_steps` | Ordered approval stages |
| `approval_instances` | Individual workflow execution |
| `approval_tasks` | Resolved approver, due date and status for each stage |
| `approval_delegations` | Time-limited delegation of approval authority |
| `approval_actions` | Decisions and comments |

## 12.2 Workflow capabilities

The workflow engine should support:

- Company-specific workflows.
- Process-specific workflows.
- Multiple approval stages.
- Configurable approver roles.
- Manager-based approval routing.
- Approval delegation, subject to policy.
- Approval comments.
- Rejection and return-for-correction actions.
- Workflow activation and deactivation.
- Historical workflow versions.

Example leave workflow:

```mermaid
flowchart TD
    A[Employee submits request]
    B[Line Manager review]
    C{Decision}
    D[HR review]
    E{HR decision}
    F[Approved]
    G[Rejected]
    H[Returned for correction]

    A --> B
    B --> C
    C -->|Reject| G
    C -->|Return| H
    C -->|Approve| D
    D --> E
    E -->|Approve| F
    E -->|Reject| G
    E -->|Return| H
    H -->|Edit and resubmit| A
```

A return releases the leave hold. Resubmission places a new hold and starts a new approval instance from the first stage, keeping the earlier history.

## 12.3 Approval edge cases

| Case | Rule |
|---|---|
| Self-approval | Never allowed, including through delegation. Route to the approver's own manager, or to another HR Administrator or Management. |
| No line manager | Route to the company's configured fallback role (default HR Administrator) and flag the missing reporting line. |
| Approver has left or is inactive | Reassign pending tasks to the employee's current manager, or the fallback role. Run on deactivation and checked daily. |
| Manager changes while a request is pending | Reassign the pending task to the new manager. Completed actions are unchanged. |
| No response (proposed default) | Remind after 3 working days; escalate to the next level after 5. Never approve automatically. |
| No eligible approver | Keep the request pending, mark it blocked and notify HR. |

Approval decisions must be stored as immutable historical actions. A workflow definition changing later must not rewrite previously completed approval history.

---

# 13. Local document storage architecture

The initial deployment will use protected local/server file storage.

Recommended structure:

```text
storage/
├── documents/
│   ├── company/
│   │   └── {company_id}/
│   │       ├── employees/
│   │       ├── contracts/
│   │       ├── policies/
│   │       └── payroll/
├── temporary/
└── quarantine/
```

Implementation requirements:

1. Storage must be outside the public web root.
2. Files should receive generated storage names.
3. Original filenames should be metadata only.
4. MIME types and file signatures should be validated.
5. File-size limits should be enforced.
6. Uploads should be scanned where suitable tools are available.
7. Download access must be checked by the backend.
8. Sensitive documents should have stricter permissions.
9. Backups must include both the database and document storage.
10. Storage references must not expose server filesystem paths.

---

# 14. API design specification

## 14.1 API conventions

The backend will expose versioned REST endpoints.

Example base path:

```text
/api/v1
```

All resource identifiers in paths, query strings, request bodies and responses are `public_id` UUIDs. Numeric database IDs are never exposed. UUIDs reduce enumeration but are not access control: every request still checks permission and company scope.

State-changing requests require a valid CSRF token.

Use consistent HTTP methods:

| Method | Purpose |
|---|---|
| GET | Retrieve resources |
| POST | Create resources or execute actions |
| PUT | Replace resources |
| PATCH | Partially update resources |
| DELETE | Remove resources where permitted |

## 14.2 Proposed endpoint groups

| Module | Example endpoints |
|---|---|
| Authentication | `/auth/login`, `/auth/logout`, `/auth/me` |
| Companies | `/companies` |
| Branches | `/branches` |
| Departments | `/departments` |
| Employees | `/employees` |
| Employment | `/employees/:publicId/employment-records` |
| Assignments | `/employees/:publicId/assignments` |
| Lifecycle | `/employees/:publicId/lifecycle-events` |
| Documents | `/documents` |
| Leave | `/leave/applications` |
| Approvals | `/approvals/:publicId/actions` |
| Attendance | `/attendance/events` |
| Payroll | `/payroll/runs` |
| Announcements | `/announcements` |
| Reports | `/reports/workforce` |

## 14.3 API response conventions

Successful response:

```json
{
  "success": true,
  "message": "Employee retrieved successfully",
  "data": {
    "public_id": "3f8a2c1e-9b47-4d6a-8e2f-5c1a7b9d0e34",
    "employee_number": "KFC-EMP-000125"
  }
}
```

Validation error:

```json
{
  "success": false,
  "message": "Validation failed",
  "errors": [
    {
      "field": "employee_number",
      "message": "Employee number already exists"
    }
  ]
}
```

Responses should use consistent status codes and avoid exposing internal database errors or sensitive information.

---

# 15. Security and data governance

## 15.1 Authentication and authorisation

- Server-side sessions, identified by a random token in an `HttpOnly`, `Secure`, `SameSite=Lax` cookie. Only a hash of the token is stored in `user_sessions`.
- CSRF protection on all state-changing requests.
- A new session identifier at sign-in and after MFA. Sessions are revoked on sign-out, password reset, deactivation and role change.
- Passwords hashed with Argon2id.
- Password reset tokens stored hashed, single use, expiring within 30 minutes.
- MFA (authenticator app with recovery codes) required for System, HR and Payroll Administrators.
- Permissions and company membership validated on the server for every request.
- Rate limiting on sign-in, MFA and reset endpoints.

## 15.2 Sensitive data

Sensitive information includes national identification numbers, bank account details, payroll information, employment contracts, employee documents and authentication credentials. All are access-restricted.

**Encrypted fields:** `employees` national ID, `employee_bank_accounts` account number, and MFA secrets.

- Use authenticated encryption (AES-256-GCM) with a unique nonce per value, and record the key version.
- **Keys** are held outside the database and source control, in a protected secrets file or secrets manager readable only by the application service account. They are backed up separately from database backups and have a documented rotation and recovery procedure. Losing the key means losing the data.
- Encrypted values cannot be searched or sorted directly. Exact-match lookup and uniqueness use a keyed hash (HMAC-SHA-256) with a separate key. Partial search on these fields is not supported.
- Store the last four digits of account numbers separately for masked display.
- Never write plaintext values to logs or audit records.

Backup encryption is required by NFR-AVL-004. Encryption of stored documents at rest is to be decided in the deployment configuration.

## 15.3 Audit logging

Audit records should capture:

- Actor/user.
- Company.
- Action.
- Affected entity.
- Entity identifier.
- Timestamp.
- Relevant before-and-after values, subject to sensitive-data minimisation.
- Request or correlation identifier where available.

Passwords, authentication tokens and other secrets must never be written into audit logs.

`audit_logs` is append-only: the application database user is granted `SELECT` and `INSERT` on it, and no `UPDATE` or `DELETE`. Grant privileges table by table, because a database-wide grant cannot be narrowed for a single table.

## 15.4 Retention and deletion

Employment, payroll, attendance, leave and approval records should not be physically deleted casually.

Retention periods and lawful deletion requirements must be confirmed and implemented through controlled policies.

---

# PART C: IMPLEMENTATION AND DEVELOPMENT PLAN

# 16. Database migration strategy

## 16.1 Migration order

| Migration | Scope | Roadmap phase |
|---|---|---|
| 001 | Organisation foundation | 1 |
| 002 | Authentication and access | 1 |
| 003 | Employee management | 3 |
| 004 | Documents, audit and jobs | 3 |
| 005 | Approvals, notifications and corrections | 3 |
| 006 | Leave management | 4 |
| 007 | Announcements | 4 |
| 008 | Onboarding and lifecycle | 5 |
| 009 | Attendance | 6 |
| 010 | Payroll | 7 |

Tables are listed in creation order. A migration may only reference tables created earlier in the same migration or in an earlier one; where that is impossible, the foreign key is added by a later `ALTER`. Every migration has a tested rollback and must run on an empty database with the production MariaDB version.

## 16.2 Migration 001 – Organisation foundation

- `companies`
- `branches`
- `departments`
- `designations`
- `employment_types`
- `grades`
- `work_locations`
- `company_settings`
- `system_settings`

## 16.3 Migration 002 – Authentication and access

- `users`
- `company_memberships`
- `roles`
- `permissions`
- `role_permissions`
- `membership_roles`
- `password_reset_tokens`
- `user_sessions`
- `user_mfa_factors`
- `user_mfa_recovery_codes`

`membership_roles` carries `company_id` with composite foreign keys to `company_memberships (company_id, id)` and `roles (company_id, id)`.

## 16.4 Migration 003 – Employee management

- `employees`
- `employee_accounts`
- `employee_contacts`
- `employee_addresses`
- `emergency_contacts`
- `employee_bank_accounts`
- `employment_records`
- `employee_assignments`
- `employee_dependants`
- `employee_qualifications`
- `employee_experiences`
- `employee_lifecycle_events`

`employee_accounts` moves here from 002, after `employees`. It has composite foreign keys to `employees (company_id, id)` and `company_memberships (user_id, company_id)`. `employees.profile_photo_id` is created without a foreign key.

## 16.5 Migration 004 – Documents, audit and jobs

- `document_categories`
- `documents`
- `employee_documents`
- `audit_logs`
- `scheduled_jobs`

Then `ALTER TABLE employees` to add the `profile_photo_id` foreign key to `documents`. `documents` absorbs the former `file_uploads`.

## 16.6 Migration 005 – Approvals, notifications and corrections

- `approval_workflows`
- `approval_workflow_steps`
- `approval_instances`
- `approval_tasks`
- `approval_actions`
- `approval_delegations`
- `notifications`
- `notification_reads`
- `profile_correction_requests`

`profile_correction_requests` supports FR-EMP-009 and FR-EMP-010.

## 16.7 Migration 006 – Leave management

- `leave_types`
- `leave_policies`
- `leave_policy_entitlements`
- `employee_leave_allocations`
- `leave_applications`
- `leave_transactions`
- `leave_balances`
- `public_holidays`
- `leave_blackout_periods`

## 16.8 Migration 007 – Announcements

- `announcements`
- `announcement_audiences`

## 16.9 Migration 008 – Onboarding and lifecycle

- `onboarding_templates`
- `onboarding_tasks`
- `employee_onboarding`
- `employee_onboarding_tasks`
- `probation_reviews`
- `employment_changes`
- `employee_exit_records`
- `exit_interviews`

## 16.10 Migration 009 – Attendance

- `shifts`
- `employee_shift_assignments`
- `attendance_rules`
- `attendance_devices`
- `attendance_events`
- `attendance_records`
- `attendance_corrections`

## 16.11 Migration 010 – Payroll

- `salary_structures`
- `salary_components`
- `salary_structure_components`
- `employee_salary_assignments`
- `statutory_configurations`
- `payroll_periods`
- `payroll_runs`
- `payroll_entries`
- `payroll_entry_components`
- `payroll_adjustments`
- `payslips`

Includes the finalisation triggers described in Section 10.7.

Tables for Phase 8 modules (recruitment, performance, training, compensation and benefits, expenses and fleet) are not yet designed. Each needs a table design and migration before that module is built.

---

# 17. Initial KFC organisation configuration

The first database seed should create the initial company and organisational master data.

## 17.1 Company

**Company name:** Kingdom First Capital Limited

The company record should support:

- Registered name.
- Company code.
- Registration information.
- Address.
- Contact details.
- Currency.
- Time zone.
- Active status.

## 17.2 Branches

| Branch | Location |
|---|---|
| Lilongwe | Area 3, Plot 3/242, Lilongwe |
| Blantyre | 17 Moir Road, Kidney Crescent, Kristwick, Blantyre |

## 17.3 Departments

Initial organisational departments should reflect the approved KFC structure:

- Management.
- Operations.
- Digital Operations and IT.
- Finance and Administration.
- Human Resources.

Department names and branch relationships should be confirmed against the current approved organisation structure before production seeding.

## 17.4 Designations

Designations should be inserted as organisation master records rather than hardcoded application values.

## 17.5 Seed-data principles

The initial seeder should:

- Be repeatable where possible.
- Avoid duplicate company and branch records.
- Preserve existing data.
- Avoid inventing employee records.
- Avoid inventing salary structures or leave entitlements.
- Create only approved initial master data.

---

# 18. Development roadmap

The system should be implemented progressively through functional vertical slices. Phases 1 to 4 make up the initial working prototype.

## Phase 1 – Project foundation

- Establish frontend and backend projects.
- Configure MariaDB and the `mysql2` connection.
- Establish migrations (001–002) and seeders.
- Implement common error handling, logging and environment configuration.
- Implement the authentication foundation, including cookie sessions and CSRF protection.

**Deliverable:** Running application with database connectivity, sign-in and initial organisation configuration.

## Phase 2 – Organisation and access management

- Company, branch, department and designation management.
- User management.
- Company-scoped role and permission management.
- Company membership enforcement.
- MFA for privileged roles and password reset.

**Deliverable:** Administrators can manage the organisation and system access.

## Phase 3 – Employee management and documents

- Employee creation, directory and profile.
- Contacts, addresses and bank details with field encryption.
- Employment records and assignments.
- Document management and audit logging (migration 004).
- Approval engine, notifications and profile correction workflow (migration 005).
- Basic reports: headcount, branch and department, directory filtering.

**Deliverable:** Working employee administration with basic workforce reporting.

## Phase 4 – Employee self-service and leave

- Employee portal.
- Leave policies, allocations and applications.
- Leave approvals and balance ledger.
- Leave reports.
- Announcements and notifications (migration 007).
- Prototype security testing, backup/restore check and user acceptance testing.

**Deliverable:** Initial working prototype: employee portal and leave workflow with basic reports.

## Phase 5 – Onboarding and employee lifecycle

- Onboarding templates and tasks.
- Probation and confirmation.
- Promotions, transfers and contract changes.
- Resignation, termination and exit.
- Lifecycle history.

**Deliverable:** Complete employee lifecycle support.

## Phase 6 – Attendance

- Shift configuration and assignments.
- Digital attendance events.
- Daily attendance summaries and corrections.
- Attendance reporting.

**Deliverable:** Working attendance module.

## Phase 7 – Payroll

- Salary structures, components and assignments.
- Statutory configuration.
- Payroll calculations.
- Approval, finalisation and database enforcement.
- Payslips and payroll reports.

**Deliverable:** Integrated payroll module.

## Phase 8 – Additional HR modules

- Recruitment.
- Performance.
- Training.
- Compensation and benefits.
- Expenses.
- Fleet.
- Advanced reporting.

**Deliverable:** Expanded HRMS functionality.

## Phase 9 – Deployment and operational readiness

- Production configuration.
- Security and data protection review.
- Backup and recovery.
- Data migration.
- User acceptance testing of the release.
- Administrator training and deployment documentation.

**Deliverable:** Production-ready self-hosted HRMS.

Security, backup and data protection work in Phase 9 must be completed before any real employee data goes live, even if that happens before Phases 6 to 8.

---

# 19. Testing strategy

## 19.1 Unit testing

Test individual functions and business rules, including:

- Employee number generation.
- Leave duration calculation.
- Leave balance calculation.
- Payroll component calculation.
- Permission checks.
- Date-range validation.
- Approver resolution, including every case in Section 12.3.

## 19.2 Integration testing

Test:

- React-to-API communication.
- API-to-database operations.
- Employee creation and assignment.
- User and employee linking.
- Leave application and approval.
- Document upload and retrieval.
- Payroll processing.

## 19.3 Security testing

Test:

- Unauthorised access.
- Cross-company data access.
- Privilege escalation.
- Invalid document access.
- Authentication weaknesses.
- Sensitive-data exposure.
- CSRF and MFA bypass.
- Cross-company role assignment.

## 19.4 User acceptance testing

HR, management and selected employees should test workflows using controlled test data.

Acceptance testing should cover the complete user journey rather than only individual screens.

## 19.5 Database testing

Verify:

- Migrations execute in the correct order.
- Foreign keys work.
- Unique constraints are enforced.
- Historical records are preserved.
- Transactions roll back correctly.
- Company isolation is maintained.
- Backups can be restored.
- Concurrent leave submissions cannot overspend a balance.
- Concurrent assignment writes cannot create overlaps.
- Finalised payroll and audit records reject changes.
- A check-in just after midnight local time lands on the correct work date.

---

# 20. Acceptance criteria

The initial working prototype should satisfy the following:

| Area | Acceptance criterion |
|---|---|
| Authentication | Users can securely sign in and sign out |
| Access control | Users only access authorised functionality |
| Organisation | Administrators can manage branches, departments and designations |
| Employee management | HR can create, view and update employee records |
| Employee identity | Employee numbers are unique within a company |
| Employment history | Separate employment episodes are preserved |
| Assignments | Employee transfers preserve historical assignments |
| Documents | Documents are uploaded and retrieved securely |
| Employee portal | Employees can access authorised personal information |
| Leave | Employees can submit leave requests |
| Approvals | Requests follow configured approval stages |
| Audit | Important changes and decisions are recorded |
| Reporting | Headcount, branch/department and leave reports respect permissions and company boundaries |
| Responsive design | Main screens work on desktop and mobile |
| Multi-company | Company records and access are isolated |

---

# 21. Risks and dependencies

| Risk/dependency | Impact | Mitigation |
|---|---|---|
| Unconfirmed HR policies | Incorrect workflow behaviour | Obtain approved policies before implementation |
| Inaccurate employee data | Incorrect records and reporting | Validate source data |
| Unverified statutory rules | Payroll errors | Verify applicable Malawi rules |
| Inadequate access control | Exposure of sensitive information | Implement server-side permission enforcement |
| Inadequate backup procedures | Data loss | Test database and file-storage recovery |
| Scope expansion | Delayed implementation | Deliver through controlled phases |
| Unclear reporting hierarchy | Incorrect approval routing | Confirm organisational reporting relationships |
| Incomplete testing | Operational defects | Conduct functional, integration and acceptance testing |

---

# 22. Outstanding decisions requiring organisational confirmation

The following should remain configurable or provisional until formally confirmed:

1. Leave entitlements, accrual and carry-forward rules.
2. Leave approval hierarchy for each leave category.
3. Probation periods and confirmation requirements.
4. Employment contract categories and policies.
5. Attendance rules, working hours and shifts.
6. Payroll frequency and payroll cut-off dates.
7. Malawi PAYE and pension calculation requirements.
8. Salary components and benefit arrangements.
9. Document retention periods.
10. Backup frequency and recovery objectives.
11. Employee-number generation format.
12. Company-specific reporting and management permissions.
13. Performance, availability, session, password, RPO and RTO targets in Section 5.
14. Approval reminder and escalation periods, and fallback approver roles.
15. Data protection obligations, including registration and data protection officer (Section 5.8).

These should be documented as approved configuration decisions rather than embedded as assumptions in code.

---

# 23. Final design summary

The Kingdom First Capital Limited HRMS will be developed as a modular, self-hosted, multi-company Human Resource Management System using React, Express.js and MariaDB.

Its foundation will consist of:

- Multi-company organisation management.
- Separate employee and user identities.
- Separate employment episodes.
- Historical employee assignments.
- Configurable approval workflows.
- Protected local document storage.
- Role-based access control.
- Auditable employee and HR transactions.
- Integrated payroll architecture.
- Digital attendance architecture.
- Employee self-service.

The initial implementation will prioritise authentication, organisation management, employee management, documents, leave management and basic reporting.

Onboarding and lifecycle management follow, then attendance and payroll once the foundational modules have been validated.

The existing Kingdom First Capital Design System and 20-screen prototype will remain the principal UI/UX reference.

The database will be developed through version-controlled MariaDB migrations, beginning with organisation management, access control and employee management.

The overall objective is not simply to create an employee register, but to establish a reliable HR platform capable of supporting the full employee lifecycle and expanding into a reusable multi-organisation product.

---

# Appendix A: Change log, v1.0 to v1.1

| No. | Review item | Change | Sections |
|---|---|---|---|
| 1 | Migration order | `employee_accounts` moved to 003; profile photo foreign key added by `ALTER` in 004 | 10.3, 16 |
| 2 | Missing migrations | Every Section 10 table now has a migration; renumbered 001–010 | 16 |
| 3 | Role scoping | `user_roles` replaced by `membership_roles`; roles belong to a company; separate platform administrator flag | 4.1, 10.2, 11.2, 16.3 |
| 4 | Exposed internal IDs | APIs and URLs use `public_id` only | 9.3, 14 |
| 5 | Knex and driver | `mysql2` throughout; MariaDB 10.11 LTS minimum | 7.2 |
| 6 | Authentication | Cookie sessions, CSRF, hashed reset tokens, MFA for privileged roles | 4.1, 7.2, 15.1 |
| 7 | Employee–company link | `employees.company_id` is authoritative; one row per person per company; FR-LIFE-010 reworded | 4.4, 6, 10.3 |
| 8 | Duplicated tables | `employee_documents` and `company_settings` listed once; `file_uploads` merged into `documents` | 10 |
| 9 | Two approval mechanisms | `leave_application_approvals` removed; generic engine only | 10.5, 11.3, 12, 16 |
| 10 | Phase sequencing | Leave (Phase 4) now before lifecycle (Phase 5); basic reports in Phase 3; scope and summary aligned | 2, 18, 23 |
| 11 | Duplicate leave screen | One Time Off Request Form, opened as a modal from Home | 8.3 |
| 12 | Assignments | Added `is_primary`; `reports_to_assignment_id` replaced by `reports_to_employee_id` | 10.3, 11.1 |
| 13 | Overlap prevention | Row locking and inclusive effective-date convention | 9.3, 10.3 |
| 14 | Leave concurrency | Ledger as source of truth, cached balances, pending holds | 4.5, 10.5 |
| 15 | Approval edge cases | Rules added; returned requests loop back to the employee | 12 |
| 16 | Finalised payroll and audit | Triggers, restricted privileges, append-only audit log | 10.7, 15.3 |
| 17 | Encryption | Named fields, key location, keyed hash for lookup | 5.1, 10.3, 15.2 |
| 18 | Time handling | Local calendar dates defined; driver settings specified | 9.3 |
| 19 | Non-functional requirements | IDs and measurable targets added | 5 |
| 20 | Data protection | Requirements referencing the Data Protection Act, 2024, pending legal confirmation | 5.8 |
| 21 | Duplicate requirement | FR-EMP-005 withdrawn in favour of FR-DOC-001 | 4.2 |
| 22 | Document control | Dates and authors columns and KFC sign-off block added | Document control |
| 23 | Repository references | Former Section 23 removed from the client-facing specification; later section renumbered | 23 |

## Additions made while applying the review

These go beyond the review comments and should be confirmed:

- New tables: `membership_roles`, `user_mfa_factors`, `user_mfa_recovery_codes`, `approval_tasks`, `approval_delegations`, `profile_correction_requests`, `leave_balances`.
- New requirements: FR-AUTH-008, FR-AUTH-009, FR-LEAVE-013.
- MFA extended to System Administrators as well as HR and Payroll Administrators.
- All numeric targets, escalation periods and the MariaDB 10.11 minimum are proposals.
- Identified gap: prototype designs are missing for MFA, password reset and the line-manager approval queue.

---

**END OF DOCUMENT**

**Document status:** Consolidated development specification – pending organisational policy confirmation and detailed implementation validation.