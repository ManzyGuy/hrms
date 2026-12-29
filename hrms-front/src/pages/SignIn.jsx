import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaPending, setMfaPending] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await login(email, password);
      if (!res.ok) {
        if (res.mfa) {
          if (res.enrollment) {
            setError('MFA enrollment required. Please contact HR Administration.');
          } else {
            setMfaPending(true);
          }
          setLoading(false);
          return;
        }
        setError(res.message || 'Sign in failed');
        setLoading(false);
        return;
      }
      // logged in; check memberships
      const r = await (await import('../api')).api('GET', '/auth/me');
      if (r.status === 200) {
        const ms = r.body.data.memberships || [];
        if (ms.length > 1 && !r.body.data.active_company_id) {
          navigate('/company-select');
        } else {
          if (ms.length === 1 && !r.body.data.active_company_id) {
            await (await import('../api')).getCsrf();
            await (await import('../api')).api('POST', '/auth/company', { company_public_id: ms[0].company_public_id });
          }
          navigate('/portal');
        }
      } else {
        navigate('/portal');
      }
    } catch (err) {
      setError(err.message || 'Network error');
    } finally {
      setLoading(false);
    }
  }

  async function handleMfa(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { getCsrf, api } = await import('../api');
      await getCsrf();
      const r = await api('POST', '/auth/mfa/verify', { code: mfaCode });
      if (r.status !== 200) {
        setError(r.body?.message || 'MFA verification failed');
        setLoading(false);
        return;
      }
      const me = await api('GET', '/auth/me');
      if (me.status === 200) {
        const ms = me.body.data.memberships || [];
        if (ms.length > 1 && !me.body.data.active_company_id) {
          navigate('/company-select');
        } else {
          if (ms.length === 1 && !me.body.data.active_company_id) {
            await getCsrf();
            await api('POST', '/auth/company', { company_public_id: ms[0].company_public_id });
          }
          navigate('/portal');
        }
      } else {
        navigate('/portal');
      }
      setMfaPending(false);
    } catch (err) {
      setError(err.message || 'Network error');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-gutter-xl bg-surface-container-low">
      <div className="w-full max-w-[440px] bg-surface-container-lowest border border-outline-variant rounded-lg p-gutter-xl flex flex-col gap-gutter-lg">
        <header className="flex flex-col items-center text-center gap-gutter-sm pb-gutter-md border-b border-outline-variant">
          <h1 className="font-display text-display-lg text-on-surface">Staff Portal Sign In</h1>
          <p className="font-body text-body-md text-on-surface-variant">
            Access your employee profile, leave requests, documents, and notices
          </p>
        </header>

        {error && (
          <div role="alert" className="p-gutter-md rounded-DEFAULT bg-error-container text-on-error-container flex items-center gap-gutter-sm">
            <span className="material-symbols-outlined text-[20px] shrink-0" aria-hidden="true">error</span>
            <span className="font-label text-label-md">{error}</span>
          </div>
        )}

        {!mfaPending ? (
          <form className="flex flex-col gap-gutter-md" onSubmit={handleSubmit}>
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="staff-id" className="font-label text-label-lg text-on-surface">Work email or Employee ID</label>
              <input
                id="staff-id"
                type="text"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="rounded-DEFAULT border-outline-variant bg-surface-container-lowest font-body text-body-lg text-on-surface focus:border-royal-purple focus:ring-royal-purple"
                required
              />
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <div className="flex items-center justify-between">
                <label htmlFor="staff-pass" className="font-label text-label-lg text-on-surface">Password</label>
                <button type="button" className="font-label text-label-md text-royal-purple hover:underline">Need activation help?</button>
              </div>
              <div className="relative">
                <input
                  id="staff-pass"
                  type={showPass ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pr-10 rounded-DEFAULT border-outline-variant bg-surface-container-lowest font-body text-body-lg text-on-surface focus:border-royal-purple focus:ring-royal-purple"
                  required
                />
                <button
                  type="button"
                  aria-label="Show password"
                  onClick={() => setShowPass((s) => !s)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container"
                >
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">{showPass ? 'visibility_off' : 'visibility'}</span>
                </button>
              </div>
            </div>

            <label className="flex items-center gap-gutter-sm cursor-pointer">
              <input type="checkbox" defaultChecked className="rounded-sm border-outline-variant text-royal-purple focus:ring-royal-purple" />
              <span className="font-body text-body-md text-on-surface-variant">Keep me signed in on this work computer</span>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm min-h-[44px] rounded-DEFAULT bg-royal-purple text-on-royal-purple font-label text-label-lg transition-colors duration-state-change hover:bg-primary disabled:opacity-60"
            >
              {loading ? 'Signing in...' : 'Sign In to Portal'}
            </button>
          </form>
        ) : (
          <form className="flex flex-col gap-gutter-md" onSubmit={handleMfa}>
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="mfa-code" className="font-label text-label-lg text-on-surface">MFA code</label>
              <input
                id="mfa-code"
                type="text"
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                className="rounded-DEFAULT border-outline-variant bg-surface-container-lowest font-body text-body-lg text-on-surface focus:border-royal-purple focus:ring-royal-purple"
                required
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm min-h-[44px] rounded-DEFAULT bg-royal-purple text-on-royal-purple font-label text-label-lg transition-colors duration-state-change hover:bg-primary disabled:opacity-60"
            >
              {loading ? 'Verifying...' : 'Verify'}
            </button>
          </form>
        )}

        <footer className="pt-gutter-md border-t border-outline-variant text-center">
          <p className="font-body text-body-md text-on-surface-variant">
            First time signing in? Use the activation link sent by HR Administration.
          </p>
        </footer>
      </div>
    </main>
  );
}