import { useEffect, useState } from 'react';
import { api } from '../api';
import Card from '../components/ui/Card';

export default function HRDashboard() {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      const r = await api('GET', '/reports/workforce');
      if (r.status === 200) setReport(r.body.data);
      else setError(r.body?.message || 'Failed to load dashboard');
      setLoading(false);
    })();
  }, []);

  if (loading) return <Card>Loading dashboard...</Card>;
  if (error) return <Card className="text-error">{error}</Card>;
  if (!report) return <Card>No data.</Card>;

  const formatNum = (n) => Number(n) ? n.toLocaleString('en-IN').replace(/,/g, ',') : '—';

  return (
    <div className="flex flex-col gap-gutter-lg">
      <div>
        <h1 className="font-display text-display-lg text-on-surface">HR Dashboard</h1>
        <p className="font-body text-body-md text-on-surface-variant mt-gutter-xs">Workforce overview</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-gutter-md">
        <Card>
          <p className="font-label text-label-md text-on-surface-variant">Total employees</p>
          <p className="font-display text-display-lg text-royal-purple mt-gutter-xs tabular-nums">{formatNum(report.total_employees)}</p>
        </Card>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-gutter-md">
        <Card>
          <h2 className="font-title text-title-lg text-on-surface mb-gutter-md">Headcount by branch</h2>
          <ul className="flex flex-col gap-gutter-sm">
            {(report.headcount_by_branch || []).map((b) => (
              <li key={b.public_id || b.branch?.public_id || b.branch_name} className="flex justify-between p-gutter-xs border-b border-outline-variant last:border-b-0">
                <span className="font-body text-body-md text-on-surface">{b.name || b.branch?.name || b.branch_name || 'Unknown'}</span>
                <span className="font-label text-label-md text-on-surface">{b.headcount}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <h2 className="font-title text-title-lg text-on-surface mb-gutter-md">Headcount by department</h2>
          <ul className="flex flex-col gap-gutter-sm">
            {(report.headcount_by_department || []).map((d) => (
              <li key={d.public_id || d.department?.public_id || d.department_name} className="flex justify-between p-gutter-xs border-b border-outline-variant last:border-b-0">
                <span className="font-body text-body-md text-on-surface">{d.name || d.department?.name || d.department_name || 'Unknown'}</span>
                <span className="font-label text-label-md text-on-surface">{d.headcount}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <h2 className="font-title text-title-lg text-on-surface mb-gutter-md">Headcount by employment status</h2>
          <ul className="flex flex-col gap-gutter-sm">
            {(report.headcount_by_employment_status || []).map((s) => (
              <li key={s.employment_status} className="flex justify-between p-gutter-xs border-b border-outline-variant last:border-b-0">
                <span className="font-body text-body-md text-on-surface">{s.employment_status || 'Unknown'}</span>
                <span className="font-label text-label-md text-on-surface">{s.headcount}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}