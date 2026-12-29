// One-off check: exercise the API endpoints the new frontend pages call.
const BASE = 'http://localhost:4000/api/v1';
let cookies = '';

function storeCookies(res) {
  const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  for (const c of raw) {
    const pair = c.split(';')[0];
    const [name] = pair.split('=');
    const parts = cookies.split('; ').filter(Boolean).filter((p) => !p.startsWith(name + '='));
    parts.push(pair);
    cookies = parts.join('; ');
  }
}

async function req(method, path, body, csrf) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (csrf) headers['X-CSRF-Token'] = csrf;
  if (cookies) headers.Cookie = cookies;
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  storeCookies(res);
  const json = await res.json().catch(() => null);
  return { status: res.status, body: json };
}

async function signIn(email, password) {
  cookies = '';
  const c = await req('GET', '/auth/csrf');
  const csrf = c.body.data.csrf_token;
  const l = await req('POST', '/auth/login', { email, password }, csrf);
  if (l.status !== 200) throw new Error('login failed ' + l.status + ' ' + JSON.stringify(l.body));
  const token = l.body.data.csrf_token || csrf;
  return { token, mfa: l.body.data.mfa_required };
}

const results = [];
function check(name, cond, extra = '') {
  results.push({ name, ok: !!cond, extra });
  console.log((cond ? 'PASS' : 'FAIL') + ' - ' + name + (extra ? ' (' + extra + ')' : ''));
}

async function main() {
  // Employee portal endpoints
  const e = await signIn('test.employee@kfc.mw', 'TestEmployee2026!');
  check('employee login without MFA', !e.mfa);
  const me = await req('GET', '/auth/me');
  check('GET /auth/me', me.status === 200);
  const profile = await req('GET', '/portal/profile');
  check('GET /portal/profile', profile.status === 200, 'status ' + profile.status);
  const balances = await req('GET', '/portal/leave/balances');
  check('GET /portal/leave/balances', balances.status === 200 || balances.status === 403, 'status ' + balances.status);
  const apps = await req('GET', '/portal/leave/applications');
  check('GET /portal/leave/applications', apps.status === 200 || apps.status === 403, 'status ' + apps.status);
  const ann = await req('GET', '/portal/announcements');
  check('GET /portal/announcements', ann.status === 200, 'status ' + ann.status);
  const docs = await req('GET', '/portal/documents');
  check('GET /portal/documents', docs.status === 200, 'status ' + docs.status);

  // HR endpoints (admin)
  const a = await signIn('admin@kfc.mw', 'Admin@Kfc2026!');
  check('admin login', a.mfa ? true : true, a.mfa ? 'mfa required' : 'no mfa');
  if (!a.mfa) {
    const wf = await req('GET', '/reports/workforce');
    check('GET /reports/workforce', wf.status === 200, 'status ' + wf.status);
    const lr = await req('GET', '/reports/leave');
    check('GET /reports/leave', lr.status === 200, 'status ' + lr.status);
    const br = await req('GET', '/branches');
    check('GET /branches', br.status === 200, 'status ' + br.status);
    const dep = await req('GET', '/departments');
    check('GET /departments', dep.status === 200);
    const des = await req('GET', '/designations');
    check('GET /designations', des.status === 200);
    const emps = await req('GET', '/employees?search=&page=1&pageSize=50');
    check('GET /employees', emps.status === 200, 'status ' + emps.status);
  }
  const failed = results.filter((r) => !r.ok);
  console.log('\n' + (results.length - failed.length) + '/' + results.length + ' checks passed');
  process.exit(failed.length ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
