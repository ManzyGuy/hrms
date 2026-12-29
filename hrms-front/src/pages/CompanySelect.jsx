import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getCsrf, api } from '../api';

export default function CompanySelect() {
  const [memberships, setMemberships] = useState([]);
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    (async () => {
      const r = await api('GET', '/auth/me');
      if (r.status !== 200) {
        navigate('/');
        return;
      }
      const ms = r.body.data.memberships || [];
      setMemberships(ms);
      if (ms.length <= 1) {
        // nothing to pick; go to portal
        navigate('/portal');
      }
    })();
  }, [navigate]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!selected) {
      setError('Please select a company');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await getCsrf();
      const r = await api('POST', '/auth/company', { company_public_id: selected });
      if (r.status !== 200) {
        setError(r.body?.message || 'Company selection failed');
        setLoading(false);
        return;
      }
      navigate('/portal');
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
          <h1 className="font-display text-display-lg text-on-surface">Select Company</h1>
          <p className="font-body text-body-md text-on-surface-variant">
            You have access to multiple companies. Choose one to continue.
          </p>
        </header>

        {error && (
          <div role="alert" className="p-gutter-md rounded-DEFAULT bg-error-container text-on-error-container flex items-center gap-gutter-sm">
            <span className="material-symbols-outlined text-[20px] shrink-0" aria-hidden="true">error</span>
            <span className="font-label text-label-md">{error}</span>
          </div>
        )}

        <form className="flex flex-col gap-gutter-md" onSubmit={handleSubmit}>
          <div className="flex flex-col gap-gutter-xs">
            <label htmlFor="company" className="font-label text-label-lg text-on-surface">Company</label>
            <select
              id="company"
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
              className="rounded-DEFAULT border-outline-variant bg-surface-container-lowest font-body text-body-lg text-on-surface focus:border-royal-purple focus:ring-royal-purple"
              required
            >
              <option value="">Choose a company...</option>
              {memberships.map((m) => (
                <option key={m.company_public_id} value={m.company_public_id}>
                  {m.company_name} ({m.company_code})
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm min-h-[44px] rounded-DEFAULT bg-royal-purple text-on-royal-purple font-label text-label-lg transition-colors duration-state-change hover:bg-primary disabled:opacity-60"
          >
            {loading ? 'Selecting...' : 'Continue'}
          </button>
        </form>
      </div>
    </main>
  );
}