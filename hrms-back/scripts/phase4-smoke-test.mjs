/**
 * Phase 4 end-to-end smoke test against a running API and database.
 *
 * Usage (admin must exist and must not have MFA enrolled yet):
 *   ADMIN_EMAIL=p4.admin@kfc.mw ADMIN_PASSWORD="Admin@Kfc2026!" node scripts/phase4-smoke-test.mjs
 *
 * Covers: employee portal, leave types, policies, allocations, holidays,
 * blackout periods, applications with hold/ledger/balance cache, approvals
 * through the shared engine, notifications (approval + announcement),
 * announcements with audience targeting, and leave reports.
 */
import assert from 'node:assert/strict';
import { generateTotp } from '../src/utils/totp.js';

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:4000/api/v1';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'p4.admin@kfc.mw';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin@Kfc2026!';

let passed = 0;

function pass(label) {
  passed += 1;
  console.log(`PASS  ${label}`);
}

function addDays(dateStr, days) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

class Session {
  constructor(label) {
    this.label = label;
    this.cookies = new Map();
    this.csrfToken = '';
  }

  cookieHeader() {
    return [...this.cookies.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
  }

  storeCookies(response) {
    const setCookies = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
    for (const raw of setCookies) {
      const [pair, ...attrs] = raw.split(';');
      const eq = pair.indexOf('=');
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      const expired = attrs.some((attr) => attr.trim().toLowerCase() === 'max-age=0');
      if (!value || expired) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }

  async api(method, path, { body, headers = {}, raw = false, useCsrf = true } = {}) {
    const reqHeaders = { accept: 'application/json', ...headers };
    if (this.cookies.size > 0) reqHeaders.cookie = this.cookieHeader();
    if (body !== undefined && !raw && !reqHeaders['content-type']) {
      reqHeaders['content-type'] = 'application/json';
    }
    if (useCsrf && this.csrfToken && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      reqHeaders['x-csrf-token'] = this.csrfToken;
    }

    const response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: reqHeaders,
      body:
        body === undefined
          ? undefined
          : raw || Buffer.isBuffer(body)
            ? body
            : JSON.stringify(body),
    });
    this.storeCookies(response);

    const contentType = response.headers.get('content-type') || '';
    let json = null;
    let text = null;
    if (contentType.includes('application/json')) {
      json = await response.json();
    } else {
      text = await response.text();
    }
    if (json?.data?.csrf_token) this.csrfToken = json.data.csrf_token;
    return { status: response.status, body: json, text, headers: response.headers };
  }

  async getCsrf() {
    const res = await this.api('GET', '/auth/csrf', { useCsrf: false });
    assert.equal(res.status, 200);
    this.csrfToken = res.body.data.csrf_token;
  }

  async login(email, password) {
    await this.getCsrf();
    return this.api('POST', '/auth/login', { body: { email, password } });
  }

  async selectCompany(companyPublicId) {
    const res = await this.api('POST', '/auth/company', { body: { company_public_id: companyPublicId } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
  }

  async enrollMfa() {
    const setup = await this.api('POST', '/auth/mfa/setup');
    assert.equal(setup.status, 200, JSON.stringify(setup.body));
    const secret = setup.body.data.secret;
    const enable = await this.api('POST', '/auth/mfa/enable', { body: { code: generateTotp(secret) } });
    assert.equal(enable.status, 200, JSON.stringify(enable.body));
    return secret;
  }
}

async function main() {
  const stamp = Date.now();
  const admin = new Session('admin');

  // ── Admin sign-in with MFA ────────────────────────────────────────────────
  const health = await admin.api('GET', '/health?db=true', { useCsrf: false });
  assert.equal(health.status, 200);
  assert.equal(health.body.data.database, 'connected');
  pass('health + database');

  await admin.getCsrf();
  let res = await admin.api('POST', '/auth/login', { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  if (res.body.data.mfa_enrollment_required) {
    await admin.enrollMfa();
  } else {
    throw new Error('Admin already has MFA enrolled; use a fresh admin without MFA.');
  }

  res = await admin.api('GET', '/auth/me');
  assert.equal(res.status, 200);
  const companyPublicId = res.body.data.memberships[0].company_public_id;
  await admin.selectCompany(companyPublicId);
  pass('admin login + MFA enrolment + company selection');

  // ── Roles and users ───────────────────────────────────────────────────────
  res = await admin.api('GET', '/roles');
  const roles = res.body.data;
  const hrRole = roles.find((role) => role.code === 'HR_ADMIN');
  const managerRole = roles.find((role) => role.code === 'LINE_MANAGER');
  const employeeRole = roles.find((role) => role.code === 'EMPLOYEE');
  assert.ok(hrRole && managerRole && employeeRole, 'seeded roles present');

  async function createUser(prefix, firstName, lastName, role) {
    const email = `p4.${prefix}.${stamp}@kfc.mw`;
    const password = 'Phase4UserPass2026!';
    const created = await admin.api('POST', '/users', {
      body: {
        email,
        password,
        first_name: firstName,
        last_name: lastName,
        role_public_ids: [role.public_id],
      },
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    return { email, password, publicId: created.body.data.public_id };
  }

  const hrUser = await createUser('hr', 'Phase4', 'HR', hrRole);
  const managerUser = await createUser('mgr', 'Line', 'Manager', managerRole);
  const empUser = await createUser('emp', 'Chikondi', 'Employee', employeeRole);
  pass('HR, manager and employee users created');

  // Sign in and select company for all sessions
  const hr = new Session('hr');
  res = await hr.login(hrUser.email, hrUser.password);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.mfa_enrollment_required, true, 'HR must enrol MFA');
  await hr.enrollMfa();
  await hr.selectCompany(companyPublicId);

  const manager = new Session('manager');
  res = await manager.login(managerUser.email, managerUser.password);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  await manager.selectCompany(companyPublicId);

  const emp = new Session('employee');
  res = await emp.login(empUser.email, empUser.password);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.mfa_required, false);
  await emp.selectCompany(companyPublicId);
  pass('HR (MFA), manager and employee sessions ready');

  // ── Reference data + employees ────────────────────────────────────────────
  res = await hr.api('GET', '/branches');
  const branch = res.body.data[0];
  res = await hr.api('GET', '/departments');
  const department = res.body.data.find((d) => d.code === 'HR') || res.body.data[0];
  res = await hr.api('GET', '/designations');
  let designation = res.body.data[0];
  if (!designation) {
    res = await hr.api('POST', '/designations', { body: { name: 'HR Officer', code: 'HRO' } });
    designation = res.body.data;
  }
  res = await hr.api('GET', '/employment-types');
  const employmentType = res.body.data.find((t) => t.code === 'PERMANENT') || res.body.data[0];

  async function createEmployeeWithAssignment(firstName, lastName, userPublicId, reportsToPublicId) {
    let created = await hr.api('POST', '/employees', {
      body: {
        first_name: firstName,
        last_name: lastName,
        date_of_birth: '1990-05-10',
        gender: 'male',
        nationality: 'Malawian',
        national_id: `MW-ID-${firstName}-${stamp}`,
      },
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const employee = created.body.data;
    created = await hr.api('POST', `/employees/${employee.public_id}/employment-records`, {
      body: {
        employment_type_public_id: employmentType.public_id,
        start_date: '2030-01-01',
        employment_status: 'active',
      },
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const record = created.body.data;
    created = await hr.api('POST', `/employees/${employee.public_id}/assignments`, {
      body: {
        employment_record_public_id: record.public_id,
        branch_public_id: branch.public_id,
        department_public_id: department.public_id,
        designation_public_id: designation.public_id,
        reports_to_employee_public_id: reportsToPublicId || null,
        is_primary: true,
        effective_from: '2030-01-01',
        change_reason: 'Initial assignment',
      },
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    created = await hr.api('POST', `/employees/${employee.public_id}/linked-user`, {
      body: { user_public_id: userPublicId },
    });
    assert.equal(created.status, 200, JSON.stringify(created.body));
    return employee;
  }

  const managerEmployee = await createEmployeeWithAssignment('Line', 'Manager', managerUser.publicId, null);
  const employee = await createEmployeeWithAssignment('Chikondi', 'Employee', empUser.publicId, managerEmployee.public_id);
  pass('manager and employee records created, linked and reporting line set');

  // ── Leave types ───────────────────────────────────────────────────────────
  res = await hr.api('GET', '/leave/types');
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const annualType = res.body.data.find((t) => t.code === 'ANNUAL');
  const sickType = res.body.data.find((t) => t.code === 'SICK');
  assert.ok(annualType && sickType, 'seeded leave types present');

  const studyCode = `STUDY_${stamp}`;
  res = await hr.api('POST', '/leave/types', {
    body: { name: 'Study Leave', code: studyCode, is_paid: true },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const studyType = res.body.data;
  assert.equal(studyType.code, studyCode);

  res = await hr.api('POST', '/leave/types', { body: { name: 'Study Leave again', code: studyCode } });
  assert.equal(res.status, 409);

  res = await hr.api('PATCH', `/leave/types/${studyType.public_id}`, { body: { name: 'Study Leave (updated)' } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.name, 'Study Leave (updated)');

  res = await hr.api('POST', '/leave/types', { body: { name: 'Short Leave', code: `SHORT_${stamp}` } });
  assert.equal(res.status, 201);
  const shortType = res.body.data;
  pass('leave types list, create, duplicate conflict, update');

  // ── Leave policies ────────────────────────────────────────────────────────
  const policyCode = `POL_${stamp}`;
  res = await hr.api('POST', '/leave/policies', {
    body: {
      name: 'Standard Leave Policy',
      code: policyCode,
      description: 'Test policy',
      entitlements: [
        { leave_type_public_id: annualType.public_id, entitlement_days: 21, accrual_type: 'upfront' },
        { leave_type_public_id: studyType.public_id, entitlement_days: 5, accrual_type: 'upfront' },
      ],
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const policy = res.body.data;
  assert.equal(policy.entitlements.length, 2);

  res = await hr.api('POST', '/leave/policies', { body: { name: 'Dup', code: policyCode } });
  assert.equal(res.status, 409);

  res = await hr.api('PATCH', `/leave/policies/${policy.public_id}`, {
    body: { entitlements: [{ leave_type_public_id: annualType.public_id, entitlement_days: 22 }] },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.entitlements.length, 1);
  assert.equal(res.body.data.entitlements[0].entitlement_days, 22);
  pass('leave policy create, duplicate conflict, entitlement update');

  // ── Public holidays ───────────────────────────────────────────────────────
  // Find a week (Mon-Fri, in the future) with no holiday on the Wednesday yet.
  let holidayWeekStart = '2030-01-07'; // a Monday
  holidayWeekStart = addDays(holidayWeekStart, (stamp % 200) * 7);
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const wed = addDays(holidayWeekStart, 2);
    // eslint-disable-next-line no-await-in-loop
    const check = await hr.api('GET', '/leave/holidays');
    const clash = check.body.data.some((h) => h.holiday_date === wed);
    if (!clash) break;
    holidayWeekStart = addDays(holidayWeekStart, 7);
  }
  const holidayDate = addDays(holidayWeekStart, 2); // Wednesday

  res = await hr.api('POST', '/leave/holidays', {
    body: { name: `Test Holiday ${stamp}`, holiday_date: holidayDate },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const holiday = res.body.data;
  res = await hr.api('POST', '/leave/holidays', { body: { name: 'Dup holiday', holiday_date: holidayDate } });
  assert.equal(res.status, 409);
  pass('public holiday create + duplicate date conflict');

  // ── Cycle and allocations ─────────────────────────────────────────────────
  const cycleStart = '2030-01-01';
  const cycleEnd = '2034-12-31';

  res = await hr.api('POST', '/leave/allocations/apply-policy', {
    body: {
      employee_public_id: employee.public_id,
      policy_public_id: policy.public_id,
      cycle_start_date: cycleStart,
      cycle_end_date: cycleEnd,
    },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.created.length, 1, 'only ANNUAL entitlement remains in the policy');
  const annualAllocation = res.body.data.created[0];
  assert.equal(annualAllocation.leave_type.public_id, annualType.public_id);
  assert.equal(annualAllocation.balance.allocated_days, 22);
  assert.equal(annualAllocation.balance.available_days, 22);

  res = await hr.api('POST', '/leave/allocations/apply-policy', {
    body: {
      employee_public_id: employee.public_id,
      policy_public_id: policy.public_id,
      cycle_start_date: cycleStart,
      cycle_end_date: cycleEnd,
    },
  });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.created.length, 0);
  assert.equal(res.body.data.skipped.length, 1);

  res = await hr.api('POST', '/leave/allocations', {
    body: {
      employee_public_id: employee.public_id,
      leave_type_public_id: annualType.public_id,
      entitlement_days: 5,
      cycle_start_date: cycleStart,
      cycle_end_date: cycleEnd,
    },
  });
  assert.equal(res.status, 409, 'duplicate allocation rejected');

  res = await hr.api('POST', '/leave/allocations', {
    body: {
      employee_public_id: employee.public_id,
      leave_type_public_id: shortType.public_id,
      entitlement_days: 1,
      cycle_start_date: cycleStart,
      cycle_end_date: cycleEnd,
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const shortAllocation = res.body.data;
  assert.equal(shortAllocation.balance.available_days, 1);
  pass('apply policy, duplicate allocation rejected, manual allocation');

  // Adjustment
  res = await hr.api('POST', `/leave/allocations/${annualAllocation.public_id}/adjustments`, {
    body: { days: 2, reason: 'Carry forward from last year' },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.balance.available_days, 24);
  assert.equal(res.body.data.balance.allocated_days, 22);

  res = await hr.api('POST', `/leave/allocations/${annualAllocation.public_id}/adjustments`, {
    body: { days: 0, reason: 'Zero not allowed' },
  });
  assert.equal(res.status, 422);

  res = await hr.api('GET', `/leave/allocations/${annualAllocation.public_id}/ledger`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.ledger.length, 2);
  assert.equal(res.body.data.ledger[0].transaction_type, 'allocation');
  assert.equal(res.body.data.ledger[1].transaction_type, 'adjustment');
  assert.ok(res.body.data.ledger.every((row) => !('id' in row)), 'no numeric ledger id exposed');
  pass('allocation adjustment and ledger entries');

  // ── Portal: profile and balances ──────────────────────────────────────────
  res = await emp.api('GET', '/portal/profile');
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.first_name, 'Chikondi');
  assert.equal(res.body.data.national_id, null);
  assert.equal(res.body.data.national_id_recorded, true);

  res = await emp.api('GET', '/portal/leave/balances');
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const myAnnualBalance = res.body.data.find((b) => b.leave_type.public_id === annualType.public_id);
  assert.ok(myAnnualBalance);
  assert.equal(myAnnualBalance.available_days, 24);
  assert.equal(myAnnualBalance.pending_days, 0);
  pass('portal profile (masked sensitive data) and own leave balances');

  // ── Blackout period ───────────────────────────────────────────────────────
  const blackoutWeekStart = addDays(holidayWeekStart, 7); // next Monday
  res = await hr.api('POST', '/leave/blackout-periods', {
    body: {
      leave_type_public_id: annualType.public_id,
      start_date: blackoutWeekStart,
      end_date: addDays(blackoutWeekStart, 4),
      reason: `Test blackout ${stamp}`,
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const blackout = res.body.data;

  res = await emp.api('POST', '/portal/leave/applications', {
    body: {
      leave_type_public_id: annualType.public_id,
      start_date: blackoutWeekStart,
      end_date: addDays(blackoutWeekStart, 1),
      reason: 'Should be blocked',
    },
  });
  assert.equal(res.status, 400, JSON.stringify(res.body));
  assert.match(res.body.message, /not allowed/i);
  pass('blackout period blocks leave application');

  // ── Validation errors ─────────────────────────────────────────────────────
  const leaveWeekStart = holidayWeekStart; // Mon-Fri with holiday on Wednesday => 4 days

  res = await emp.api('POST', '/portal/leave/applications', {
    body: {
      leave_type_public_id: sickType.public_id,
      start_date: leaveWeekStart,
      end_date: addDays(leaveWeekStart, 4),
    },
  });
  assert.equal(res.status, 400);
  assert.match(res.body.message, /supporting document/i);

  res = await emp.api('POST', '/portal/leave/applications', {
    body: {
      leave_type_public_id: sickType.public_id,
      start_date: leaveWeekStart,
      end_date: addDays(leaveWeekStart, 4),
    },
  });
  assert.equal(res.status, 400);

  res = await emp.api('POST', '/portal/leave/applications', {
    body: {
      leave_type_public_id: shortType.public_id,
      start_date: leaveWeekStart,
      end_date: addDays(leaveWeekStart, 4),
      reason: 'Too many days for the balance',
    },
  });
  assert.equal(res.status, 400, JSON.stringify(res.body));
  assert.match(res.body.message, /insufficient/i);

  // Week with no annual allocation type: use seeded MATERNITY (no allocation).
  res = await hr.api('GET', '/leave/types');
  const maternityType = res.body.data.find((t) => t.code === 'MATERNITY');
  if (maternityType) {
    res = await emp.api('POST', '/portal/leave/applications', {
      body: {
        leave_type_public_id: maternityType.public_id,
        start_date: leaveWeekStart,
        end_date: addDays(leaveWeekStart, 1),
      },
    });
    assert.equal(res.status, 400, JSON.stringify(res.body));
    assert.match(res.body.message, /allocation/i);
  }

  const weekendSaturday = addDays(holidayWeekStart, -2); // Saturday
  res = await emp.api('POST', '/portal/leave/applications', {
    body: {
      leave_type_public_id: annualType.public_id,
      start_date: weekendSaturday,
      end_date: addDays(weekendSaturday, 1),
      reason: 'Weekend only',
    },
  });
  assert.equal(res.status, 400, JSON.stringify(res.body));
  pass('validation: supporting document, insufficient balance, no allocation, weekend only');

  // ── Submit main application (Mon-Fri with a holiday on Wednesday => 4 days) ──
  // Upload a supporting document linked to the employee for the application.
  const docBase64 = Buffer.from('%PDF-1.4 phase4 supporting document', 'utf8').toString('base64');
  res = await hr.api('POST', '/documents', {
    body: {
      filename: 'leave-evidence.pdf',
      mime_type: 'application/pdf',
      content_base64: docBase64,
      access_classification: 'internal',
      employee_public_id: employee.public_id,
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const supportingDocument = res.body.data.document;

  res = await emp.api('POST', '/portal/leave/applications', {
    body: {
      leave_type_public_id: annualType.public_id,
      start_date: leaveWeekStart,
      end_date: addDays(leaveWeekStart, 4),
      reason: 'Family visit',
      supporting_document_public_id: supportingDocument.public_id,
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const app1 = res.body.data;
  assert.equal(app1.total_days, 4, 'public holiday on Wednesday excluded');
  assert.equal(app1.status, 'pending');
  assert.ok(app1.approval_instance.public_id);

  // Hold is on the balance immediately
  res = await emp.api('GET', '/portal/leave/balances');
  let balance = res.body.data.find((b) => b.leave_type.public_id === annualType.public_id);
  assert.equal(balance.pending_days, 4);
  assert.equal(balance.available_days, 20);
  assert.equal(balance.taken_days, 0);

  // Overlapping application rejected
  res = await emp.api('POST', '/portal/leave/applications', {
    body: {
      leave_type_public_id: annualType.public_id,
      start_date: addDays(leaveWeekStart, 1),
      end_date: addDays(leaveWeekStart, 2),
      reason: 'Overlap',
    },
  });
  assert.equal(res.status, 409, JSON.stringify(res.body));

  res = await emp.api('GET', '/portal/leave/applications');
  assert.equal(res.status, 200);
  assert.ok(res.body.data.some((row) => row.public_id === app1.public_id));
  res = await emp.api('GET', `/portal/leave/applications/${app1.public_id}`);
  assert.equal(res.status, 200);
  pass('submit application (holiday excluded), hold placed, overlap rejected, portal listing');

  // ── Approver flow: pending list, notifications, approve ───────────────────
  res = await manager.api('GET', '/approvals/pending');
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.ok(res.body.data.some((row) => row.public_id === app1.approval_instance.public_id));

  res = await manager.api('GET', '/notifications');
  assert.equal(res.status, 200);
  const taskNotification = res.body.data.find(
    (n) => n.notification_type === 'approval_request' && n.reference?.public_id === app1.approval_instance.public_id,
  );
  assert.ok(taskNotification, 'approver got an approval_request notification');
  res = await manager.api('GET', '/notifications/unread-count');
  assert.ok(res.body.data.unread >= 1);

  res = await manager.api('POST', `/notifications/${taskNotification.public_id}/read`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.is_read, true);

  // Manager (approver) can view the application; another employee cannot.
  res = await manager.api('GET', `/leave/applications/${app1.public_id}`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  res = await emp.api('GET', '/leave/applications');
  assert.equal(res.status, 200);
  assert.ok(res.body.data.every((row) => row.employee.public_id === employee.public_id), 'employee list scoped to own');
  pass('approver notification, mark read, pending queue, approver can view application');

  res = await manager.api('POST', `/approvals/${app1.approval_instance.public_id}/actions`, {
    body: { action: 'approve', comments: 'Approved by line manager' },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.status, 'approved');
  assert.equal(res.body.data.entity_public_id, app1.public_id);

  res = await emp.api('GET', `/portal/leave/applications/${app1.public_id}`);
  assert.equal(res.body.data.status, 'approved');

  res = await emp.api('GET', '/portal/leave/balances');
  balance = res.body.data.find((b) => b.leave_type.public_id === annualType.public_id);
  assert.equal(balance.pending_days, 0);
  assert.equal(balance.taken_days, 4);
  assert.equal(balance.available_days, 20);

  res = await hr.api('GET', `/leave/allocations/${annualAllocation.public_id}/ledger`);
  const ledgerTypes = res.body.data.ledger.map((row) => row.transaction_type);
  assert.deepEqual(ledgerTypes, ['allocation', 'adjustment', 'hold', 'hold_release', 'usage']);
  assert.equal(res.body.data.ledger[res.body.data.ledger.length - 1].balance_after, 20);
  const ledgerSum = res.body.data.ledger.reduce((sum, row) => sum + row.days, 0);
  assert.equal(ledgerSum, 20, 'ledger sum equals cached available balance');
  assert.equal(
    res.body.data.ledger.find((row) => row.transaction_type === 'usage').application_public_id,
    app1.public_id,
  );

  res = await emp.api('GET', '/notifications');
  assert.equal(res.status, 200);
  assert.ok(
    res.body.data.some(
      (n) =>
        n.notification_type === 'approval_action' &&
        n.title === 'Request approved' &&
        n.reference?.public_id === app1.approval_instance.public_id,
    ),
    'requester got an approval result notification',
  );
  pass('approve application: balance cache, ledger (hold/release/usage), notifications');

  // ── Reject flow ───────────────────────────────────────────────────────────
  const rejectWeekStart = addDays(holidayWeekStart, 14);
  res = await emp.api('POST', '/portal/leave/applications', {
    body: {
      leave_type_public_id: annualType.public_id,
      start_date: rejectWeekStart,
      end_date: addDays(rejectWeekStart, 1),
      reason: 'Will be rejected',
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const app2 = res.body.data;
  assert.equal(app2.total_days, 2);

  res = await manager.api('POST', `/approvals/${app2.approval_instance.public_id}/actions`, {
    body: { action: 'reject', comments: 'Busy period' },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.status, 'rejected');
  res = await emp.api('GET', `/portal/leave/applications/${app2.public_id}`);
  assert.equal(res.body.data.status, 'rejected');

  res = await emp.api('GET', '/portal/leave/balances');
  balance = res.body.data.find((b) => b.leave_type.public_id === annualType.public_id);
  assert.equal(balance.pending_days, 0);
  assert.equal(balance.taken_days, 4);
  assert.equal(balance.available_days, 20);
  res = await hr.api('GET', `/leave/allocations/${annualAllocation.public_id}/ledger`);
  assert.equal(res.body.data.ledger.at(-1).transaction_type, 'hold_release');
  pass('reject application releases the hold and restores the balance');

  // ── Return, resubmit, approve ─────────────────────────────────────────────
  const returnWeekStart = addDays(holidayWeekStart, 21);
  res = await emp.api('POST', '/portal/leave/applications', {
    body: {
      leave_type_public_id: annualType.public_id,
      start_date: returnWeekStart,
      end_date: addDays(returnWeekStart, 1),
      reason: 'Needs more detail',
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const app3 = res.body.data;

  res = await manager.api('POST', `/approvals/${app3.approval_instance.public_id}/actions`, {
    body: { action: 'return', comments: 'Add Friday as well' },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.status, 'returned');
  res = await emp.api('GET', `/portal/leave/applications/${app3.public_id}`);
  assert.equal(res.body.data.status, 'returned');

  res = await emp.api('POST', `/portal/leave/applications/${app3.public_id}/resubmit`, {
    body: { end_date: addDays(returnWeekStart, 2), reason: 'Added Friday' },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.status, 'pending');
  assert.equal(res.body.data.total_days, 3);
  const app3Instance2 = res.body.data.approval_instance.public_id;
  assert.notEqual(app3Instance2, app3.approval_instance.public_id, 'new approval instance on resubmit');

  res = await emp.api('GET', '/portal/leave/balances');
  balance = res.body.data.find((b) => b.leave_type.public_id === annualType.public_id);
  assert.equal(balance.pending_days, 3);
  assert.equal(balance.available_days, 17);

  res = await manager.api('POST', `/approvals/${app3Instance2}/actions`, {
    body: { action: 'approve', comments: 'Approved after resubmission' },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  res = await emp.api('GET', '/portal/leave/balances');
  balance = res.body.data.find((b) => b.leave_type.public_id === annualType.public_id);
  assert.equal(balance.pending_days, 0);
  assert.equal(balance.taken_days, 7);
  assert.equal(balance.available_days, 17);
  pass('return, resubmit (new instance, updated days), approve');

  // ── Cancel and half-day ───────────────────────────────────────────────────
  const halfDayDate = addDays(holidayWeekStart, 25); // Friday of week 4 (Mon=21 -> Fri=25)
  res = await emp.api('POST', '/portal/leave/applications', {
    body: {
      leave_type_public_id: annualType.public_id,
      start_date: halfDayDate,
      end_date: halfDayDate,
      start_day_type: 'first_half',
      end_day_type: 'first_half',
      reason: 'Half day',
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.data.total_days, 0.5, 'half day counted as 0.5');
  const app4 = res.body.data;

  res = await emp.api('GET', '/portal/leave/balances');
  balance = res.body.data.find((b) => b.leave_type.public_id === annualType.public_id);
  assert.equal(balance.pending_days, 0.5);
  assert.equal(balance.available_days, 16.5);

  res = await emp.api('POST', `/portal/leave/applications/${app4.public_id}/cancel`, {
    body: { comments: 'Changed my mind' },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.status, 'cancelled');

  res = await emp.api('GET', '/portal/leave/balances');
  balance = res.body.data.find((b) => b.leave_type.public_id === annualType.public_id);
  assert.equal(balance.pending_days, 0);
  assert.equal(balance.available_days, 17);

  res = await emp.api('POST', `/portal/leave/applications/${app4.public_id}/cancel`, {
    body: { comments: 'Again' },
  });
  assert.equal(res.status, 409, 'cannot cancel twice');
  pass('half-day calculation, cancel releases hold, double cancel rejected');

  // ── Announcements and portal feed ─────────────────────────────────────────
  res = await hr.api('POST', '/announcements', {
    body: {
      title: 'Office closed for maintenance',
      content: 'The office will be closed on Friday for maintenance.',
      summary: 'Closure on Friday',
      is_pinned: true,
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const draftAnnouncement = res.body.data;
  assert.equal(draftAnnouncement.status, 'draft');
  assert.deepEqual(draftAnnouncement.audiences.map((a) => a.target_type), ['all']);

  res = await emp.api('GET', '/portal/announcements');
  assert.equal(res.status, 200);
  assert.ok(!res.body.data.some((a) => a.public_id === draftAnnouncement.public_id), 'draft hidden from portal');

  res = await hr.api('POST', `/announcements/${draftAnnouncement.public_id}/publish`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.status, 'published');
  res = await hr.api('POST', `/announcements/${draftAnnouncement.public_id}/publish`);
  assert.equal(res.status, 409);

  res = await emp.api('GET', '/portal/announcements');
  const liveAnnouncement = res.body.data.find((a) => a.public_id === draftAnnouncement.public_id);
  assert.ok(liveAnnouncement, 'published announcement visible in portal');
  assert.equal(liveAnnouncement.is_read, false);

  res = await emp.api('GET', '/notifications?notification_type=announcement');
  assert.equal(res.status, 200);
  const announcementNotification = res.body.data.find(
    (n) => n.reference?.public_id === draftAnnouncement.public_id,
  );
  assert.ok(announcementNotification, 'employee got an announcement notification');
  res = await emp.api('POST', `/notifications/${announcementNotification.public_id}/read`);
  assert.equal(res.status, 200);
  res = await emp.api('GET', '/portal/announcements');
  assert.equal(
    res.body.data.find((a) => a.public_id === draftAnnouncement.public_id).is_read,
    true,
    'announcement read state follows the notification',
  );

  // Targeted announcement: only the employee user
  res = await hr.api('POST', '/announcements', {
    body: {
      title: 'Personal notice for Chikondi',
      content: 'Please update your bank details.',
      status: 'published',
      audiences: [{ target_type: 'user', target_public_id: empUser.publicId }],
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const targetedAnnouncement = res.body.data;

  res = await emp.api('GET', '/portal/announcements');
  assert.ok(res.body.data.some((a) => a.public_id === targetedAnnouncement.public_id));
  res = await manager.api('GET', '/portal/announcements');
  assert.ok(
    !res.body.data.some((a) => a.public_id === targetedAnnouncement.public_id),
    'user-targeted announcement hidden from other users',
  );
  res = await manager.api('GET', '/notifications?notification_type=announcement');
  assert.ok(!res.body.data.some((n) => n.reference?.public_id === targetedAnnouncement.public_id));

  // Department-targeted announcement reaches the employee through the assignment
  res = await hr.api('POST', '/announcements', {
    body: {
      title: 'HR department notice',
      content: 'HR team meeting at 10:00.',
      status: 'published',
      audiences: [{ target_type: 'department', target_public_id: department.public_id }],
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const departmentAnnouncement = res.body.data;
  res = await emp.api('GET', '/portal/announcements');
  assert.ok(res.body.data.some((a) => a.public_id === departmentAnnouncement.public_id));

  // Update, archive
  res = await hr.api('PATCH', `/announcements/${targetedAnnouncement.public_id}`, {
    body: { title: 'Personal notice for Chikondi (updated)' },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.title, 'Personal notice for Chikondi (updated)');
  res = await hr.api('POST', `/announcements/${targetedAnnouncement.public_id}/archive`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.status, 'archived');
  res = await emp.api('GET', '/portal/announcements');
  assert.ok(!res.body.data.some((a) => a.public_id === targetedAnnouncement.public_id), 'archived hidden');

  res = await emp.api('GET', '/announcements');
  assert.equal(res.status, 200, 'employee can read published announcements');
  res = await emp.api('POST', '/announcements', { body: { title: 'No', content: 'No' } });
  assert.equal(res.status, 403, 'employee cannot create announcements');
  pass('announcements: draft/publish/publish conflict, audiences (all/user/department), notifications, read state, archive');

  // ── Notifications: read-all and dismiss ───────────────────────────────────
  res = await emp.api('POST', '/notifications/read-all');
  assert.equal(res.status, 200, JSON.stringify(res.body));
  res = await emp.api('GET', '/notifications/unread-count');
  assert.equal(res.body.data.unread, 0);

  res = await emp.api('GET', '/notifications');
  const anyNotification = res.body.data[0];
  assert.ok(anyNotification);
  res = await emp.api('POST', `/notifications/${anyNotification.public_id}/dismiss`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.ok(res.body.data.dismissed_at);
  res = await emp.api('GET', '/notifications');
  assert.ok(!res.body.data.some((n) => n.public_id === anyNotification.public_id), 'dismissed hidden by default');
  res = await emp.api('GET', '/notifications?include_dismissed=true');
  assert.ok(res.body.data.some((n) => n.public_id === anyNotification.public_id));
  pass('notifications: read-all, unread count, dismiss and include_dismissed');

  // ── Leave reports ─────────────────────────────────────────────────────────
  const reportRange = 'from=2030-01-01&to=2035-12-31';
  res = await hr.api('GET', '/reports/leave');
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.filters.from, `${new Date().getUTCFullYear()}-01-01`, 'default report range is the current year');
  res = await hr.api('GET', `/reports/leave?${reportRange}`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const report = res.body.data;
  assert.ok(report.summary.approved.applications >= 2);
  assert.ok(report.summary.approved.days >= 7);
  const annualReportRow = report.by_leave_type.find((row) => row.public_id === annualType.public_id);
  assert.ok(annualReportRow);
  assert.ok(annualReportRow.approved_days >= 7);
  assert.equal(annualReportRow.taken_days, annualReportRow.approved_days, 'taken days match approved days');
  assert.ok(report.by_department.some((row) => row.approved_days >= 7));
  assert.ok(report.by_branch.some((row) => row.approved_days >= 7));

  res = await hr.api('GET', `/reports/leave?leave_type_public_id=${annualType.public_id}&${reportRange}`);
  assert.equal(res.status, 200);
  assert.ok(res.body.data.by_leave_type.every((row) => row.public_id === annualType.public_id));

  res = await hr.api('GET', `/reports/leave?branch_public_id=${branch.public_id}&department_public_id=${department.public_id}&${reportRange}`);
  assert.equal(res.status, 200);
  assert.ok(res.body.data.by_department.some((row) => row.public_id === department.public_id));

  res = await hr.api('GET', `/reports/leave/balances?leave_type_public_id=${annualType.public_id}`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const balanceRows = res.body.data.rows;
  const myRow = balanceRows.find((row) => row.employee.public_id === employee.public_id);
  assert.ok(myRow, 'balance report row for employee');
  assert.equal(myRow.available_days, 17);

  res = await emp.api('GET', '/reports/leave');
  assert.equal(res.status, 403, 'employee cannot view leave reports');
  res = await manager.api('GET', '/reports/leave');
  assert.equal(res.status, 403, 'manager has no reports.leave permission');
  pass('leave report and leave balance report with filters, permissions enforced');

  // ── HR-only and own-scope checks ──────────────────────────────────────────
  res = await emp.api('POST', '/leave/types', { body: { name: 'Nope', code: 'NOPE' } });
  assert.equal(res.status, 403);
  res = await emp.api('POST', '/leave/allocations', {
    body: {
      employee_public_id: employee.public_id,
      leave_type_public_id: annualType.public_id,
      entitlement_days: 100,
      cycle_start_date: cycleStart,
      cycle_end_date: cycleEnd,
    },
  });
  assert.equal(res.status, 403);
  res = await emp.api('GET', `/leave/allocations/${annualAllocation.public_id}/ledger`);
  assert.equal(res.status, 200, 'employee can view own allocation ledger');
  res = await emp.api('GET', `/leave/balances?employee_public_id=${managerEmployee.public_id}`);
  assert.equal(res.status, 200);
  assert.ok(
    res.body.data.every((row) => row.employee.public_id === employee.public_id),
    'balance list is scoped to own employee for non-HR users',
  );
  pass('leave configuration and allocations are HR-only; ledger and balances scoped');

  // ── Cleanup ───────────────────────────────────────────────────────────────
  res = await hr.api('POST', `/announcements/${draftAnnouncement.public_id}/archive`);
  assert.equal(res.status, 200);
  res = await hr.api('POST', `/announcements/${departmentAnnouncement.public_id}/archive`);
  assert.equal(res.status, 200);
  res = await hr.api('DELETE', `/leave/blackout-periods/${blackout.public_id}`);
  assert.equal(res.status, 200);
  res = await hr.api('DELETE', `/leave/holidays/${holiday.public_id}`);
  assert.equal(res.status, 200);
  res = await hr.api('DELETE', `/leave/policies/${policy.public_id}`);
  assert.equal(res.status, 200);
  res = await hr.api('DELETE', `/leave/types/${studyType.public_id}`);
  assert.equal(res.status, 200);
  res = await hr.api('DELETE', `/leave/types/${shortType.public_id}`);
  assert.equal(res.status, 200);
  res = await hr.api('GET', `/documents/${supportingDocument.public_id}`);
  assert.equal(res.status, 200);
  res = await hr.api('PATCH', `/documents/${supportingDocument.public_id}`, {
    body: { access_classification: 'restricted' },
  });
  assert.equal(res.status, 200);
  res = await hr.api('DELETE', `/employees/${employee.public_id}`);
  assert.equal(res.status, 200);
  res = await hr.api('DELETE', `/employees/${managerEmployee.public_id}`);
  assert.equal(res.status, 200);
  res = await admin.api('POST', `/users/${empUser.publicId}/deactivate`);
  assert.equal(res.status, 200);
  res = await admin.api('POST', `/users/${managerUser.publicId}/deactivate`);
  assert.equal(res.status, 200);
  res = await admin.api('POST', `/users/${hrUser.publicId}/deactivate`);
  assert.equal(res.status, 200);
  pass('cleanup: announcements archived, configuration deactivated, employees and test users deactivated');

  console.log(`\nAll ${passed} Phase 4 smoke checks passed.`);
}

main().catch((error) => {
  console.error('PHASE 4 SMOKE TEST FAILED:', error.message);
  if (error.stack) console.error(error.stack.split('\n').slice(1, 5).join('\n'));
  process.exit(1);
});
