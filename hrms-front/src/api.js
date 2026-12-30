const BASE_URL = 'http://localhost:4000/api/v1';

let csrfToken = '';

export async function getCsrf() {
  const res = await fetch(`${BASE_URL}/auth/csrf`, { credentials: 'include' });
  const json = await res.json();
  csrfToken = json?.data?.csrf_token || '';
  return csrfToken;
}

export async function api(method, path, body) {
  if (!csrfToken && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    await getCsrf();
  }
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (csrfToken && !['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    headers['X-CSRF-Token'] = csrfToken;
  }
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    credentials: 'include',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  if (json?.data?.csrf_token) csrfToken = json.data.csrf_token;
  return { status: res.status, body: json };
}

export { BASE_URL };