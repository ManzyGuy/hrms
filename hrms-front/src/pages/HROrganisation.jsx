import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../api';
import Card from '../components/ui/Card';

export default function HROrganisation() {
  const [branches, setBranches] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [designations, setDesignations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('branches');

  useEffect(() => {
    (async () => {
      const [b, d, g] = await Promise.all([
        api('GET', '/branches'),
        api('GET', '/departments'),
        api('GET', '/designations'),
      ]);
      if (b.status === 200) setBranches(b.body.data || []);
      if (d.status === 200) setDepartments(d.body.data || []);
      if (g.status === 200) setDesignations(g.body.data || []);
      setLoading(false);
    })();
  }, []);

  if (loading) return <Card>Loading...</Card>;

  const tabs = [
    { key: 'branches', label: 'Branches', data: branches, name: (x) => x.name },
    { key: 'departments', label: 'Departments', data: departments, name: (x) => x.name },
    { key: 'designations', label: 'Designations', data: designations, name: (x) => x.name },
  ];
  const active = tabs.find((t) => t.key === tab);

  return (
    <div className="flex flex-col gap-gutter-lg">
      <div>
        <h1 className="font-display text-display-lg text-on-surface">Organisation Setup</h1>
        <p className="font-body text-body-md text-on-surface-variant mt-gutter-xs">Branches, departments and designations</p>
      </div>

      <div className="flex gap-gutter-sm border-b border-outline-variant">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-gutter-md py-gutter-sm font-label text-label-md transition-colors ${tab === t.key ? 'text-royal-purple border-b-2 border-royal-purple' : 'text-on-surface-variant hover:text-on-surface'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && <Card className="text-error">{error}</Card>}

      <Card>
        <ul className="flex flex-col gap-gutter-sm">
          {active.data.map((item) => (
            <li key={item.public_id} className="flex items-center justify-between border-b border-outline-variant pb-gutter-sm last:border-b-0">
              <span className="font-body text-body-md text-on-surface">{active.name(item)}</span>
              <span className="font-body text-body-sm text-on-surface-variant">{item.code || item.public_id?.slice(0, 8)}</span>
            </li>
          ))}
        </ul>
        {active.data.length === 0 && <p className="text-on-surface-variant">No records.</p>}
      </Card>
    </div>
  );
}