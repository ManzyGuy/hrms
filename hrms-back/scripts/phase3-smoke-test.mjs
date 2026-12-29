/**
 * Phase 3 end-to-end smoke test against a running API and database.
 *
 * Usage (admin must exist and must not have MFA enrolled yet):
 *   ADMIN_EMAIL=phase3.admin@kfc.mw ADMIN_PASSWORD="Admin@Kfc2026!" node scripts/phase3-smoke-test.mjs
 *
 * Covers: employee records, directory, profile, contacts/addresses/bank details,
 * employment records and assignments with overlap checks, documents (upload,
 * download, access rules), audit logs, approval engine, profile corrections,
 * and workforce reports.
 */
import assert from 'node:assert/strict';
import { generateTotp } from '../src/utils/totp.js';

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:4000/api/v1';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'phase3.admin@kfc.mw';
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
    const res = await this.api('POST', '/auth/login', { body: { email, password } });
    return res;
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
  admin.csrfToken = '';

  // ── Admin sign-in with MFA ────────────────────────────────────────────────
  const health = await admin.api('GET', '/health?db=true', { useCsrf: false });
  assert.equal(health.status, 200);
  assert.equal(health.body.data.database, 'connected');
  pass('health + database');

  await admin.getCsrf();
  let res = await admin.api('POST', '/auth/login', { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  if (!res.body.data.mfa_required) {
    // Account without MFA yet: enable MFA first.
    await admin.enrollMfa();
  } else if (res.body.data.mfa_enrollment_required) {
    await admin.enrollMfa();
  } else {
    throw new Error('Admin already has MFA enrolled; use a fresh admin without MFA or verify manually.');
  }

  res = await admin.api('GET', '/auth/me');
  assert.equal(res.status, 200);
  const companyPublicId = res.body.data.memberships[0].company_public_id;
  await admin.selectCompany(companyPublicId);
  pass('admin login + MFA enrolment + company selection');

  // ── Create HR and employee users ──────────────────────────────────────────
  res = await admin.api('GET', '/roles');
  assert.equal(res.status, 200);
  const roles = res.body.data;
  const hrRole = roles.find((role) => role.code === 'HR_ADMIN');
  const employeeRole = roles.find((role) => role.code === 'EMPLOYEE');
  assert.ok(hrRole && employeeRole, 'seeded roles present');

  const hrEmail = `p3.hr.${stamp}@kfc.mw`;
  const hrPassword = 'HrUserPass2026!';
  res = await admin.api('POST', '/users', {
    body: {
      email: hrEmail,
      password: hrPassword,
      first_name: 'Phase3',
      last_name: 'HR',
      role_public_ids: [hrRole.public_id],
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const hrUserPublicId = res.body.data.public_id;

  const empEmail = `p3.emp.${stamp}@kfc.mw`;
  const empPassword = 'EmpUserPass2026!';
  res = await admin.api('POST', '/users', {
    body: {
      email: empEmail,
      password: empPassword,
      first_name: 'Chikondi',
      last_name: 'Banda',
      role_public_ids: [employeeRole.public_id],
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const empUserPublicId = res.body.data.public_id;
  pass('HR user and employee user created');

  // ── HR sign-in with MFA ───────────────────────────────────────────────────
  const hr = new Session('hr');
  res = await hr.login(hrEmail, hrPassword);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.mfa_required, true);
  assert.equal(res.body.data.mfa_enrollment_required, true);
  await hr.enrollMfa();
  await hr.selectCompany(companyPublicId);
  pass('HR user login + MFA enrolment');

  // ── Reference data ────────────────────────────────────────────────────────
  res = await hr.api('GET', '/branches');
  const branch = res.body.data[0];
  assert.ok(branch?.public_id);
  res = await hr.api('GET', '/departments');
  const department = res.body.data.find((d) => d.code === 'HR') || res.body.data[0];
  res = await hr.api('GET', '/designations');
  let designation = res.body.data[0];
  if (!designation) {
    res = await hr.api('POST', '/designations', { body: { name: 'HR Officer', code: 'HRO' } });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    designation = res.body.data;
  }
  res = await hr.api('GET', '/employment-types');
  assert.equal(res.status, 200);
  const employmentType = res.body.data.find((t) => t.code === 'PERMANENT') || res.body.data[0];
  assert.ok(employmentType?.public_id, 'seeded employment type present');
  pass('organisation and employment types available');

  // ── Employee create + directory + profile ─────────────────────────────────
  const nationalId = `MW-ID-${stamp}`;
  res = await hr.api('POST', '/employees', {
    body: {
      first_name: 'Chikondi',
      last_name: 'Banda',
      date_of_birth: '1990-05-10',
      gender: 'male',
      marital_status: 'single',
      nationality: 'Malawian',
      national_id: nationalId,
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const employee = res.body.data;
  assert.ok(employee.employee_number.startsWith('KFC-EMP-'), 'auto employee number');
  assert.equal('id' in employee, false, 'no numeric id exposed');
  assert.equal(employee.national_id, nationalId);
  pass('employee create with generated number and encrypted national ID');

  res = await hr.api('POST', '/employees', {
    body: { first_name: 'Other', last_name: 'Person', national_id: nationalId },
  });
  assert.equal(res.status, 409);
  pass('duplicate national ID rejected');

  res = await hr.api('GET', `/employees?search=Banda&page=1&pageSize=10`);
  assert.equal(res.status, 200);
  assert.ok(res.body.data.some((row) => row.public_id === employee.public_id));
  pass('employee directory search');

  res = await hr.api('PATCH', `/employees/${employee.public_id}`, {
    body: { middle_name: 'Peter', nationality: 'Malawian' },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.middle_name, 'Peter');
  pass('employee update');

  // ── Contacts, addresses, emergency contacts, dependants, qualifications, experiences
  res = await hr.api('POST', `/employees/${employee.public_id}/contacts`, {
    body: { contact_type: 'phone', value: '+265991234567', is_primary: true },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const contactId = res.body.data.public_id;
  res = await hr.api('PATCH', `/employees/${employee.public_id}/contacts/${contactId}`, {
    body: { value: '+265991234568' },
  });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.value, '+265991234568');
  res = await hr.api('POST', `/employees/${employee.public_id}/addresses`, {
    body: { address_type: 'residential', address_line1: 'Area 3', city: 'Lilongwe', country: 'Malawi' },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  res = await hr.api('POST', `/employees/${employee.public_id}/emergency-contacts`, {
    body: { full_name: 'Mary Banda', relationship: 'Spouse', phone: '+265991111111' },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  res = await hr.api('POST', `/employees/${employee.public_id}/dependants`, {
    body: { full_name: 'Child Banda', relationship: 'Child', date_of_birth: '2018-01-01' },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  res = await hr.api('POST', `/employees/${employee.public_id}/qualifications`, {
    body: { qualification_type: "Bachelor's Degree", institution: 'University of Malawi', year_of_completion: 2014 },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  res = await hr.api('POST', `/employees/${employee.public_id}/experiences`, {
    body: {
      company_name: 'Previous Ltd',
      job_title: 'Analyst',
      start_date: '2015-01-01',
      end_date: '2020-12-31',
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  res = await hr.api('GET', `/employees/${employee.public_id}`);
  assert.equal(res.body.data.contacts.length, 1);
  assert.equal(res.body.data.addresses.length, 1);
  assert.equal(res.body.data.emergency_contacts.length, 1);
  assert.equal(res.body.data.dependants.length, 1);
  assert.equal(res.body.data.qualifications.length, 1);
  assert.equal(res.body.data.experiences.length, 1);
  pass('contacts, addresses, emergency contacts, dependants, qualifications, experiences');

  // ── Bank accounts (field encryption) ──────────────────────────────────────
  const accountNumber1 = `1${stamp}01`;
  const accountNumber2 = `2${stamp}02`;
  res = await hr.api('POST', `/employees/${employee.public_id}/bank-accounts`, {
    body: {
      bank_name: 'National Bank of Malawi',
      branch_name: 'Lilongwe',
      account_name: 'Chikondi Banda',
      account_number: accountNumber1,
      is_primary: true,
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const bankAccount = res.body.data;
  assert.equal(bankAccount.account_number, accountNumber1);
  assert.equal(bankAccount.account_number_last4, accountNumber1.slice(-4));
  assert.equal(bankAccount.account_number_masked, `****${accountNumber1.slice(-4)}`);
  assert.equal('account_number_encrypted' in bankAccount, false);

  res = await hr.api('PATCH', `/employees/${employee.public_id}/bank-accounts/${bankAccount.public_id}`, {
    body: { account_number: accountNumber2 },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.account_number_last4, accountNumber2.slice(-4));

  res = await hr.api('POST', `/employees/${employee.public_id}/bank-accounts`, {
    body: {
      bank_name: 'Other Bank',
      account_name: 'Chikondi Banda',
      account_number: accountNumber2,
    },
  });
  assert.equal(res.status, 409);
  pass('bank account create/update with encrypted account number and duplicate check');

  // ── Employment records + overlap checks ───────────────────────────────────
  res = await hr.api('POST', `/employees/${employee.public_id}/employment-records`, {
    body: {
      employment_type_public_id: employmentType.public_id,
      start_date: '2026-01-01',
      probation_start_date: '2026-01-01',
      probation_end_date: '2026-03-31',
      contract_reference: 'KFC/C/2026/001',
      employment_status: 'active',
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const employmentRecord = res.body.data;
  assert.equal(employmentRecord.employment_type.public_id, employmentType.public_id);

  res = await hr.api('POST', `/employees/${employee.public_id}/employment-records`, {
    body: {
      employment_type_public_id: employmentType.public_id,
      start_date: '2025-12-01',
      end_date: '2026-02-01',
    },
  });
  assert.equal(res.status, 409);
  pass('employment record create + overlap rejected');

  // ── Assignments + overlap checks ──────────────────────────────────────────
  res = await hr.api('POST', `/employees/${employee.public_id}/assignments`, {
    body: {
      employment_record_public_id: employmentRecord.public_id,
      branch_public_id: branch.public_id,
      department_public_id: department.public_id,
      designation_public_id: designation.public_id,
      is_primary: true,
      effective_from: '2026-01-01',
      change_reason: 'Initial assignment',
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const firstAssignment = res.body.data;
  assert.equal(firstAssignment.branch.public_id, branch.public_id);

  res = await hr.api('POST', `/employees/${employee.public_id}/assignments`, {
    body: {
      employment_record_public_id: employmentRecord.public_id,
      branch_public_id: branch.public_id,
      is_primary: true,
      effective_from: '2026-03-01',
    },
  });
  assert.equal(res.status, 409);
  pass('primary assignment overlap rejected');

  res = await hr.api('PATCH', `/employees/${employee.public_id}/assignments/${firstAssignment.public_id}`, {
    body: { effective_to: '2026-06-30' },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));

  res = await hr.api('POST', `/employees/${employee.public_id}/assignments`, {
    body: {
      employment_record_public_id: employmentRecord.public_id,
      branch_public_id: branch.public_id,
      department_public_id: department.public_id,
      designation_public_id: designation.public_id,
      is_primary: true,
      effective_from: '2026-07-01',
      change_reason: 'New episode',
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));

  res = await hr.api('POST', `/employees/${employee.public_id}/assignments`, {
    body: {
      employment_record_public_id: employmentRecord.public_id,
      branch_public_id: branch.public_id,
      is_primary: true,
      effective_from: '2026-06-15',
      effective_to: '2026-06-20',
    },
  });
  assert.equal(res.status, 409);
  pass('assignment history: close previous primary and reject overlap in new episode');

  res = await hr.api('GET', `/employees/${employee.public_id}/assignments`);
  assert.equal(res.status, 200);
  assert.equal(res.body.data.length, 2);

  // ── Documents, access rules and audit ─────────────────────────────────────
  res = await hr.api('GET', '/document-categories');
  assert.equal(res.status, 200);
  const category = res.body.data.find((c) => c.code === 'CONTRACT');
  assert.ok(category, 'seeded document category present');

  const pdfBase64 = Buffer.from('%PDF-1.4 test contract content', 'utf8').toString('base64');
  res = await hr.api('POST', '/documents', {
    body: {
      filename: 'contract.pdf',
      mime_type: 'application/pdf',
      content_base64: pdfBase64,
      category_public_id: category.public_id,
      access_classification: 'confidential',
      employee_public_id: employee.public_id,
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const document = res.body.data.document;
  assert.equal(res.body.data.employee_public_id, employee.public_id);
  assert.equal(document.upload_status, 'available');
  assert.equal('storage_key' in document, false, 'storage path not exposed');

  res = await hr.api('POST', '/documents', {
    body: {
      filename: 'fake.png',
      mime_type: 'image/png',
      content_base64: Buffer.from('not a png file', 'utf8').toString('base64'),
    },
  });
  assert.equal(res.status, 400);
  pass('document upload with signature validation');

  res = await hr.api('GET', `/employees/${employee.public_id}/documents`);
  assert.equal(res.status, 200);
  assert.ok(res.body.data.some((d) => d.public_id === document.public_id));

  res = await hr.api('GET', `/documents/${document.public_id}/download`);
  assert.equal(res.status, 200);
  assert.ok(res.text.startsWith('%PDF-1.4'));

  res = await hr.api('PATCH', `/documents/${document.public_id}`, {
    body: { access_classification: 'restricted' },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.access_classification, 'restricted');
  pass('employee document listing and download');

  // ── Link employee to user account ─────────────────────────────────────────
  res = await hr.api('POST', `/employees/${employee.public_id}/linked-user`, {
    body: { user_public_id: empUserPublicId },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.linked_user.public_id, empUserPublicId);
  pass('employee linked to user account');

  // ── Employee self-service session ─────────────────────────────────────────
  const emp = new Session('employee');
  res = await emp.login(empEmail, empPassword);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.mfa_required, false);
  await emp.selectCompany(companyPublicId);

  res = await emp.api('GET', `/employees/${employee.public_id}`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.national_id, null, 'national ID hidden without permission');
  assert.equal(res.body.data.national_id_recorded, true);
  assert.equal(res.body.data.bank_accounts[0].account_number, null);
  assert.equal(res.body.data.bank_accounts[0].account_number_masked, `****${accountNumber2.slice(-4)}`);

  res = await emp.api('GET', '/employees/00000000-0000-4000-8000-000000000000');
  assert.equal(res.status, 403);
  pass('employee self profile access and masked sensitive fields');

  res = await emp.api('GET', `/documents/${document.public_id}/download`);
  assert.equal(res.status, 403, 'restricted document denied to employee');
  res = await hr.api('PATCH', `/documents/${document.public_id}`, {
    body: { access_classification: 'confidential' },
  });
  assert.equal(res.status, 200);
  res = await emp.api('GET', `/documents/${document.public_id}/download`);
  assert.equal(res.status, 200);
  pass('restricted document denied to employee; confidential document allowed');

  // ── Profile corrections + approval workflow ───────────────────────────────
  res = await hr.api('GET', '/approval-workflows');
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const correctionWorkflow = res.body.data.find((w) => w.code === 'PROFILE_CORRECTION');
  assert.ok(correctionWorkflow, 'default profile correction workflow seeded');
  assert.equal(correctionWorkflow.steps.length, 1);
  pass('seeded PROFILE_CORRECTION approval workflow');

  res = await emp.api('POST', '/profile-corrections', {
    body: { field_name: 'first_name', proposed_value: 'Chikondi Updated', reason: 'Spelling error' },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const correction1 = res.body.data;
  assert.equal(correction1.status, 'pending');
  const instance1 = correction1.approval_instance.public_id;
  pass('employee submits profile correction');

  res = await hr.api('GET', '/approvals/pending');
  assert.equal(res.status, 200);
  assert.ok(res.body.data.some((row) => row.public_id === instance1));
  pass('approval appears in HR pending queue');

  res = await hr.api('POST', `/approvals/${instance1}/actions`, {
    body: { action: 'approve', comments: 'Confirmed with HR record' },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.status, 'approved');
  assert.equal(res.body.data.entity_public_id, correction1.public_id);

  res = await hr.api('GET', `/profile-corrections/${correction1.public_id}`);
  assert.equal(res.body.data.status, 'approved');
  res = await hr.api('GET', `/employees/${employee.public_id}`);
  assert.equal(res.body.data.first_name, 'Chikondi Updated');
  pass('approval applies profile correction on final approval');

  // Return, resubmit, reject
  res = await emp.api('POST', '/profile-corrections', {
    body: { field_name: 'date_of_birth', proposed_value: '1991-06-15', reason: 'Wrong date recorded' },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const correction2 = res.body.data;
  const instance2 = correction2.approval_instance.public_id;

  res = await hr.api('POST', `/approvals/${instance2}/actions`, {
    body: { action: 'return', comments: 'Please confirm the exact date' },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.status, 'returned');
  res = await hr.api('GET', `/profile-corrections/${correction2.public_id}`);
  assert.equal(res.body.data.status, 'returned');

  res = await emp.api('POST', `/profile-corrections/${correction2.public_id}/resubmit`, {
    body: { proposed_value: '1991-07-20', reason: 'Confirmed from birth certificate' },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.status, 'pending');
  const instance3 = res.body.data.approval_instance.public_id;
  assert.notEqual(instance3, instance2, 'new approval instance on resubmit');

  res = await hr.api('POST', `/approvals/${instance3}/actions`, {
    body: { action: 'reject', comments: 'Record already verified' },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.status, 'rejected');
  res = await hr.api('GET', `/profile-corrections/${correction2.public_id}`);
  assert.equal(res.body.data.status, 'rejected');
  res = await hr.api('GET', `/employees/${employee.public_id}`);
  assert.equal(res.body.data.date_of_birth, '1990-05-10', 'rejected correction did not change data');
  pass('return, resubmit (new instance), and reject flows');

  // Self-approval: HR submits for the employee; only HR_ADMIN is the approver -> blocked.
  res = await hr.api('POST', '/profile-corrections', {
    body: {
      employee_public_id: employee.public_id,
      field_name: 'nationality',
      proposed_value: 'Zambian',
      reason: 'Citizenship update',
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const correction3 = res.body.data;
  const instance4 = correction3.approval_instance.public_id;

  res = await hr.api('GET', `/approvals/${instance4}`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  // With another active HR approver the task is pending; without one it is blocked.
  // In both cases the requester must not be able to approve it.
  assert.ok(['pending', 'blocked'].includes(res.body.data.tasks[0].status));

  res = await hr.api('POST', `/approvals/${instance4}/actions`, {
    body: { action: 'approve', comments: 'Trying self approval' },
  });
  assert.equal(res.status, 403, 'self approval must not be possible');

  res = await hr.api('POST', `/approvals/${instance4}/actions`, {
    body: { action: 'cancel', comments: 'Withdrawn' },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.status, 'cancelled');
  res = await hr.api('GET', `/profile-corrections/${correction3.public_id}`);
  assert.equal(res.body.data.status, 'cancelled');
  pass('self-approval is blocked and requester can cancel');

  // ── Workflow management ───────────────────────────────────────────────────
  const workflowCode = `P3_TEST_${stamp}`;
  res = await hr.api('POST', '/approval-workflows', {
    body: {
      name: 'Phase 3 test workflow',
      code: workflowCode,
      entity_type: 'phase3_test_entity',
      description: 'Test workflow',
      steps: [
        {
          step_name: 'HR review',
          approver_type: 'role',
          approver_role_public_id: hrRole.public_id,
          fallback_role_public_id: hrRole.public_id,
          timeout_hours: 24,
        },
      ],
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const workflow1 = res.body.data;
  assert.equal(workflow1.version, 1);
  assert.equal(workflow1.steps[0].approver_role.public_id, hrRole.public_id);

  res = await hr.api('PATCH', `/approval-workflows/${workflow1.public_id}`, {
    body: { is_active: false },
  });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.is_active, false);

  res = await hr.api('POST', `/approval-workflows/${workflow1.public_id}/versions`, {
    body: { steps: [{ step_name: 'HR final review', approver_type: 'role', approver_role_public_id: hrRole.public_id }] },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.data.version, 2);
  assert.equal(res.body.data.is_active, true);
  const workflow2 = res.body.data;

  res = await hr.api('DELETE', `/approval-workflows/${workflow2.public_id}`);
  assert.equal(res.status, 404); // no DELETE route; deactivate instead
  res = await hr.api('PATCH', `/approval-workflows/${workflow2.public_id}`, { body: { is_active: false } });
  assert.equal(res.status, 200);
  pass('approval workflow create, deactivate, new version');

  // ── Reports ───────────────────────────────────────────────────────────────
  res = await hr.api('GET', `/reports/workforce?branch_public_id=${branch.public_id}`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const report = res.body.data;
  assert.ok(report.total_employees >= 1);
  assert.ok(report.headcount_by_branch.some((row) => row.public_id === branch.public_id && row.headcount >= 1));
  assert.ok(report.headcount_by_department.length >= 1);
  assert.ok(report.headcount_by_gender.some((row) => row.gender === 'male' && row.headcount >= 1));
  res = await hr.api('GET', '/reports/workforce');
  assert.equal(res.status, 200);
  res = await emp.api('GET', '/reports/workforce');
  assert.equal(res.status, 403, 'employee has no reports.workforce permission');
  pass('workforce headcount report with filters and permission check');

  // ── Audit log endpoint ────────────────────────────────────────────────────
  res = await hr.api('GET', `/audit-logs?entity_type=employee&entity_public_id=${employee.public_id}`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.ok(res.body.data.length >= 1);
  assert.ok(res.body.data.some((row) => row.action === 'employee.created'));
  assert.ok(res.body.data.every((row) => !('id' in row)), 'no numeric audit id exposed');

  res = await hr.api('GET', `/audit-logs?entity_type=document&entity_public_id=${document.public_id}`);
  assert.equal(res.status, 200);
  const docActions = res.body.data.map((row) => row.action);
  assert.ok(docActions.includes('document.uploaded'));
  assert.ok(docActions.includes('document.downloaded'));
  pass('audit log endpoints show employee and document events');

  // ── Cleanup ───────────────────────────────────────────────────────────────
  res = await hr.api('DELETE', `/employees/${employee.public_id}`);
  assert.equal(res.status, 200);
  res = await admin.api('POST', `/users/${empUserPublicId}/deactivate`);
  assert.equal(res.status, 200);
  res = await admin.api('POST', `/users/${hrUserPublicId}/deactivate`);
  assert.equal(res.status, 200);
  pass('cleanup: employee and test users deactivated');

  console.log(`\nAll ${passed} Phase 3 smoke checks passed.`);
}

main().catch((error) => {
  console.error('PHASE 3 SMOKE TEST FAILED:', error.message);
  if (error.stack) console.error(error.stack.split('\n').slice(1, 5).join('\n'));
  process.exit(1);
});
