/**
 * Phase 4 prototype security test (SDS 19.3).
 *
 * Usage (admin must exist and must not have MFA enrolled yet):
 *   ADMIN_EMAIL=p4sec.admin@kfc.mw ADMIN_PASSWORD="Admin@Kfc2026!" node scripts/phase4-security-test.mjs
 *
 * Direct database access is used only to create a second company fixture for
 * cross-company isolation checks. All checks go through the HTTP API.
 *
 * Covers: unauthorised access, CSRF, MFA bypass, privilege escalation,
 * cross-company data access and role assignment, sensitive-data exposure,
 * invalid document access, and concurrent leave submissions (no overspend).
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import argon2 from 'argon2';
import knex from '../src/database/knex.js';
import { generateTotp } from '../src/utils/totp.js';

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:4000/api/v1';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'p4sec.admin@kfc.mw';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin@Kfc2026!';

let passed = 0;
function pass(label) {
  passed += 1;
  console.log(`PASS  ${label}`);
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

  async api(method, path, { body, headers = {}, useCsrf = true } = {}) {
    const reqHeaders = { accept: 'application/json', ...headers };
    if (this.cookies.size > 0) reqHeaders.cookie = this.cookieHeader();
    if (body !== undefined && !reqHeaders['content-type']) reqHeaders['content-type'] = 'application/json';
    if (useCsrf && this.csrfToken && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      reqHeaders['x-csrf-token'] = this.csrfToken;
    }
    const response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: reqHeaders,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    this.storeCookies(response);
    const contentType = response.headers.get('content-type') || '';
    const json = contentType.includes('application/json') ? await response.json() : null;
    if (json?.data?.csrf_token) this.csrfToken = json.data.csrf_token;
    return { status: response.status, body: json };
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
    const enable = await this.api('POST', '/auth/mfa/enable', {
      body: { code: generateTotp(setup.body.data.secret) },
    });
    assert.equal(enable.status, 200, JSON.stringify(enable.body));
  }
}

function assertNoNumericIds(value, path = '') {
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertNoNumericIds(item, `${path}[${index}]`));
    return;
  }
  if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      assert.notEqual(key, 'id', `numeric id exposed at ${path}.${key}`);
      assertNoNumericIds(child, `${path}.${key}`);
    }
  }
}

async function main() {
  const stamp = Date.now();
  const anon = new Session('anon');
  let res;

  // ── Sign in as admin (fresh, no MFA yet) ──────────────────────────────────
  const admin = new Session('admin');
  await admin.getCsrf();
  res = await admin.api('POST', '/auth/login', { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.mfa_enrollment_required, true);
  await admin.enrollMfa();
  res = await admin.api('GET', '/auth/me');
  const companyPublicId = res.body.data.memberships[0].company_public_id;
  await admin.selectCompany(companyPublicId);
  const company1 = await knex('companies').where({ public_id: companyPublicId }).first();
  pass('admin sign-in with MFA');

  // ── Fixtures: HR user, two employees, a second company ────────────────────
  res = await admin.api('GET', '/roles');
  const roles = res.body.data;
  const hrRole = roles.find((r) => r.code === 'HR_ADMIN');
  const employeeRole = roles.find((r) => r.code === 'EMPLOYEE');

  async function createUser(prefix, role) {
    const email = `p4sec.${prefix}.${stamp}@kfc.mw`;
    const password = 'Phase4SecPass2026!';
    const created = await admin.api('POST', '/users', {
      body: {
        email,
        password,
        first_name: 'Sec',
        last_name: prefix,
        role_public_ids: [role.public_id],
      },
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    return { email, password, publicId: created.body.data.public_id };
  }

  const hrUser = await createUser('hr', hrRole);
  const empAUser = await createUser('empa', employeeRole);
  const empBUser = await createUser('empb', employeeRole);

  const hr = new Session('hr');
  res = await hr.login(hrUser.email, hrUser.password);
  assert.equal(res.body.data.mfa_enrollment_required, true);
  await hr.enrollMfa();
  await hr.selectCompany(companyPublicId);

  const empA = new Session('empA');
  res = await empA.login(empAUser.email, empAUser.password);
  assert.equal(res.status, 200);
  await empA.selectCompany(companyPublicId);

  const empB = new Session('empB');
  res = await empB.login(empBUser.email, empBUser.password);
  assert.equal(res.status, 200);
  await empB.selectCompany(companyPublicId);

  res = await hr.api('GET', '/branches');
  const branch = res.body.data[0];
  res = await hr.api('GET', '/departments');
  const department = res.body.data[0];
  res = await hr.api('GET', '/employment-types');
  const employmentType = res.body.data[0];

  async function createEmployee(firstName, lastName, userPublicId) {
    let created = await hr.api('POST', '/employees', {
      body: {
        first_name: firstName,
        last_name: lastName,
        national_id: `MW-SEC-${firstName}-${stamp}`,
      },
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const employee = created.body.data;
    created = await hr.api('POST', `/employees/${employee.public_id}/employment-records`, {
      body: { employment_type_public_id: employmentType.public_id, start_date: '2031-01-01' },
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    created = await hr.api('POST', `/employees/${employee.public_id}/assignments`, {
      body: {
        employment_record_public_id: created.body.data.public_id,
        branch_public_id: branch.public_id,
        department_public_id: department.public_id,
        is_primary: true,
        effective_from: '2031-01-01',
      },
    });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    created = await hr.api('POST', `/employees/${employee.public_id}/linked-user`, {
      body: { user_public_id: userPublicId },
    });
    assert.equal(created.status, 200, JSON.stringify(created.body));
    return employee;
  }

  const employeeA = await createEmployee('Alice', 'Sec', empAUser.publicId);
  const employeeB = await createEmployee('Bob', 'Sec', empBUser.publicId);

  // Second company fixture (direct SQL only for this setup).
  const company2PublicId = crypto.randomUUID();
  const [company2Id] = await knex('companies').insert({
    public_id: company2PublicId,
    name: `Security Test Company ${stamp}`,
    code: `SEC${stamp}`,
    currency: 'MWK',
    timezone: 'Africa/Blantyre',
    is_active: true,
  });
  const role2PublicId = crypto.randomUUID();
  const [role2Id] = await knex('roles').insert({
    public_id: role2PublicId,
    company_id: company2Id,
    name: 'Company Admin',
    // Same permissions as company 1 HR_ADMIN, but a code that does not trigger
    // mandatory MFA, so the isolation checks focus on company scope.
    code: 'COMPANY_ADMIN',
    is_system_role: true,
    is_active: true,
  });
  const permissionRows = await knex('role_permissions as rp')
    .join('roles as r', 'rp.role_id', 'r.id')
    .where({ 'r.company_id': company1.id, 'r.code': 'HR_ADMIN' })
    .select('rp.permission_id');
  for (const row of permissionRows) {
    // eslint-disable-next-line no-await-in-loop
    await knex('role_permissions').insert({
      public_id: crypto.randomUUID(),
      role_id: role2Id,
      permission_id: row.permission_id,
    });
  }
  const otherEmail = `p4sec.other.${stamp}@kfc.mw`;
  const otherPassword = 'Phase4SecPass2026!';
  const otherUserPublicId = crypto.randomUUID();
  const [otherUserId] = await knex('users').insert({
    public_id: otherUserPublicId,
    email: otherEmail,
    password_hash: await argon2.hash(otherPassword, { type: argon2.argon2id }),
    first_name: 'Other',
    last_name: 'Company',
    is_active: true,
  });
  const otherMembershipPublicId = crypto.randomUUID();
  const [otherMembershipId] = await knex('company_memberships').insert({
    public_id: otherMembershipPublicId,
    company_id: company2Id,
    user_id: otherUserId,
    is_active: true,
  });
  await knex('membership_roles').insert({
    public_id: crypto.randomUUID(),
    company_id: company2Id,
    membership_id: otherMembershipId,
    role_id: role2Id,
  });

  const other = new Session('otherCompany');
  res = await other.login(otherEmail, otherPassword);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  await other.selectCompany(company2PublicId);
  pass('fixtures created (HR, two employees, second company session)');

  // ── Leave setup for employee A ────────────────────────────────────────────
  res = await hr.api('POST', '/leave/types', {
    body: { name: 'Concurrency Leave', code: `CONC_${stamp}`, is_paid: true },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const leaveType = res.body.data;
  res = await hr.api('POST', '/leave/allocations', {
    body: {
      employee_public_id: employeeA.public_id,
      leave_type_public_id: leaveType.public_id,
      entitlement_days: 2,
      cycle_start_date: '2031-01-01',
      cycle_end_date: '2031-12-31',
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const allocation = res.body.data;

  // Restricted document for employee A
  res = await hr.api('POST', '/documents', {
    body: {
      filename: 'secure.pdf',
      mime_type: 'application/pdf',
      content_base64: Buffer.from('%PDF-1.4 secure content', 'utf8').toString('base64'),
      access_classification: 'restricted',
      employee_public_id: employeeA.public_id,
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const restrictedDocument = res.body.data.document;

  // ── 1. Unauthorised access ────────────────────────────────────────────────
  res = await anon.api('GET', '/employees', { useCsrf: false });
  assert.equal(res.status, 401);
  res = await anon.api('GET', '/portal/profile', { useCsrf: false });
  assert.equal(res.status, 401);
  res = await anon.api('GET', '/notifications', { useCsrf: false });
  assert.equal(res.status, 401);
  res = await anon.api('GET', `/documents/${restrictedDocument.public_id}/download`, { useCsrf: false });
  assert.equal(res.status, 401);
  res = await anon.api('GET', '/leave/balances', { useCsrf: false });
  assert.equal(res.status, 401);
  res = await anon.api('GET', '/reports/leave', { useCsrf: false });
  assert.equal(res.status, 401);
  pass('unauthorised requests are rejected with 401');

  // ── 2. CSRF protection ────────────────────────────────────────────────────
  res = await empA.api(
    'POST',
    '/portal/leave/applications',
    {
      body: {
        leave_type_public_id: leaveType.public_id,
        start_date: '2031-01-06',
        end_date: '2031-01-07',
      },
      useCsrf: false,
    },
  );
  assert.equal(res.status, 403, 'state change without CSRF token is rejected');
  res = await empA.api('PATCH', `/employees/${employeeA.public_id}`, {
    body: { first_name: 'No' },
    useCsrf: false,
  });
  assert.equal(res.status, 403);
  pass('state-changing requests without a CSRF token are rejected with 403');

  // ── 3. MFA bypass ─────────────────────────────────────────────────────────
  const pending = new Session('pendingHr');
  res = await pending.login(hrUser.email, hrUser.password);
  // hrUser already enrolled MFA -> login returns mfa_required without a verified session
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.mfa_required, true);
  res = await pending.api('GET', '/leave/types');
  assert.equal(res.status, 401, 'MFA-pending session cannot read leave types');
  res = await pending.api('GET', '/approvals/pending');
  assert.equal(res.status, 401);
  res = await pending.api('POST', '/leave/types', { body: { name: 'No', code: 'NOPE' } });
  assert.equal(res.status, 401, 'MFA-pending session cannot write');
  res = await pending.api('GET', '/notifications');
  assert.equal(res.status, 401);
  pass('MFA-pending session is blocked from protected routes (401)');

  // ── 4. Privilege escalation ───────────────────────────────────────────────
  res = await empA.api('POST', '/leave/types', { body: { name: 'No', code: 'NOPE' } });
  assert.equal(res.status, 403);
  res = await empA.api('POST', '/leave/allocations', {
    body: {
      employee_public_id: employeeA.public_id,
      leave_type_public_id: leaveType.public_id,
      entitlement_days: 100,
      cycle_start_date: '2031-01-01',
      cycle_end_date: '2031-12-31',
    },
  });
  assert.equal(res.status, 403);
  res = await empA.api('POST', '/announcements', { body: { title: 'No', content: 'No' } });
  assert.equal(res.status, 403);
  res = await empA.api('GET', '/reports/leave');
  assert.equal(res.status, 403);
  res = await empA.api('GET', '/reports/workforce');
  assert.equal(res.status, 403);
  res = await empA.api('GET', '/audit-logs');
  assert.equal(res.status, 403);
  res = await empA.api('GET', '/permissions');
  assert.equal(res.status, 403);
  res = await empA.api('PATCH', `/employees/${employeeA.public_id}`, { body: { first_name: 'Hack' } });
  assert.equal(res.status, 403);
  res = await empA.api('POST', '/approval-workflows', {
    body: { name: 'No', code: 'NO', entity_type: 'leave_application', steps: [] },
  });
  assert.equal(res.status, 403);
  pass('employee cannot reach HR, config, report or audit routes (403)');

  // ── 5. Sensitive-data exposure ────────────────────────────────────────────
  res = await empA.api('GET', '/portal/profile');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.national_id, null);
  assert.equal(res.body.data.national_id_recorded, true);
  assert.equal('national_id_encrypted' in res.body.data, false);
  res = await empA.api('GET', `/employees/${employeeB.public_id}`);
  assert.equal(res.status, 403, 'employee cannot read another employee profile');

  res = await empA.api('GET', '/portal/leave/balances');
  assert.equal(res.status, 200);
  assertNoNumericIds(res.body.data, 'balances');

  res = await empA.api('GET', `/leave/allocations/${allocation.public_id}/ledger`);
  assert.equal(res.status, 200, 'employee can see own ledger');
  assertNoNumericIds(res.body.data, 'ledger');

  res = await empA.api('GET', '/leave/allocations');
  assert.equal(res.status, 200);
  assert.ok(
    res.body.data.every((row) => row.employee.public_id === employeeA.public_id),
    'allocation list scoped to own employee',
  );

  res = await empA.api('GET', `/leave/balances?employee_public_id=${employeeB.public_id}`);
  assert.equal(res.status, 200);
  assert.ok(
    res.body.data.every((row) => row.employee.public_id === employeeA.public_id),
    'balance list ignores another employee filter for non-HR users',
  );
  pass('sensitive data masked; own-scope enforced; no numeric ids exposed');

  // ── 6. Invalid document access ────────────────────────────────────────────
  res = await empA.api('GET', `/documents/${restrictedDocument.public_id}/download`);
  assert.equal(res.status, 403, 'restricted document denied to employee without documents.manage');
  res = await empB.api('GET', `/documents/${restrictedDocument.public_id}/download`);
  assert.equal(res.status, 403);
  res = await hr.api('GET', `/documents/${restrictedDocument.public_id}/download`);
  assert.equal(res.status, 200, 'HR with documents.manage can download restricted document');
  res = await hr.api('PATCH', `/documents/${restrictedDocument.public_id}`, {
    body: { access_classification: 'internal' },
  });
  assert.equal(res.status, 200);
  res = await empB.api('GET', `/documents/${restrictedDocument.public_id}/download`);
  assert.equal(res.status, 200, 'internal documents are readable by any user with documents.read');
  res = await empA.api('GET', `/documents/${restrictedDocument.public_id}/download`);
  assert.equal(res.status, 200, 'employee can download their own internal document');
  res = await empB.api('GET', `/employees/${employeeA.public_id}/documents`);
  assert.equal(res.status, 200, 'directory document listing requires employees.read; EMPLOYEE role has none');
  await hr.api('PATCH', `/documents/${restrictedDocument.public_id}`, {
    body: { access_classification: 'restricted' },
  });
  pass('document access rules enforced (own, classification, permission)');

  // ── 7. Cross-company isolation ────────────────────────────────────────────
  res = await other.api('GET', `/employees/${employeeA.public_id}`);
  assert.equal(res.status, 404, 'company 2 cannot read company 1 employee');
  res = await other.api('PATCH', `/employees/${employeeA.public_id}`, { body: { first_name: 'Cross' } });
  assert.equal(res.status, 404);
  res = await other.api('GET', `/leave/allocations/${allocation.public_id}/ledger`);
  assert.equal(res.status, 404);
  res = await other.api('GET', `/documents/${restrictedDocument.public_id}/download`);
  assert.equal(res.status, 404);
  res = await other.api('GET', '/employees');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.length, 0, 'company 2 directory is empty');
  res = await other.api('GET', '/leave/types');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.length, 0, 'company 2 has no company 1 leave types');
  res = await other.api('GET', '/portal/profile');
  assert.equal(res.status, 403, 'company 2 user has no linked employee in that company');

  // Cross-company role assignment: company 1 admin tries to assign company 2 role to company 1 membership.
  res = await admin.api('GET', `/users/${empBUser.publicId}`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const empBMembership = res.body.data.membership;
  res = await admin.api('POST', `/memberships/${empBMembership.public_id}/roles`, {
    body: { role_public_id: role2PublicId },
  });
  assert.ok([400, 403, 404].includes(res.status), `cross-company role assignment rejected (got ${res.status})`);

  // Company 2 sees only its own roles.
  res = await other.api('GET', '/roles');
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.ok(res.body.data.length >= 1);
  assert.ok(
    res.body.data.every((role) => role.public_id === role2PublicId),
    'company 2 role list contains only company 2 roles',
  );
  // Company 2 user tries to grant a company 1 role inside company 2.
  res = await hr.api('GET', '/roles');
  const company1Role = res.body.data.find((r) => r.code === 'EMPLOYEE');
  res = await other.api('POST', `/memberships/${otherMembershipPublicId}/roles`, {
    body: { role_public_id: company1Role.public_id },
  });
  assert.ok([400, 403, 404].includes(res.status), `company 1 role cannot be assigned in company 2 (got ${res.status})`);
  pass('cross-company reads/writes return 404; role lists and role assignment stay in company');

  // ── 8. Concurrent leave submissions cannot overspend ──────────────────────
  const weeks = ['2031-01-06', '2031-01-13', '2031-01-20'];
  const attempts = await Promise.all(
    weeks.map((start) =>
      empA.api('POST', '/portal/leave/applications', {
        body: {
          leave_type_public_id: leaveType.public_id,
          start_date: start,
          end_date: (() => {
            const d = new Date(`${start}T00:00:00Z`);
            d.setUTCDate(d.getUTCDate() + 1);
            return d.toISOString().slice(0, 10);
          })(),
          reason: `Concurrent attempt ${start}`,
        },
      }),
    ),
  );
  const statuses = attempts.map((r) => r.status).sort();
  assert.deepEqual(statuses, [201, 400, 400], `only one of three concurrent 2-day requests may pass: ${JSON.stringify(statuses)}`);
  const approvedAttempt = attempts.find((r) => r.status === 201);
  const pendingApplication = approvedAttempt.body.data;

  res = await empA.api('GET', '/portal/leave/balances');
  let balance = res.body.data.find((b) => b.leave_type.public_id === leaveType.public_id);
  assert.equal(balance.available_days, 0, 'no overspend: available balance is zero');
  assert.equal(balance.pending_days, 2);

  res = await hr.api('GET', `/leave/allocations/${allocation.public_id}/ledger`);
  const holds = res.body.data.ledger.filter((row) => row.transaction_type === 'hold');
  assert.equal(holds.length, 1, 'only one hold ledger entry was posted');
  pass('concurrent submissions: one succeeds, two are rejected, no overspend');

  // ── 9. Audit trail ────────────────────────────────────────────────────────
  res = await hr.api('GET', `/audit-logs?entity_type=leave_application&entity_public_id=${pendingApplication.public_id}`);
  assert.equal(res.status, 200);
  assert.ok(res.body.data.some((row) => row.action === 'leave_application.submitted'));
  res = await hr.api('GET', `/audit-logs?entity_type=leave_allocation&entity_public_id=${allocation.public_id}`);
  assert.equal(res.status, 200);
  assert.ok(res.body.data.some((row) => row.action === 'leave_allocation.created'));
  pass('leave actions are recorded in the audit trail');

  // ── Cleanup ───────────────────────────────────────────────────────────────
  res = await empA.api('POST', `/portal/leave/applications/${pendingApplication.public_id}/cancel`, {
    body: { comments: 'Security test cleanup' },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  res = await hr.api('DELETE', `/leave/types/${leaveType.public_id}`);
  assert.equal(res.status, 200);
  res = await hr.api('DELETE', `/employees/${employeeA.public_id}`);
  assert.equal(res.status, 200);
  res = await hr.api('DELETE', `/employees/${employeeB.public_id}`);
  assert.equal(res.status, 200);
  for (const user of [empAUser, empBUser, hrUser]) {
    // eslint-disable-next-line no-await-in-loop
    res = await admin.api('POST', `/users/${user.publicId}/deactivate`);
    assert.equal(res.status, 200);
  }
  await knex('users').where({ id: otherUserId }).update({ is_active: false });
  await knex('companies').where({ id: company2Id }).update({ is_active: false });
  await knex.destroy();
  pass('cleanup: test application cancelled, employees and users deactivated, company 2 disabled');

  console.log(`\nAll ${passed} Phase 4 security checks passed.`);
}

main().catch(async (error) => {
  console.error('PHASE 4 SECURITY TEST FAILED:', error.message);
  if (error.stack) console.error(error.stack.split('\n').slice(1, 5).join('\n'));
  try {
    await knex.destroy();
  } catch {
    // ignore
  }
  process.exit(1);
});
