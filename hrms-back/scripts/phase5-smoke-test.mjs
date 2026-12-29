/**
 * Phase 5 end-to-end smoke test.
 *
 * Usage:
 *   ADMIN_EMAIL=phase5t.admin@kfc.mw ADMIN_PASSWORD="Phase5Admin2026!" node scripts/phase5-smoke-test.mjs
 */
import assert from 'node:assert/strict';
import { generateTotp } from '../src/utils/totp.js';

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:4000/api/v1';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'phase5t.admin@kfc.mw';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'Phase5Admin2026!';

let passed = 0;
function pass(label) { passed += 1; console.log(`PASS  ${label}`); }
function fail(label, err) { console.log(`FAIL  ${label}: ${err?.message || err}`); process.exitCode = 1; }

class Session {
  constructor() { this.cookies = new Map(); this.csrfToken = ''; }
  cookieHeader() { return [...this.cookies.entries()].map(([n,v]) => `${n}=${v}`).join('; '); }
  storeCookies(response) {
    const setCookies = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
    for (const raw of setCookies) {
      const [pair, ...attrs] = raw.split(';');
      const eq = pair.indexOf('=');
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      const expired = attrs.some((a) => a.trim().toLowerCase() === 'max-age=0');
      if (!value || expired) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
  }
  async api(method, path, { body, useCsrf = true } = {}) {
    const headers = { accept: 'application/json' };
    if (this.cookies.size > 0) headers.cookie = this.cookieHeader();
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (useCsrf && this.csrfToken && !['GET','HEAD','OPTIONS'].includes(method)) headers['x-csrf-token'] = this.csrfToken;
    const response = await fetch(`${BASE_URL}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    this.storeCookies(response);
    const ct = response.headers.get('content-type') || '';
    let json = null;
    if (ct.includes('application/json')) json = await response.json();
    if (json?.data?.csrf_token) this.csrfToken = json.data.csrf_token;
    return { status: response.status, body: json };
  }
  async getCsrf() { await this.api('GET', '/auth/csrf'); }
}

async function main() {
  const admin = new Session();
  await admin.getCsrf();
  let r = await admin.api('POST', '/auth/login', { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  assert.equal(r.status, 200);
  let secret;
  if (r.body.data.mfa_enrollment_required) {
    const s = await admin.api('POST', '/auth/mfa/setup');
    secret = s.body.data.secret;
    const code = generateTotp(secret);
    await admin.getCsrf();
    r = await admin.api('POST', '/auth/mfa/enable', { body: { code } });
    assert.equal(r.status, 200);
  } else {
    // already enrolled; cannot retrieve secret; assume fresh user
    throw new Error('Admin already has MFA enrolled; use a fresh admin');
  }
  r = await admin.api('POST', '/auth/login', { body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD } });
  assert.equal(r.status, 200);
  const code2 = generateTotp(secret);
  await admin.getCsrf();
  r = await admin.api('POST', '/auth/mfa/verify', { body: { code: code2 } });
  assert.equal(r.status, 200);
  r = await admin.api('GET', '/auth/me');
  const mem = r.body.data.memberships[0];
  await admin.getCsrf();
  r = await admin.api('POST', '/auth/company', { body: { company_public_id: mem.company_public_id } });
  assert.equal(r.status, 200);

  // create approver user with HR_ADMIN role
  await admin.getCsrf();
  r = await admin.api('POST', '/users', { body: { email: 'phase5approver333@kfc.mw', password: 'Approver2026!', first_name: 'Approver', last_name: 'User', memberships: [{ company_public_id: mem.company_public_id }], role_public_ids: ['e8140317-d4f3-4ae8-9341-92ac9ca7343c'] } });
  assert.equal(r.status, 201);
  pass('approver user create');

  const approver = new Session();
  await approver.getCsrf();
  r = await approver.api('POST', '/auth/login', { body: { email: 'phase5approver333@kfc.mw', password: 'Approver2026!' } });
  assert.equal(r.status, 200);
  let apprSecret;
  if (r.body.data.mfa_enrollment_required) {
    const s = await approver.api('POST', '/auth/mfa/setup');
    apprSecret = s.body.data.secret;
    const c = generateTotp(apprSecret);
    await approver.getCsrf();
    r = await approver.api('POST', '/auth/mfa/enable', { body: { code: c } });
    assert.equal(r.status, 200);
  }
  r = await approver.api('POST', '/auth/login', { body: { email: 'phase5approver333@kfc.mw', password: 'Approver2026!' } });
  assert.equal(r.status, 200);
  if (r.body.data.mfa_required) {
    const c2 = generateTotp(apprSecret);
    await approver.getCsrf();
    r = await approver.api('POST', '/auth/mfa/verify', { body: { code: c2 } });
    assert.equal(r.status, 200);
  }
  r = await approver.api('GET', '/auth/me');
  const apprMem = r.body.data.memberships[0];
  await approver.getCsrf();
  r = await approver.api('POST', '/auth/company', { body: { company_public_id: apprMem.company_public_id } });
  assert.equal(r.status, 200);
  pass('approver session ready');

  // template
  await admin.getCsrf();
  r = await admin.api('POST', '/onboarding/templates', { body: { name: 'T', code: 'T' + Date.now(), description: 'd' } });
  assert.equal(r.status, 201); pass('template create');
  const tplId = r.body.data.public_id;
  await admin.getCsrf();
  r = await admin.api('POST', `/onboarding/templates/${tplId}/tasks`, { body: { name: 'task', task_order: 1, due_days_after_hire: 2 } });
  assert.equal(r.status, 201); pass('template task add');
  r = await admin.api('GET', `/onboarding/templates/${tplId}`);
  assert.equal(r.status, 200); pass('template get');

  // employee + employment record
  await admin.getCsrf();
  r = await admin.api('POST', '/employees', { body: { first_name: 'P5', last_name: 'Emp' + Date.now() } });
  assert.equal(r.status, 201); pass('employee create');
  const empId = r.body.data.public_id;
  r = await admin.api('GET', '/employment-types');
  const et = r.body.data[0];
  await admin.getCsrf();
  r = await admin.api('POST', `/employees/${empId}/employment-records`, { body: { employment_type_public_id: et.public_id, start_date: '2026-01-01', probation_start_date: '2026-01-01', probation_end_date: '2026-03-31' } });
  assert.equal(r.status, 201); pass('employment record create');
  const recId = r.body.data.public_id;

  // onboarding start + task complete
  await admin.getCsrf();
  r = await admin.api('POST', `/employees/${empId}/onboarding`, { body: { template_public_id: tplId, employment_record_public_id: recId, start_date: '2026-01-01' } });
  assert.equal(r.status, 201); pass('onboarding start');
  const onbId = r.body.data.public_id;
  const onbTaskId = r.body.data.tasks[0].public_id;
  await admin.getCsrf();
  r = await admin.api('PATCH', `/employees/${empId}/onboarding/${onbId}/tasks/${onbTaskId}`, { body: { status: 'completed' } });
  assert.equal(r.status, 200); pass('onboarding task complete');
  r = await admin.api('GET', `/employees/${empId}/lifecycle-events`);
  assert.equal(r.status, 200); pass('lifecycle events list');

  // probation review
  await admin.getCsrf();
  r = await admin.api('POST', `/employees/${empId}/probation-reviews`, { body: { employment_record_public_id: recId, review_date: '2026-03-31', comments: 'ok' } });
  assert.equal(r.status, 201); pass('probation review create');
  const probId = r.body.data.public_id;
  await admin.getCsrf();
  r = await admin.api('PATCH', `/probation-reviews/${probId}`, { body: { status: 'passed', comments: 'passed' } });
  assert.equal(r.status, 200); pass('probation review pass');

  // confirmation
  await admin.getCsrf();
  r = await admin.api('POST', `/employees/${empId}/confirm`, { body: { employment_record_public_id: recId, confirmation_date: '2026-04-01' } });
  assert.equal(r.status, 200); pass('confirmation');

  // employment change
  await admin.getCsrf();
  r = await admin.api('POST', `/employees/${empId}/employment-changes`, { body: { employment_record_public_id: recId, change_type: 'promotion', effective_date: '2026-05-01', details: {}, reason: 'promo' } });
  assert.equal(r.status, 201); pass('employment change create');
  const changeId = r.body.data.public_id;
  r = await admin.api('GET', `/employment-changes/${changeId}`);
  assert.equal(r.status, 200); pass('employment change get');

  // approve via approvals
  r = await admin.api('GET', '/approvals/pending?page=1&pageSize=50');
  const inst = (r.body.data || []).find((x) => x.entity_type === 'employment_change');
  if (inst) {
    await admin.getCsrf();
    r = await admin.api('POST', `/approvals/${inst.public_id}/actions`, { body: { action: 'approve', comments: 'ok' } });
    assert.equal(r.status, 200); pass('employment change approve');
  }

  // exit record
  await admin.getCsrf();
  r = await admin.api('POST', `/employees/${empId}/exit`, { body: { employment_record_public_id: recId, exit_type: 'resignation', exit_date: '2026-12-01', reason: 'bye', is_eligible_for_rehire: true } });
  assert.equal(r.status, 201); pass('exit record create');
  const exitId = r.body.data.public_id;
  const exitApprovalId = r.body.data.approval_instance_public_id;
  await admin.getCsrf();
  r = await admin.api('POST', `/exit-records/${exitId}/interviews`, { body: { interview_date: '2026-11-30', feedback: { rating: 5 } } });
  assert.equal(r.status, 201); pass('exit interview create');
  r = await admin.api('GET', `/exit-records/${exitId}/interviews`);
  assert.equal(r.status, 200); pass('exit interviews list');
  await admin.getCsrf();
  r = await admin.api('PATCH', `/exit-records/${exitId}`, { body: { clearance_status: 'completed' } });
  assert.equal(r.status, 200); pass('exit record update');

  // approve exit record via approval engine
  if (exitApprovalId) {
    await approver.getCsrf();
    r = await approver.api('POST', `/approvals/${exitApprovalId}/actions`, { body: { action: 'approve', comments: 'ok' } });
    assert.equal(r.status, 200); pass('exit record approve');
  }
  // verify employee deactivated
  r = await admin.api('GET', `/employees/${empId}`);
  assert.equal(r.status, 404); pass('employee deactivated after exit (404)');
  // verify lifecycle event written
  r = await admin.api('GET', `/employees/${empId}/lifecycle-events`);
  const exitEvent = (r.body.data || []).find((e) => e.event_type === 'resignation');
  assert.ok(exitEvent); pass('exit lifecycle event written');

  console.log(`\nPhase 5 smoke test: ${passed} checks passed`);
}

main().catch((err) => { console.error(err); process.exit(1); });
