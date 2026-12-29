/**
 * End-to-end smoke test against a running API and database.
 *
 * Usage:
 *   ADMIN_EMAIL=admin@kfc.mw ADMIN_PASSWORD="Admin@Kfc2026!" node scripts/smoke-test.mjs
 *
 * Creates and deactivates a few test records in the active company.
 */
import assert from 'node:assert/strict';
import { generateTotp } from '../src/utils/totp.js';

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:4000/api/v1';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@kfc.mw';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Admin@Kfc2026!';

const cookies = new Map();
let csrfToken = '';

function cookieHeader() {
  return [...cookies.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
}

function storeCookies(response) {
  const setCookies = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
  for (const raw of setCookies) {
    const [pair, ...attrs] = raw.split(';');
    const eq = pair.indexOf('=');
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    const expired = attrs.some((attr) => attr.trim().toLowerCase() === 'max-age=0');
    if (!value || expired) cookies.delete(name);
    else cookies.set(name, value);
  }
}

async function api(method, path, { body, useCsrf = true } = {}) {
  const headers = { accept: 'application/json' };
  if (cookies.size > 0) headers.cookie = cookieHeader();
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (useCsrf && csrfToken && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    headers['x-csrf-token'] = csrfToken;
  }

  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  storeCookies(response);

  let json = null;
  try {
    json = await response.json();
  } catch {
    json = null;
  }
  return { status: response.status, body: json };
}

function pass(label) {
  console.log(`PASS  ${label}`);
}

async function main() {
  // Health
  let res = await api('GET', '/health?db=true', { useCsrf: false });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.database, 'connected');
  pass('health + database');

  // CSRF
  res = await api('GET', '/auth/csrf', { useCsrf: false });
  assert.equal(res.status, 200);
  csrfToken = res.body.data.csrf_token;
  pass('csrf token');

  // Login (admin requires MFA)
  res = await api('POST', '/auth/login', { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.data.mfa_required, true);
  csrfToken = res.body.data.csrf_token;

  // Pending MFA session cannot use protected routes
  const pending = await api('GET', '/branches');
  assert.equal(pending.status, 401);
  pass('login returns MFA challenge; pending session blocked');

  // MFA setup + enable
  let setup = await api('POST', '/auth/mfa/setup');
  if (setup.status === 409) {
    throw new Error('Admin already has MFA enrolled; use the verify flow. Reset the DB or use a fresh admin.');
  }
  assert.equal(setup.status, 200, JSON.stringify(setup.body));
  const secret = setup.body.data.secret;
  pass('mfa setup');

  res = await api('POST', '/auth/mfa/enable', { body: { code: generateTotp(secret) } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.ok(res.body.data.recovery_codes.length === 8);
  csrfToken = res.body.data.csrf_token;
  pass('mfa enable + recovery codes');

  // /auth/me
  res = await api('GET', '/auth/me');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.memberships.length, 1);
  assert.equal('membership_id' in res.body.data.memberships[0], false);
  const companyPublicId = res.body.data.memberships[0].company_public_id;
  pass('/auth/me (no numeric IDs)');

  // Select active company
  res = await api('POST', '/auth/company', { body: { company_public_id: companyPublicId } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  csrfToken = res.body.data.csrf_token;
  pass('company selection');

  // Company + seeded organisation
  res = await api('GET', '/companies/current');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.code, 'KFC');

  res = await api('GET', '/branches');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.length, 2);
  assert.equal('id' in res.body.data[0], false);

  res = await api('GET', '/departments');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.length, 5);
  pass('seed data: company, 2 branches, 5 departments');

  // Branches CRUD
  res = await api('POST', '/branches', { body: { name: 'Test Branch', code: 'TST', location: 'Test' } });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const branchId = res.body.data.public_id;

  res = await api('POST', '/branches', { body: { name: 'Duplicate', code: 'TST' } });
  assert.equal(res.status, 409);
  pass('branch create + duplicate code conflict');

  res = await api('PATCH', `/branches/${branchId}`, { body: { name: 'Test Branch Updated' } });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.name, 'Test Branch Updated');
  pass('branch update');

  // Departments
  res = await api('POST', '/departments', {
    body: { name: 'Test Department', code: 'TSTD', branch_public_id: branchId },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const departmentId = res.body.data.public_id;
  assert.equal(res.body.data.branch.public_id, branchId);

  res = await api('PATCH', `/departments/${departmentId}`, { body: { name: 'Test Department Updated' } });
  assert.equal(res.status, 200);
  pass('department create/update with branch link');

  // Designations
  res = await api('POST', '/designations', { body: { name: 'ICT Officer', code: 'ICT' } });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const designationId = res.body.data.public_id;
  res = await api('GET', `/designations/${designationId}`);
  assert.equal(res.status, 200);
  pass('designation create/get');

  // Roles + permissions
  res = await api('GET', '/permissions');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.length, 31);

  res = await api('GET', '/roles');
  assert.equal(res.status, 200);
  const roles = res.body.data;
  assert.ok(roles.length >= 7);
  const hrAdminRole = roles.find((role) => role.code === 'HR_ADMIN');
  assert.ok(hrAdminRole);
  pass('roles + permission catalogue');

  res = await api('POST', '/roles', { body: { name: 'Auditor', code: 'auditor', description: 'Read-only audit' } });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const roleId = res.body.data.public_id;

  res = await api('PUT', `/roles/${roleId}/permissions`, { body: { permission_codes: ['audit.read', 'reports.workforce'] } });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.permissions.length, 2);

  res = await api('POST', `/roles/${roleId}/permissions`, { body: { permission_code: 'organisation.read' } });
  assert.equal(res.status, 201);
  assert.equal(res.body.data.permissions.length, 3);

  res = await api('DELETE', `/roles/${roleId}/permissions/organisation.read`);
  assert.equal(res.status, 200);
  assert.equal(res.body.data.permissions.length, 2);
  pass('role create + permission replace/add/remove');

  // Users + memberships
  const userEmail = `hr.admin.${Date.now()}@kfc.mw`;
  res = await api('POST', '/users', {
    body: {
      email: userEmail,
      password: 'HrAdminPass2026!',
      first_name: 'HR',
      last_name: 'Admin',
      role_public_ids: [hrAdminRole.public_id],
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const userPublicId = res.body.data.public_id;
  const membershipId = res.body.data.membership.public_id;
  assert.equal(res.body.data.membership.roles[0].code, 'HR_ADMIN');
  pass('user create with membership + role');

  res = await api('PATCH', `/users/${userPublicId}`, { body: { first_name: 'Human' } });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.first_name, 'Human');

  res = await api('GET', '/users?search=hr.admin');
  assert.equal(res.status, 200);
  assert.ok(res.body.data.some((row) => row.public_id === userPublicId));

  res = await api('GET', `/users/${userPublicId}/memberships`);
  assert.equal(res.status, 200);

  res = await api('GET', `/memberships/${membershipId}/roles`);
  assert.equal(res.status, 200);
  assert.equal(res.body.data[0].code, 'HR_ADMIN');
  pass('user update/list/memberships/roles');

  // Deactivate then reactivate
  res = await api('POST', `/users/${userPublicId}/deactivate`);
  assert.equal(res.status, 200);
  assert.equal(res.body.data.is_active, false);
  res = await api('POST', `/users/${userPublicId}/activate`);
  assert.equal(res.status, 200);
  assert.equal(res.body.data.is_active, true);
  pass('user deactivate/activate');

  // Password reset flow
  let forgot = await api('POST', '/auth/forgot-password', { body: { email: userEmail } });
  assert.equal(forgot.status, 200);
  const resetToken = forgot.body.data.reset_token;
  assert.ok(resetToken, 'reset token should be returned in development');

  res = await api('POST', '/auth/reset-password', { body: { token: resetToken, password: 'NewHrAdminPass2026!' } });
  assert.equal(res.status, 200);

  const reuse = await api('POST', '/auth/reset-password', { body: { token: resetToken, password: 'AnotherPass2026!' } });
  assert.equal(reuse.status, 400);

  const hrLogin = await api('POST', '/auth/login', { body: { email: userEmail, password: 'NewHrAdminPass2026!' } });
  assert.equal(hrLogin.status, 200, JSON.stringify(hrLogin.body));
  assert.equal(hrLogin.body.data.mfa_required, true);
  assert.equal(hrLogin.body.data.mfa_enrollment_required, true);
  csrfToken = hrLogin.body.data.csrf_token;
  pass('password reset (HR admin requires MFA on next sign-in)');

  // Return to admin: verify MFA on a new sign-in
  await api('POST', '/auth/logout');
  // Logout clears the CSRF cookie, so fetch a new token before the next POST.
  res = await api('GET', '/auth/csrf', { useCsrf: false });
  csrfToken = res.body.data.csrf_token;
  res = await api('POST', '/auth/login', { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.mfa_required, true);
  assert.equal(res.body.data.mfa_enrollment_required, false);
  csrfToken = res.body.data.csrf_token;

  res = await api('POST', '/auth/mfa/verify', { body: { code: generateTotp(secret) } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  csrfToken = res.body.data.csrf_token;
  pass('sign out + sign in with MFA verify');

  // Cleanup: deactivate temporary records
  res = await api('DELETE', `/roles/${roleId}`);
  // No DELETE route for roles; deactivate through PATCH instead
  res = await api('PATCH', `/roles/${roleId}`, { body: { is_active: false } });
  assert.equal(res.status, 200);
  res = await api('DELETE', `/departments/${departmentId}`);
  assert.equal(res.status, 200);
  res = await api('DELETE', `/branches/${branchId}`);
  assert.equal(res.status, 200);
  res = await api('DELETE', `/designations/${designationId}`);
  assert.equal(res.status, 200);
  pass('deactivate test records');

  // Logout
  res = await api('POST', '/auth/logout');
  assert.equal(res.status, 200);
  res = await api('GET', '/auth/me');
  assert.equal(res.status, 401);
  pass('logout clears session');

  console.log('\nAll smoke checks passed.');
}

main().catch((error) => {
  console.error('SMOKE TEST FAILED:', error.message);
  if (error.stack) console.error(error.stack.split('\n').slice(1, 4).join('\n'));
  process.exit(1);
});
