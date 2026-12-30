import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import Card from '../components/ui/Card';
import Input from '../components/ui/Input';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';

export default function HREmployees() {
  const navigate = useNavigate();
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  async function load(q = '') {
    const r = await api('GET', `/employees?search=${encodeURIComponent(q)}&page=1&pageSize=50`);
    if (r.status === 200) setEmployees(r.body.data || []);
    else setError(r.body?.message || 'Failed to load employees');
    setLoading(false);
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await load();
      if (cancelled) return;
    })();
    return () => { cancelled = true; };
  }, []);

  return (
    <div className="flex flex-col gap-gutter-lg">
      <div className="flex items-center justify-between flex-wrap gap-gutter-sm">
        <div>
          <h1 className="font-display text-display-lg text-on-surface">Employee Directory</h1>
          <p className="font-body text-body-md text-on-surface-variant mt-gutter-xs">Search and manage employee records</p>
        </div>
        <Button onClick={() => navigate('/hr/employees/new')}>New Employee</Button>
      </div>

      <div className="flex gap-gutter-sm mb-gutter-md">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name or employee number"
        />
        <Button onClick={() => load(search)}>Search</Button>
      </div>

      {error && <Card className="text-error">{error}</Card>}
      {loading ? <Card>Loading...</Card> : (
        <Card>
          <ul className="flex flex-col gap-gutter-sm">
            {employees.map((e) => (
              <li key={e.public_id} className="border-b border-outline-variant pb-gutter-sm last:border-b-0 flex items-center justify-between py-gutter-md">
                <div>
                  <p className="font-body text-body-md text-on-surface">{e.full_name}</p>
                  <p className="font-body text-body-sm text-on-surface-variant">
                    {e.employee_number} · {e.current_assignment?.designation?.name || '—'} · {e.current_assignment?.branch?.name || '—'}
                  </p>
                </div>
                <div className="flex items-center gap-gutter-sm">
                  <Badge variant={e.is_active ? 'success' : 'neutral'}>{e.is_active ? 'Active' : 'Inactive'}</Badge>
                  <Button variant="secondary" size="sm" onClick={() => navigate(`/hr/employees/${e.public_id}/lifecycle`)}>Lifecycle</Button>
                  <Button variant="secondary" size="sm" onClick={() => navigate(`/hr/employees/${e.public_id}/edit`)}>Edit</Button>
                </div>
              </li>
            ))}
          </ul>
          {employees.length === 0 && <p className="text-on-surface-variant text-body-sm">No employees found.</p>}
        </Card>
      )}
    </div>
  );
}