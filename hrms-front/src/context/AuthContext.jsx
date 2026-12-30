import { createContext, useContext, useState, useEffect } from 'react';
import { api } from '../api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [memberships, setMemberships] = useState([]);
  const [activeCompany, setActiveCompany] = useState(null);
  const [permissions, setPermissions] = useState([]);
  const [loading, setLoading] = useState(true);

  async function refresh() {
    const r = await api('GET', '/auth/me');
    if (r.status === 200) {
      setUser(r.body.data.user);
      setMemberships(r.body.data.memberships || []);
      setActiveCompany(r.body.data.active_company_id);
      setPermissions(r.body.data.permissions || []);
    } else {
      setUser(null);
      setMemberships([]);
      setActiveCompany(null);
      setPermissions([]);
    }
    setLoading(false);
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await refresh();
      if (cancelled) return;
    })();
    return () => { cancelled = true; };
  }, []);

  async function login(email, password) {
    await (await import('../api')).getCsrf();
    const r = await api('POST', '/auth/login', { email, password });
    if (r.status !== 200) return { ok: false, message: r.body?.message };
    if (r.body.data.mfa_required) {
      return { ok: false, mfa: true, enrollment: r.body.data.mfa_enrollment_required };
    }
    await refresh();
    return { ok: true };
  }

  async function selectCompany(companyPublicId) {
    await (await import('../api')).getCsrf();
    const r = await api('POST', '/auth/company', { company_public_id: companyPublicId });
    if (r.status !== 200) return { ok: false, message: r.body?.message };
    await refresh();
    return { ok: true };
  }

  async function logout() {
    await api('POST', '/auth/logout');
    setUser(null);
    setMemberships([]);
    setActiveCompany(null);
    setPermissions([]);
  }

  return (
    <AuthContext.Provider value={{ user, memberships, activeCompany, permissions, loading, login, selectCompany, logout, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}