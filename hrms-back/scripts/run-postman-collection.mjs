/**
 * Run the Postman collection against a live API with Newman and write a pass/fail report.
 *
 * Usage (the shell may have an invalid PORT value, so prefix PORT=4000):
 *   PORT=4000 node scripts/run-postman-collection.mjs
 *
 * What it does:
 *   1. Creates fresh fixture users in the KFC company: a collection admin (no MFA yet)
 *      with SYSTEM_ADMIN + HR_ADMIN roles, a setup admin (MFA enrolled by this script)
 *      used only to build fixtures, and an EMPLOYEE user linked to a new employee record
 *      with an ANNUAL leave allocation for 2030-01-01 to 2035-12-31.
 *   2. Runs the collection folders in order with Newman (Auth to Phase 4 HR folder) as the
 *      fresh admin. Before MFA Enable and MFA Verify, the runner fills in the TOTP code
 *      from the secret returned by MFA Setup.
 *   3. Runs the Phase 4 portal folder in a second Newman run as the linked employee user.
 *   4. Writes docs/POSTMAN_NEWMAN_REPORT.md and exits with code 1 when any check fails.
 *
 * Direct database access is used only to create the fixture users, their memberships
 * and their role assignments. All other fixtures and all checks go through the HTTP API.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import argon2 from 'argon2';
import newman from 'newman';
import knex from '../src/database/knex.js';
import { generateTotp } from '../src/utils/totp.js';

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:4000/api/v1';
const stamp = Date.now();
const ADMIN_PASSWORD = 'PostmanAdmin2026!';
const SETUP_PASSWORD = 'PostmanSetup2026!';
const USER_PASSWORD = 'PostmanUser2026!';
const EMP_PASSWORD = 'PostmanEmp2026!';
const adminEmail = `postman.admin.${stamp}@kfc.mw`;
const setupEmail = `postman.setup.${stamp}@kfc.mw`;
const newUserEmail = `postman.user.${stamp}@kfc.mw`;
const employeeEmail = `postman.employee.${stamp}@kfc.mw`;

const collectionPath = path.resolve('postman/KFC_HRMS_Backend.postman_collection.json');
const reportPath = path.resolve('docs/POSTMAN_NEWMAN_REPORT.md');

function check(condition, message) {
  if (!condition) throw new Error(`Fixture setup failed: ${message}`);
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

  async api(method, urlPath, { body, useCsrf = true } = {}) {
    const headers = { accept: 'application/json' };
    if (this.cookies.size > 0) headers.cookie = this.cookieHeader();
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (useCsrf && this.csrfToken && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
      headers['x-csrf-token'] = this.csrfToken;
    }
    let response;
    try {
      response = await fetch(`${BASE_URL}${urlPath}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      const cause = error.cause ? ` (${error.cause.code || ''} ${error.cause.message || ''})`.trim() : '';
      throw new Error(`${method} ${urlPath} failed: ${error.message}${cause ? ` ${cause}` : ''}`);
    }
    this.storeCookies(response);
    const contentType = response.headers.get('content-type') || '';
    const json = contentType.includes('application/json') ? await response.json() : null;
    if (json?.data?.csrf_token) this.csrfToken = json.data.csrf_token;
    return { status: response.status, body: json };
  }

  async login(email, password) {
    const csrf = await this.api('GET', '/auth/csrf', { useCsrf: false });
    check(csrf.status === 200, 'CSRF token for login');
    return this.api('POST', '/auth/login', { body: { email, password } });
  }

  async selectCompany(companyPublicId) {
    const res = await this.api('POST', '/auth/company', { body: { company_public_id: companyPublicId } });
    check(res.status === 200, `select company: ${JSON.stringify(res.body)}`);
  }

  async enrollMfa() {
    const setup = await this.api('POST', '/auth/mfa/setup');
    check(setup.status === 200, `MFA setup: ${JSON.stringify(setup.body)}`);
    const enable = await this.api('POST', '/auth/mfa/enable', {
      body: { code: generateTotp(setup.body.data.secret) },
    });
    check(enable.status === 200, `MFA enable: ${JSON.stringify(enable.body)}`);
  }
}

async function createFixtureUser(company, roleByCode, email, firstName, lastName, password, roleCodes) {
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const [userId] = await knex('users').insert({
    public_id: crypto.randomUUID(),
    email: email.toLowerCase(),
    password_hash: passwordHash,
    first_name: firstName,
    last_name: lastName,
    is_platform_admin: false,
    is_active: true,
  });
  const [membershipId] = await knex('company_memberships').insert({
    public_id: crypto.randomUUID(),
    company_id: company.id,
    user_id: userId,
    is_active: true,
  });
  for (const code of roleCodes) {
    const role = roleByCode.get(code);
    check(role, `role ${code} exists`);
    await knex('membership_roles').insert({
      public_id: crypto.randomUUID(),
      company_id: company.id,
      membership_id: membershipId,
      role_id: role.id,
    });
  }
  return knex('users').where({ id: userId }).first();
}

async function buildFixtures() {
  const company = await knex('companies').where({ code: 'KFC', is_active: true }).first();
  check(company, 'KFC company exists');
  const roleRows = await knex('roles').where({ company_id: company.id, is_active: true });
  const roleByCode = new Map(roleRows.map((role) => [role.code, role]));

  await createFixtureUser(company, roleByCode, adminEmail, 'Postman', 'Admin', ADMIN_PASSWORD, ['SYSTEM_ADMIN', 'HR_ADMIN']);
  await createFixtureUser(company, roleByCode, setupEmail, 'Postman', 'Setup', SETUP_PASSWORD, ['SYSTEM_ADMIN', 'HR_ADMIN']);

  // Setup admin: sign in, enrol MFA, build the linked employee user through the API.
  const setup = new Session('setup');
  let res = await setup.login(setupEmail, SETUP_PASSWORD);
  check(res.status === 200 && res.body.data.mfa_enrollment_required === true, 'setup admin login asks for MFA enrolment');
  await setup.enrollMfa();
  await setup.selectCompany(company.public_id);

  const employeeRole = roleByCode.get('EMPLOYEE');
  res = await setup.api('POST', '/users', {
    body: {
      email: employeeEmail,
      password: EMP_PASSWORD,
      first_name: 'Postman',
      last_name: 'Employee',
      role_public_ids: [employeeRole.public_id],
    },
  });
  check(res.status === 201, `create employee user: ${JSON.stringify(res.body)}`);
  const employeeUserPublicId = res.body.data.public_id;

  res = await setup.api('GET', '/employment-types');
  check(res.status === 200, 'list employment types');
  const employmentType = res.body.data.find((t) => t.code === 'PERMANENT') || res.body.data[0];
  res = await setup.api('GET', '/branches');
  check(res.status === 200 && res.body.data.length > 0, 'list branches');
  const branch = res.body.data[0];
  res = await setup.api('GET', '/departments');
  check(res.status === 200 && res.body.data.length > 0, 'list departments');
  const department = res.body.data.find((d) => d.code === 'HR') || res.body.data[0];
  res = await setup.api('GET', '/designations');
  check(res.status === 200, 'list designations');
  let designation = res.body.data[0];
  if (!designation) {
    res = await setup.api('POST', '/designations', { body: { name: 'HR Officer', code: 'HRO' } });
    check(res.status === 201, `create designation: ${JSON.stringify(res.body)}`);
    designation = res.body.data;
  }

  res = await setup.api('POST', '/employees', {
    body: {
      first_name: 'Postman',
      last_name: 'Employee',
      date_of_birth: '1992-03-15',
      gender: 'female',
      nationality: 'Malawian',
      national_id: `PM-EMP-${stamp}`,
    },
  });
  check(res.status === 201, `create employee: ${JSON.stringify(res.body)}`);
  const employee = res.body.data;

  res = await setup.api('POST', `/employees/${employee.public_id}/employment-records`, {
    body: {
      employment_type_public_id: employmentType.public_id,
      start_date: '2030-01-01',
      employment_status: 'active',
    },
  });
  check(res.status === 201, `create employment record: ${JSON.stringify(res.body)}`);
  const employmentRecord = res.body.data;

  res = await setup.api('POST', `/employees/${employee.public_id}/assignments`, {
    body: {
      employment_record_public_id: employmentRecord.public_id,
      branch_public_id: branch.public_id,
      department_public_id: department.public_id,
      designation_public_id: designation.public_id,
      is_primary: true,
      effective_from: '2030-01-01',
      change_reason: 'Initial assignment',
    },
  });
  check(res.status === 201, `create assignment: ${JSON.stringify(res.body)}`);

  res = await setup.api('POST', `/employees/${employee.public_id}/linked-user`, {
    body: { user_public_id: employeeUserPublicId },
  });
  check(res.status === 200, `link employee user: ${JSON.stringify(res.body)}`);

  res = await setup.api('GET', '/leave/types');
  check(res.status === 200, 'list leave types');
  const annualLeaveType = res.body.data.find((t) => t.code === 'ANNUAL');
  check(annualLeaveType, 'seeded ANNUAL leave type exists');

  res = await setup.api('POST', '/leave/allocations', {
    body: {
      employee_public_id: employee.public_id,
      leave_type_public_id: annualLeaveType.public_id,
      entitlement_days: 20,
      cycle_start_date: '2030-01-01',
      cycle_end_date: '2035-12-31',
    },
  });
  check(res.status === 201, `create leave allocation: ${JSON.stringify(res.body)}`);

  await setup.api('POST', '/auth/logout');
  setup.csrfToken = '';

  return {
    companyPublicId: company.public_id,
    employeePublicId: employee.public_id,
    employeeUserPublicId,
    annualLeaveTypePublicId: annualLeaveType.public_id,
  };
}

/**
 * Run a set of folders with Newman. The MFA code is filled in from the secret that
 * MFA Setup returns during the run (the sandbox has no crypto module for TOTP).
 */
function runNewman(collectionFile, folders, envValues, onExecution) {
  return new Promise((resolve, reject) => {
    const collection = JSON.parse(JSON.stringify(collectionFile));
    let mfaSecret = '';

    const runner = newman.run(
      {
        collection,
        environment: { name: 'postman-newman', values: envValues },
        folder: folders,
        reporters: [],
        timeoutRequest: 30000,
      },
      (err, summary) => {
        if (err) reject(err);
        else resolve({ summary, mfaCodeInjected: !!mfaSecret });
      },
    );

    runner.on('beforeRequest', (err, args) => {
      if (err) return;
      const urlPath = `/${(args.request.url.path || []).join('/')}`;
      if (!mfaSecret) return;
      if (urlPath.endsWith('/auth/mfa/enable') || urlPath.endsWith('/auth/mfa/verify')) {
        try {
          const body = JSON.parse(args.request.body.raw);
          body.code = generateTotp(mfaSecret);
          args.request.body.raw = JSON.stringify(body);
        } catch {
          // Leave the body unchanged so the failure shows in the report.
        }
      }
    });

    runner.on('request', (err, args) => {
      if (err) return;
      const urlPath = `/${(args.request.url.path || []).join('/')}`;
      if (urlPath.endsWith('/auth/mfa/setup') && args.response?.code === 200) {
        try {
          mfaSecret = JSON.parse(args.response.stream.toString()).data.secret;
        } catch {
          mfaSecret = '';
        }
      }
    });

    runner.on('done', () => {});
    runner.on('exception', (err) => {
      if (err?.error) reject(err.error);
    });

    if (onExecution) onExecution();
  });
}

function collectResults(summary, nameToFolder, records, totals) {
  for (const exec of summary.run.executions || []) {
    const name = exec.item?.name || '(unnamed)';
    const folder = nameToFolder.get(name) || '(unknown folder)';
    const assertions = exec.assertions || [];
    let passed = 0;
    let failed = 0;
    const errors = [];
    for (const assertion of assertions) {
      if (assertion.skipped) continue;
      if (assertion.error) {
        failed += 1;
        errors.push(`${assertion.assertion}: ${assertion.error.message || assertion.error.name}`);
      } else {
        passed += 1;
      }
    }
    if (exec.requestError) {
      failed += 1;
      errors.push(`request error: ${exec.requestError.message || exec.requestError.code || 'unknown'}`);
    }
    const status = exec.response ? exec.response.code : 'no response';
    records.push({
      folder,
      name,
      method: exec.request?.method || '',
      status,
      passed,
      failed,
      result: failed === 0 ? 'PASS' : 'FAIL',
      errors,
    });

    const key = folder;
    if (!totals.byFolder.has(key)) {
      totals.byFolder.set(key, { requests: 0, passed: 0, failed: 0 });
    }
    const bucket = totals.byFolder.get(key);
    bucket.requests += 1;
    bucket.passed += passed;
    bucket.failed += failed;

    totals.requests += 1;
    totals.passed += passed;
    totals.failed += failed;
  }
}

function buildReport({ records, totals, fixtures, startedAt, finishedAt, runNotes }) {
  const overallPass = totals.failed === 0 && records.length > 0;
  const lines = [];
  lines.push('# Postman collection — Newman run report');
  lines.push('');
  lines.push(`- **Result: ${overallPass ? 'PASS' : 'FAIL'}** — ${totals.passed} of ${totals.passed + totals.failed} checks passed, ${totals.failed} failed, across ${totals.requests} requests.`);
  lines.push(`- Run started: ${startedAt}`);
  lines.push(`- Run finished: ${finishedAt}`);
  lines.push(`- API base URL: \`${BASE_URL}\` (live Docker stack)`);
  lines.push('- Collection: `postman/KFC_HRMS_Backend.postman_collection.json`');
  lines.push('- Runner: `scripts/run-postman-collection.mjs` (Newman)');
  lines.push('');
  lines.push('## Fixtures created for this run');
  lines.push('');
  lines.push('| Purpose | Email | Roles / notes |');
  lines.push('|---|---|---|');
  lines.push(`| Collection admin (run as this user) | \`${adminEmail}\` | SYSTEM_ADMIN + HR_ADMIN in company KFC. No MFA before the run; the Auth folder enrols it. |`);
  lines.push(`| Setup admin (fixtures only) | \`${setupEmail}\` | SYSTEM_ADMIN + HR_ADMIN. MFA enrolled by the runner, then signed out. |`);
  lines.push(`| Linked employee user (portal folder) | \`${employeeEmail}\` | EMPLOYEE role, linked to employee \`${fixtures.employeePublicId}\`, ANNUAL allocation 20 days for 2030-01-01 to 2035-12-31. |`);
  lines.push(`| User created by the collection | \`postman.user.${stamp}@kfc.mw\` | Created in Users & Memberships with the EMPLOYEE role, updated, deactivated, activated, then password reset. |`);
  lines.push('');
  lines.push('The runner fills in the MFA code before `MFA Enable` and `MFA Verify` from the secret that `MFA Setup` returns. All other requests use the collection variables and scripts as they are.');
  lines.push('');
  lines.push('## Results by folder');
  lines.push('');
  lines.push('| Folder | Requests | Checks passed | Checks failed |');
  lines.push('|---|---:|---:|---:|');
  for (const [folder, bucket] of totals.byFolder) {
    lines.push(`| ${folder} | ${bucket.requests} | ${bucket.passed} | ${bucket.failed} |`);
  }
  lines.push(`| **Total** | **${totals.requests}** | **${totals.passed}** | **${totals.failed}** |`);
  lines.push('');
  lines.push('## Failures');
  lines.push('');
  const failedRecords = records.filter((record) => record.failed > 0);
  if (failedRecords.length === 0) {
    lines.push('None. Every request passed all of its checks.');
  } else {
    for (const record of failedRecords) {
      lines.push(`### ${record.name} (${record.folder})`);
      lines.push('');
      lines.push(`- HTTP status: ${record.status}`);
      lines.push(`- Failed checks: ${record.failed}`);
      for (const error of record.errors) lines.push(`- ${error}`);
      lines.push('');
    }
  }
  lines.push('');
  lines.push('## Request results');
  lines.push('');
  lines.push('| # | Folder | Request | Method | HTTP | Checks | Result |');
  lines.push('|---:|---|---|---|---:|---|---|');
  records.forEach((record, index) => {
    lines.push(`| ${index + 1} | ${record.folder} | ${record.name} | ${record.method} | ${record.status} | ${record.passed} passed, ${record.failed} failed | ${record.result} |`);
  });
  lines.push('');
  lines.push('## Notes');
  lines.push('');
  for (const note of runNotes) lines.push(`- ${note}`);
  lines.push('- The fixture users and the data created by the collection stay in the development database, as with the other test scripts.');
  lines.push('- The run does not touch production data. It uses only the local Docker API at the address above.');
  lines.push('');
  return lines.join('\n');
}

async function main() {
  const startedAt = new Date().toISOString();
  const health = await fetch(`${BASE_URL}/health?db=true`).catch(() => null);
  if (!health || health.status !== 200) {
    throw new Error(`API is not reachable at ${BASE_URL}. Start the Docker stack first.`);
  }
  const healthJson = await health.json();
  check(healthJson?.data?.database === 'connected', 'API health reports the database as connected');

  const fixtures = await buildFixtures();
  console.log('Fixtures ready:', { adminEmail, setupEmail, employeeEmail, newUserEmail });

  const collectionFile = JSON.parse(fs.readFileSync(collectionPath, 'utf8'));
  const nameToFolder = new Map();
  for (const folder of collectionFile.item) {
    for (const item of folder.item || []) nameToFolder.set(item.name, folder.name);
  }
  const folderNames = collectionFile.item.map((folder) => folder.name);
  const portalFolder = folderNames.find((name) => name.startsWith('Phase 4 — Employee Portal'));
  check(portalFolder, 'portal folder exists in the collection');
  const mainFolders = folderNames.filter((name) => name !== portalFolder);

  const envValues = [
    { key: 'baseUrl', value: BASE_URL },
    { key: 'adminEmail', value: adminEmail },
    { key: 'adminPassword', value: ADMIN_PASSWORD },
    { key: 'newUserEmail', value: newUserEmail },
    { key: 'newUserPassword', value: USER_PASSWORD },
    { key: 'employeeEmail', value: employeeEmail },
    { key: 'employeePassword', value: EMP_PASSWORD },
    { key: 'annualLeaveTypePublicId', value: fixtures.annualLeaveTypePublicId },
  ].map((entry) => ({ ...entry, enabled: true }));

  const records = [];
  const totals = { requests: 0, passed: 0, failed: 0, byFolder: new Map() };

  const mainRun = await runNewman(collectionFile, mainFolders, envValues);
  collectResults(mainRun.summary, nameToFolder, records, totals);
  console.log(`Main run: ${mainRun.summary.run.stats.requests.total} requests, ${mainRun.summary.run.stats.assertions.total} checks, ${mainRun.summary.run.stats.assertions.failed} failed. MFA code injected: ${mainRun.mfaCodeInjected}`);

  const portalRun = await runNewman(collectionFile, [portalFolder], envValues);
  collectResults(portalRun.summary, nameToFolder, records, totals);
  console.log(`Portal run: ${portalRun.summary.run.stats.requests.total} requests, ${portalRun.summary.run.stats.assertions.total} checks, ${portalRun.summary.run.stats.assertions.failed} failed.`);

  const finishedAt = new Date().toISOString();
  const runNotes = [
    'The collection was updated so it can run in order: in Auth, Current User (Me) and Select Active Company now run after MFA Enable; Logout, a fresh CSRF token, a second Login and MFA Verify complete the sign-in; Forgot Password and Reset Password moved to the end of Users & Memberships, after Create User; Roles & Permissions runs before Users & Memberships so the EMPLOYEE role id is available; the portal folder now starts with its own employee sign-in.',
    'The Phase 4 HR folder runs as the admin (SYSTEM_ADMIN + HR_ADMIN). HR_ADMIN covers the HR routes and SYSTEM_ADMIN adds roles.manage for the Roles folder.',
    'The portal folder runs in a separate Newman run so the employee session is clean and the annual leave type id is available from the fixtures.',
  ];

  const report = buildReport({ records, totals, fixtures, startedAt, finishedAt, runNotes });
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, report);

  console.log(`Report written: ${reportPath}`);
  console.log(`Total: ${totals.requests} requests, ${totals.passed} passed, ${totals.failed} failed.`);
  if (totals.failed > 0) {
    for (const record of records.filter((r) => r.failed > 0)) {
      console.log(`FAIL  ${record.folder} > ${record.name} [${record.status}]`);
      for (const error of record.errors) console.log(`      ${error}`);
    }
  }
  return totals.failed === 0 ? 0 : 1;
}

let exitCode = 1;
try {
  exitCode = await main();
} catch (error) {
  const cause = error.cause ? ` (${error.cause.code || ''} ${error.cause.message || ''})` : '';
  console.error('Run failed:', error.message + cause);
  exitCode = 1;
} finally {
  await knex.destroy().catch(() => {});
}
process.exit(exitCode);
