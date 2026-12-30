import { useEffect, useState } from 'react';
import { api } from '../api';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';

const EMPTY_FILTERS = {
  branch_public_id: '',
  department_public_id: '',
  leave_type_public_id: '',
  from: '',
  to: '',
};

function buildQuery(filters, { includeDates = true, extra = {} } = {}) {
  const params = new URLSearchParams();
  if (filters.branch_public_id) params.set('branch_public_id', filters.branch_public_id);
  if (filters.department_public_id) params.set('department_public_id', filters.department_public_id);
  if (filters.leave_type_public_id) params.set('leave_type_public_id', filters.leave_type_public_id);
  if (includeDates) {
    if (filters.from) params.set('from', filters.from);
    if (filters.to) params.set('to', filters.to);
  }
  for (const [key, value] of Object.entries(extra)) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  }
  return params.toString();
}

function personName(person) {
  if (!person) return '—';
  const name = [person.first_name, person.last_name].filter(Boolean).join(' ');
  return name || person.employee_number || '—';
}

function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function Stat({ label, value, hint }) {
  return (
    <div className="p-gutter-md rounded-DEFAULT border border-outline-variant bg-surface-container min-w-0">
      <p className="font-label text-label-md text-on-surface-variant">{label}</p>
      <p className="font-display text-headline-md text-royal-purple mt-gutter-xs tabular-nums">{value}</p>
      {hint && <p className="font-body text-body-sm text-on-surface-variant mt-gutter-xs">{hint}</p>}
    </div>
  );
}

function DataTable({ headers, children, testId }) {
  return (
    <div className="overflow-x-auto">
      <table id={testId} className="w-full text-left border-collapse min-w-[560px]">
        <thead>
          <tr className="border-b border-outline-variant">
            {headers.map((h) => (
              <th key={h} scope="col" className="py-gutter-sm pr-gutter-md font-label text-label-md text-on-surface-variant whitespace-nowrap">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-outline-variant">
          {children}
        </tbody>
      </table>
    </div>
  );
}

function filterSummary(report) {
  const f = report?.filters;
  if (!f) return '';
  const parts = [];
  if (f.branch?.name) parts.push(`Branch: ${f.branch.name}`);
  if (f.department?.name) parts.push(`Department: ${f.department.name}`);
  if (f.leave_type?.name) parts.push(`Leave type: ${f.leave_type.name}`);
  if (f.from || f.to) parts.push(`Dates: ${f.from || '—'} to ${f.to || '—'}`);
  return parts.join(' · ');
}

export default function HRLeaveReports() {
  const [branches, setBranches] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [leaveTypes, setLeaveTypes] = useState([]);

  const [draft, setDraft] = useState(EMPTY_FILTERS);
  const [applied, setApplied] = useState(EMPTY_FILTERS);
  const [filterError, setFilterError] = useState('');

  const [report, setReport] = useState(null);
  const [reportLoading, setReportLoading] = useState(true);
  const [reportError, setReportError] = useState('');
  const [reportReloadKey, setReportReloadKey] = useState(0);

  const [balances, setBalances] = useState([]);
  const [balanceMeta, setBalanceMeta] = useState({ page: 1, pageSize: 10, total: 0, totalPages: 0 });
  const [balancePage, setBalancePage] = useState(1);
  const [balancesLoading, setBalancesLoading] = useState(true);
  const [balancesError, setBalancesError] = useState('');
  const [balancesReloadKey, setBalancesReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [b, d, t] = await Promise.all([
        api('GET', '/branches?page=1&pageSize=100'),
        api('GET', '/departments?page=1&pageSize=100'),
        api('GET', '/leave/types?include_inactive=true'),
      ]);
      if (cancelled) return;
      if (b.status === 200) setBranches(b.body.data || []);
      if (d.status === 200) setDepartments(d.body.data || []);
      if (t.status === 200) setLeaveTypes(t.body.data || []);
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setReportLoading(true);
      setReportError('');
      try {
        const qs = buildQuery(applied);
        const r = await api('GET', `/reports/leave${qs ? `?${qs}` : ''}`);
        if (cancelled) return;
        if (r.status === 200) setReport(r.body.data);
        else setReportError(r.body?.message || 'Failed to load leave report');
      } catch (err) {
        if (!cancelled) setReportError(err?.message || 'Network error');
      } finally {
        if (!cancelled) setReportLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [applied, reportReloadKey]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setBalancesLoading(true);
      setBalancesError('');
      try {
        const qs = buildQuery(applied, { includeDates: false, extra: { page: balancePage, pageSize: 10 } });
        const r = await api('GET', `/reports/leave/balances?${qs}`);
        if (cancelled) return;
        if (r.status === 200) {
          setBalances(r.body.data?.rows || []);
          const m = r.body.meta || {};
          setBalanceMeta({
            page: m.page || balancePage,
            pageSize: m.pageSize || 10,
            total: m.total || 0,
            totalPages: m.totalPages || 0,
          });
        } else {
          setBalancesError(r.body?.message || 'Failed to load leave balance report');
        }
      } catch (err) {
        if (!cancelled) setBalancesError(err?.message || 'Network error');
      } finally {
        if (!cancelled) setBalancesLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [applied, balancePage, balancesReloadKey]);

  function handleApply(e) {
    e.preventDefault();
    if (draft.from && draft.to && draft.to < draft.from) {
      setFilterError('The to date must be on or after the from date.');
      return;
    }
    setFilterError('');
    setBalancePage(1);
    setApplied({ ...draft });
  }

  function handleReset() {
    setFilterError('');
    setDraft(EMPTY_FILTERS);
    setBalancePage(1);
    setApplied(EMPTY_FILTERS);
  }

  const summary = report?.summary;
  const appliedText = filterSummary(report);

  return (
    <div className="flex flex-col gap-gutter-lg">
      <div>
        <h1 className="font-display text-display-lg text-on-surface">Leave Reports</h1>
        <p className="font-body text-body-md text-on-surface-variant mt-gutter-xs">
          Leave applications and balances overview
        </p>
      </div>

      <Card>
        <h2 className="font-title text-title-lg text-on-surface mb-gutter-md">Filters</h2>
        <form onSubmit={handleApply} className="flex flex-col gap-gutter-md">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="report-branch" className="font-label text-label-lg text-on-surface">Branch</label>
              <select
                id="report-branch"
                value={draft.branch_public_id}
                onChange={(e) => setDraft({ ...draft, branch_public_id: e.target.value })}
                className="field-control"
              >
                <option value="">All branches</option>
                {branches.map((b) => (
                  <option key={b.public_id} value={b.public_id}>{b.name}</option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="report-department" className="font-label text-label-lg text-on-surface">Department</label>
              <select
                id="report-department"
                value={draft.department_public_id}
                onChange={(e) => setDraft({ ...draft, department_public_id: e.target.value })}
                className="field-control"
              >
                <option value="">All departments</option>
                {departments.map((d) => (
                  <option key={d.public_id} value={d.public_id}>{d.name}</option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="report-leave-type" className="font-label text-label-lg text-on-surface">Leave type</label>
              <select
                id="report-leave-type"
                value={draft.leave_type_public_id}
                onChange={(e) => setDraft({ ...draft, leave_type_public_id: e.target.value })}
                className="field-control"
              >
                <option value="">All leave types</option>
                {leaveTypes.map((t) => (
                  <option key={t.public_id} value={t.public_id}>{t.name}</option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="report-from" className="font-label text-label-lg text-on-surface">From date</label>
              <Input id="report-from" type="date" value={draft.from} onChange={(e) => setDraft({ ...draft, from: e.target.value })} />
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="report-to" className="font-label text-label-lg text-on-surface">To date</label>
              <Input id="report-to" type="date" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
            </div>
          </div>
          {filterError && <p className="font-body text-body-sm text-error" role="alert">{filterError}</p>}
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <p className="font-body text-body-sm text-on-surface-variant">
              Leave dates use the application range. Empty dates default to the current year.
            </p>
            <div className="flex gap-gutter-sm">
              <Button variant="secondary" onClick={handleReset}>Clear filters</Button>
              <Button type="submit">Apply filters</Button>
            </div>
          </div>
        </form>
      </Card>

      {reportError && <Card className="text-error" role="alert">{reportError}</Card>}

      {reportLoading ? (
        <Card><p className="font-body text-body-md text-on-surface-variant">Loading leave report...</p></Card>
      ) : !report ? null : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <p className="font-body text-body-sm text-on-surface-variant">
              {appliedText || 'Showing all leave applications for the default period'}
            </p>
            <div className="flex items-center gap-gutter-sm">
              <span className="font-body text-body-sm text-on-surface-variant">Updated {formatDateTime(report.generated_at)}</span>
              <Button variant="secondary" size="sm" onClick={() => { setReportReloadKey((k) => k + 1); setBalancesReloadKey((k) => k + 1); }}>
                Refresh
              </Button>
            </div>
          </div>

          <Card>
            <h2 className="font-title text-title-lg text-on-surface mb-gutter-md">Summary</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
              <Stat label="Applications" value={summary?.applications_total ?? 0} />
              <Stat label="Days requested" value={summary?.days_requested ?? 0} />
              <Stat label="Pending" value={summary?.pending?.applications ?? 0} hint={`${summary?.pending?.days ?? 0} days`} />
              <Stat label="Approved" value={summary?.approved?.applications ?? 0} hint={`${summary?.approved?.days ?? 0} days`} />
              <Stat label="Rejected" value={summary?.rejected?.applications ?? 0} hint={`${summary?.rejected?.days ?? 0} days`} />
              <Stat label="Returned" value={summary?.returned?.applications ?? 0} hint={`${summary?.returned?.days ?? 0} days`} />
              <Stat label="Cancelled" value={summary?.cancelled?.applications ?? 0} hint={`${summary?.cancelled?.days ?? 0} days`} />
            </div>
          </Card>

          <Card>
            <h2 className="font-title text-title-lg text-on-surface mb-gutter-md">By leave type</h2>
            {(report.by_leave_type || []).length === 0 ? (
              <p className="font-body text-body-md text-on-surface-variant">No leave applications in this period.</p>
            ) : (
              <DataTable headers={['Leave type', 'Applications', 'Approved days', 'Pending days', 'Rejected days', 'Taken days']} testId="by-leave-type-table">
                {report.by_leave_type.map((t) => (
                  <tr key={t.public_id || t.code || t.name}>
                    <td className="py-gutter-sm pr-gutter-md font-body text-body-md text-on-surface whitespace-nowrap">{t.name}</td>
                    <td className="py-gutter-sm pr-gutter-md font-body text-body-md tabular-nums">{t.applications}</td>
                    <td className="py-gutter-sm pr-gutter-md font-body text-body-md tabular-nums">{t.approved_days}</td>
                    <td className="py-gutter-sm pr-gutter-md font-body text-body-md tabular-nums">{t.pending_days}</td>
                    <td className="py-gutter-sm pr-gutter-md font-body text-body-md tabular-nums">{t.rejected_days}</td>
                    <td className="py-gutter-sm pr-gutter-md font-body text-body-md tabular-nums">{t.taken_days}</td>
                  </tr>
                ))}
              </DataTable>
            )}
          </Card>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg items-start">
            <Card>
              <h2 className="font-title text-title-lg text-on-surface mb-gutter-md">By department</h2>
              {(report.by_department || []).length === 0 ? (
                <p className="font-body text-body-md text-on-surface-variant">No department data.</p>
              ) : (
                <DataTable headers={['Department', 'Employees', 'Applications', 'Approved', 'Pending', 'Taken']} testId="by-department-table">
                  {report.by_department.map((d) => (
                    <tr key={d.public_id || d.name}>
                      <td className="py-gutter-sm pr-gutter-md font-body text-body-md text-on-surface whitespace-nowrap">{d.name || 'Unassigned'}</td>
                      <td className="py-gutter-sm pr-gutter-md font-body text-body-md tabular-nums">{d.employees}</td>
                      <td className="py-gutter-sm pr-gutter-md font-body text-body-md tabular-nums">{d.applications}</td>
                      <td className="py-gutter-sm pr-gutter-md font-body text-body-md tabular-nums">{d.approved_days}</td>
                      <td className="py-gutter-sm pr-gutter-md font-body text-body-md tabular-nums">{d.pending_days}</td>
                      <td className="py-gutter-sm pr-gutter-md font-body text-body-md tabular-nums">{d.taken_days}</td>
                    </tr>
                  ))}
                </DataTable>
              )}
            </Card>
            <Card>
              <h2 className="font-title text-title-lg text-on-surface mb-gutter-md">By branch</h2>
              {(report.by_branch || []).length === 0 ? (
                <p className="font-body text-body-md text-on-surface-variant">No branch data.</p>
              ) : (
                <DataTable headers={['Branch', 'Employees', 'Applications', 'Approved', 'Pending', 'Taken']} testId="by-branch-table">
                  {report.by_branch.map((b) => (
                    <tr key={b.public_id || b.name}>
                      <td className="py-gutter-sm pr-gutter-md font-body text-body-md text-on-surface whitespace-nowrap">{b.name || 'Unassigned'}</td>
                      <td className="py-gutter-sm pr-gutter-md font-body text-body-md tabular-nums">{b.employees}</td>
                      <td className="py-gutter-sm pr-gutter-md font-body text-body-md tabular-nums">{b.applications}</td>
                      <td className="py-gutter-sm pr-gutter-md font-body text-body-md tabular-nums">{b.approved_days}</td>
                      <td className="py-gutter-sm pr-gutter-md font-body text-body-md tabular-nums">{b.pending_days}</td>
                      <td className="py-gutter-sm pr-gutter-md font-body text-body-md tabular-nums">{b.taken_days}</td>
                    </tr>
                  ))}
                </DataTable>
              )}
            </Card>
          </div>
        </>
      )}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm mb-gutter-md">
          <div>
            <h2 className="font-title text-title-lg text-on-surface">Leave balances</h2>
            <p className="font-body text-body-sm text-on-surface-variant mt-gutter-xs">
              Balance report for the selected branch, department and leave type
            </p>
          </div>
          {!balancesLoading && !balancesError && (
            <span className="font-label text-label-md text-on-surface-variant">{balanceMeta.total} total</span>
          )}
        </div>

        {balancesError ? (
          <p className="font-body text-body-md text-error" role="alert">{balancesError}</p>
        ) : balancesLoading ? (
          <p className="font-body text-body-md text-on-surface-variant">Loading balances...</p>
        ) : balances.length === 0 ? (
          <p className="font-body text-body-md text-on-surface-variant">No leave balances found for these filters.</p>
        ) : (
          <DataTable headers={['Employee', 'Leave type', 'Cycle', 'Allocated', 'Accrued', 'Carried', 'Pending', 'Taken', 'Available']} testId="balance-report-table">
            {balances.map((row, index) => (
              <tr key={`${row.employee?.public_id}-${row.leave_type?.public_id}-${row.cycle_start_date}-${index}`}>
                <td className="py-gutter-sm pr-gutter-md font-body text-body-md text-on-surface whitespace-nowrap">
                  {personName(row.employee)}
                  {row.employee?.employee_number ? ` (${row.employee.employee_number})` : ''}
                </td>
                <td className="py-gutter-sm pr-gutter-md font-body text-body-md text-on-surface whitespace-nowrap">{row.leave_type?.name}</td>
                <td className="py-gutter-sm pr-gutter-md font-body text-body-sm text-on-surface-variant whitespace-nowrap">
                  {row.cycle_start_date} to {row.cycle_end_date}
                </td>
                <td className="py-gutter-sm pr-gutter-md font-body text-body-md tabular-nums">{row.allocated_days}</td>
                <td className="py-gutter-sm pr-gutter-md font-body text-body-md tabular-nums">{row.accrued_days}</td>
                <td className="py-gutter-sm pr-gutter-md font-body text-body-md tabular-nums">{row.carried_forward_days}</td>
                <td className="py-gutter-sm pr-gutter-md font-body text-body-md tabular-nums">{row.pending_days}</td>
                <td className="py-gutter-sm pr-gutter-md font-body text-body-md tabular-nums">{row.taken_days}</td>
                <td className="py-gutter-sm pr-gutter-md font-body text-body-md font-semibold tabular-nums text-royal-purple">{row.available_days}</td>
              </tr>
            ))}
          </DataTable>
        )}

        {balanceMeta.totalPages > 1 && (
          <div className="flex items-center justify-between gap-gutter-sm pt-gutter-md mt-gutter-md border-t border-outline-variant">
            <Button variant="secondary" size="sm" disabled={balancePage <= 1 || balancesLoading} onClick={() => setBalancePage((p) => p - 1)}>
              Previous
            </Button>
            <span className="font-body text-body-sm text-on-surface-variant">Page {balanceMeta.page} of {balanceMeta.totalPages}</span>
            <Button variant="secondary" size="sm" disabled={balancePage >= balanceMeta.totalPages || balancesLoading} onClick={() => setBalancePage((p) => p + 1)}>
              Next
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
