import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [mfaCode, setMfaCode] = useState('');
  // null | 'code' (verify existing factor) | 'enroll' (set up new factor) | 'recovery' (show recovery codes)
  const [mfaStep, setMfaStep] = useState(null);
  const [enrollment, setEnrollment] = useState(null);
  const [recoveryCodes, setRecoveryCodes] = useState([]);
  const { user, loading: authLoading, login, refresh, logout } = useAuth();
  const navigate = useNavigate();

  async function completeSignIn() {
    const { getCsrf, api } = await import('../api');
    await refresh();
    const r = await api('GET', '/auth/me');
    if (r.status === 200) {
      const ms = r.body.data.memberships || [];
      if (ms.length > 1 && !r.body.data.active_company_id) {
        navigate('/company-select');
        return;
      }
      if (ms.length === 1 && !r.body.data.active_company_id) {
        await getCsrf();
        await api('POST', '/auth/company', { company_public_id: ms[0].company_public_id });
        await refresh();
      }
    }
    navigate('/portal');
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await login(email, password);
      if (!res.ok) {
        if (res.mfa) {
          if (res.enrollment) {
            const { api } = await import('../api');
            const s = await api('POST', '/auth/mfa/setup');
            if (s.status !== 200) {
              setError(s.body?.message || 'Could not start MFA setup');
              return;
            }
            setEnrollment(s.body.data);
            setMfaCode('');
            setRecoveryCodes([]);
            setMfaStep('enroll');
          } else {
            setMfaCode('');
            setMfaStep('code');
          }
          return;
        }
        setError(res.message || 'Sign in failed');
        return;
      }
      await completeSignIn();
    } catch (err) {
      setError(err.message || 'Network error');
    } finally {
      setLoading(false);
    }
  }

  async function handleMfaVerify(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { api } = await import('../api');
      const r = await api('POST', '/auth/mfa/verify', { code: mfaCode });
      if (r.status !== 200) {
        setError(r.body?.message || 'MFA verification failed');
        return;
      }
      setMfaStep(null);
      await completeSignIn();
    } catch (err) {
      setError(err.message || 'Network error');
    } finally {
      setLoading(false);
    }
  }

  async function handleMfaEnable(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { api } = await import('../api');
      const r = await api('POST', '/auth/mfa/enable', { code: mfaCode });
      if (r.status !== 200) {
        setError(r.body?.message || 'MFA setup failed');
        return;
      }
      setRecoveryCodes(r.body.data?.recovery_codes || []);
      setMfaStep('recovery');
    } catch (err) {
      setError(err.message || 'Network error');
    } finally {
      setLoading(false);
    }
  }

  async function handleRecoveryContinue() {
    setError('');
    setLoading(true);
    try {
      await completeSignIn();
    } catch (err) {
      setError(err.message || 'Network error');
    } finally {
      setLoading(false);
    }
  }

  async function handleStartOver() {
    setError('');
    setLoading(true);
    try {
      await logout();
      setMfaStep(null);
      setEnrollment(null);
      setRecoveryCodes([]);
      setMfaCode('');
    } catch (err) {
      setError(err.message || 'Network error');
    } finally {
      setLoading(false);
    }
  }

  if (!authLoading && user) {
    return <Navigate to="/portal" replace />;
  }

  const primaryButton =
    'w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm min-h-[44px] rounded-DEFAULT bg-royal-purple text-on-royal-purple font-label text-label-lg transition-colors duration-state-change hover:bg-primary disabled:opacity-60';

  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-gutter-lg bg-surface-container-low">
      <div className="w-full max-w-[440px] bg-surface-container-lowest border border-outline-variant rounded-lg shadow-card p-gutter-xl flex flex-col gap-gutter-lg">
        <header className="flex flex-col items-center text-center gap-gutter-sm pb-gutter-md border-b border-outline-variant">
          <div className="w-12 h-12 rounded-DEFAULT bg-royal-purple flex items-center justify-center text-on-royal-purple font-display text-title-lg">
            K
          </div>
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

        {mfaStep === null && (
          <form className="flex flex-col gap-gutter-md" onSubmit={handleSubmit}>
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="staff-id" className="font-label text-label-lg text-on-surface">Work email or Employee ID</label>
              <input
                id="staff-id"
                type="text"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="field-control"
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
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="field-control pr-12"
                  required
                />
                <button
                  type="button"
                  aria-label={showPass ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPass((s) => !s)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center rounded-full text-on-surface-variant hover:bg-surface-container"
                >
                  <span className="material-symbols-outlined text-[20px]" aria-hidden="true">{showPass ? 'visibility_off' : 'visibility'}</span>
                </button>
              </div>
            </div>

            <label className="flex items-center gap-gutter-sm cursor-pointer">
              <input type="checkbox" defaultChecked className="rounded-sm border-outline-variant text-royal-purple focus:ring-royal-purple w-4 h-4" />
              <span className="font-body text-body-md text-on-surface-variant">Keep me signed in on this work computer</span>
            </label>

            <button type="submit" disabled={loading} className={primaryButton}>
              {loading ? 'Signing in...' : 'Sign In to Portal'}
            </button>
          </form>
        )}

        {mfaStep === 'code' && (
          <form className="flex flex-col gap-gutter-md" onSubmit={handleMfaVerify}>
            <p className="font-body text-body-md text-on-surface-variant">
              Enter the 6-digit code from your authenticator app.
            </p>
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="mfa-code" className="font-label text-label-lg text-on-surface">MFA code</label>
              <input
                id="mfa-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                className="field-control"
                required
              />
            </div>
            <button type="submit" disabled={loading} className={primaryButton}>
              {loading ? 'Verifying...' : 'Verify'}
            </button>
            <button type="button" disabled={loading} onClick={handleStartOver} className="font-label text-label-md text-royal-purple hover:underline self-center">
              Start over
            </button>
          </form>
        )}

        {mfaStep === 'enroll' && enrollment && (
          <form className="flex flex-col gap-gutter-md" onSubmit={handleMfaEnable}>
            <div className="flex flex-col gap-gutter-xs">
              <h2 className="font-title text-title-md text-on-surface">Set up two-step verification</h2>
              <p className="font-body text-body-md text-on-surface-variant">
                Your role needs an authenticator app. Add this account to your app, then enter the 6-digit code it shows.
              </p>
            </div>
            <div className="flex flex-col gap-gutter-xs p-gutter-md rounded-DEFAULT bg-surface-container border border-outline-variant">
              <span className="font-label text-label-md text-on-surface-variant">Setup key</span>
              <code className="font-mono text-body-md text-on-surface break-all select-all">{enrollment.secret}</code>
              {enrollment.otpauth_uri && (
                <>
                  <span className="font-label text-label-md text-on-surface-variant mt-gutter-xs">Account link</span>
                  <code className="font-mono text-body-sm text-on-surface-variant break-all select-all">{enrollment.otpauth_uri}</code>
                </>
              )}
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="mfa-enroll-code" className="font-label text-label-lg text-on-surface">6-digit code from your app</label>
              <input
                id="mfa-enroll-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                className="field-control"
                required
              />
            </div>
            <button type="submit" disabled={loading} className={primaryButton}>
              {loading ? 'Enabling...' : 'Confirm and enable MFA'}
            </button>
            <button type="button" disabled={loading} onClick={handleStartOver} className="font-label text-label-md text-royal-purple hover:underline self-center">
              Start over
            </button>
          </form>
        )}

        {mfaStep === 'recovery' && (
          <div className="flex flex-col gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <h2 className="font-title text-title-md text-on-surface">Save your recovery codes</h2>
              <p className="font-body text-body-md text-on-surface-variant">
                MFA is now enabled. Use one of these codes if you lose your authenticator app. Each code works once and will not be shown again.
              </p>
            </div>
            <ul className="grid grid-cols-2 gap-gutter-sm p-gutter-md rounded-DEFAULT bg-surface-container border border-outline-variant font-mono text-body-md text-on-surface">
              {recoveryCodes.map((code) => (
                <li key={code} className="select-all">{code}</li>
              ))}
            </ul>
            <button type="button" disabled={loading} onClick={handleRecoveryContinue} className={primaryButton}>
              {loading ? 'Loading...' : 'I have saved my codes — continue'}
            </button>
          </div>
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
