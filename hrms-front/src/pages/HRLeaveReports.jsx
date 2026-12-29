import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../api';
import Card from '../components/ui/Card';

export default function HRLeaveReports() {
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    (async () => {
      const r = await api('GET', '/reports/leave');
      if (r.status === 200) setReport(r.body.data);
      else setError(r.body?.message || 'Failed to load leave report');
      setLoading(false);
    })();
  }, []);

  if (loading) return <Card>Loading leave report...</Card>;
  if (error) return <Card className="text-error">{error}</Card>;
  if (!report) return <Card>No data.</Card>;

  return (
    <div className="flex flex-col gap-gutter-lg">
      <div>
        <h1 className="font-display text-display-lg text-on-surface">Leave Reports</h1>
        <p className="font-body text-body-md text-on-surface-variant mt-gutter-xs">Leave applications and balances overview</p>
      </div>

      <Card>
        <h2 className="font-title text-title-lg text-on-surface mb-gutter-md">Status summary</h2>
        <ul className="flex flex-col gap-gutter-sm">
          {(report.status_summary || []).map((s) => (
            <li key={s.status} className="flex justify-between">
              <span className="font-body text-body-md text-on-surface">{s.status}</span>
              <span className="font-label text-label-md text-on-surface">{s.applications} apps · {s.days} days</span>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <h2 className="font-title text-title-lg text-on-surface mb-gutter-md">By leave type</h2>
        <ul className="flex flex-col gap-gutter-sm">
          {(report.by_leave_type || []).map((t) => (
            <li key={t.leave_type?.public_id || t.leave_type_name} className="flex justify-between">
              <span className="font-body text-body-md text-on-surface">{t.leave_type?.name || t.leave_type_name}</span>
              <span className="font-label text-label-md text-on-surface">
                {t.approved_days} approved · {t.pending_days} pending · {t.taken_days} taken
              </span>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <h2 className="font-title text-title-lg text-on-surface mb-gutter-md">By department</h2>
        <ul className="flex flex-col gap-gutter-sm">
          {(report.by_department || []).map((d) => (
            <li key={d.department?.public_id || d.department_name} className="flex justify-between">
              <span className="font-body text-body-md text-on-surface">{d.department?.name || d.department_name || 'Unassigned'}</span>
              <span className="font-label text-label-md text-on-surface">
                {d.employees} emp · {d.applications} apps · {d.approved_days} approved
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}