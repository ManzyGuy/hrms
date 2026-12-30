import { useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';

const ENTITY_LABELS = {
  leave_application: 'Leave application',
  profile_correction_request: 'Profile correction',
  employment_change: 'Employment change',
  employee_exit: 'Employee exit',
};

function entityLabel(type) {
  return ENTITY_LABELS[type] || String(type || 'Request').replace(/_/g, ' ');
}

function personName(person) {
  if (!person) return '—';
  if (person.full_name) return person.full_name;
  const name = [person.first_name, person.last_name].filter(Boolean).join(' ');
  return name || person.email || '—';
}

function statusVariant(status) {
  if (status === 'approved' || status === 'completed') return 'success';
  if (status === 'rejected' || status === 'cancelled') return 'error';
  if (status === 'pending') return 'warning';
  return 'neutral';
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function Row({ label, children }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-gutter-xs py-gutter-xs border-b border-outline-variant last:border-b-0">
      <dt className="font-label text-label-md text-on-surface-variant">{label}</dt>
      <dd className="font-body text-body-md text-on-surface sm:text-right min-w-0">{children}</dd>
    </div>
  );
}

function RequestContext({ context }) {
  if (!context) return null;
  const { type, data } = context;
  if (!data) return null;

  if (type === 'leave_application') {
    return (
      <div>
        <h3 className="font-title text-title-md text-on-surface mb-gutter-sm">Leave request</h3>
        <dl className="flex flex-col">
          <Row label="Employee">
            {personName(data.employee)}
            {data.employee?.employee_number ? ` (${data.employee.employee_number})` : ''}
          </Row>
          <Row label="Leave type">{data.leave_type?.name || '—'}</Row>
          <Row label="Dates">{data.start_date} to {data.end_date}</Row>
          <Row label="Total days">{data.total_days ?? '—'}</Row>
          <Row label="Reason">{data.reason || 'No reason provided'}</Row>
        </dl>
      </div>
    );
  }

  if (type === 'profile_correction_request') {
    return (
      <div>
        <h3 className="font-title text-title-md text-on-surface mb-gutter-sm">Profile correction</h3>
        <dl className="flex flex-col">
          <Row label="Employee">{personName(data.employee)}</Row>
          <Row label="Field">{data.field_name || '—'}</Row>
          <Row label="Proposed value">{data.proposed_value ?? '—'}</Row>
          <Row label="Reason">{data.reason || '—'}</Row>
        </dl>
      </div>
    );
  }

  if (type === 'employment_change') {
    return (
      <div>
        <h3 className="font-title text-title-md text-on-surface mb-gutter-sm">Employment change</h3>
        <dl className="flex flex-col">
          {data.employee && <Row label="Employee">{personName(data.employee)}</Row>}
          {data.change_type && <Row label="Change type">{String(data.change_type).replace(/_/g, ' ')}</Row>}
          {data.effective_date && <Row label="Effective date">{data.effective_date}</Row>}
          {data.reason && <Row label="Reason">{data.reason}</Row>}
        </dl>
      </div>
    );
  }

  return null;
}

export default function HRApprovals() {
  const { permissions } = useAuth();
  const canAct = (permissions || []).includes('approvals.act');

  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 0 });
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selected, setSelected] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [context, setContext] = useState(null);
  const [comments, setComments] = useState('');
  const [acting, setActing] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const r = await api('GET', `/approvals/pending?page=${page}&pageSize=20`);
        if (cancelled) return;
        if (r.status === 200) {
          setItems(r.body.data || []);
          const m = r.body.meta || {};
          setMeta({
            page: m.page || page,
            pageSize: m.pageSize || 20,
            total: m.total || 0,
            totalPages: m.totalPages || 0,
          });
        } else {
          setError(r.body?.message || 'Failed to load pending approvals');
        }
      } catch (err) {
        if (!cancelled) setError(err?.message || 'Network error');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [page, refreshKey]);

  async function openDetail(item) {
    setSelected(item);
    setContext(null);
    setComments('');
    setDetailError('');
    setActionMessage('');
    setActionError('');
    setDetailLoading(true);
    try {
      const r = await api('GET', `/approvals/${item.public_id}`);
      if (r.status !== 200) {
        setDetailError(r.body?.message || 'Failed to load approval details');
        setDetailLoading(false);
        return;
      }
      const detail = r.body.data;
      setSelected(detail);
      if (detail.entity_public_id) {
        let path = null;
        if (detail.entity_type === 'leave_application') path = `/leave/applications/${detail.entity_public_id}`;
        else if (detail.entity_type === 'profile_correction_request') path = `/profile-corrections/${detail.entity_public_id}`;
        else if (detail.entity_type === 'employment_change') path = `/employment-changes/${detail.entity_public_id}`;
        if (path) {
          try {
            const c = await api('GET', path);
            if (c.status === 200) setContext({ type: detail.entity_type, data: c.body.data });
          } catch {
            // Context is optional; keep the approval details visible.
          }
        }
      }
    } catch (err) {
      setDetailError(err?.message || 'Network error');
    }
    setDetailLoading(false);
  }

  async function handleAction(action) {
    if (!selected) return;
    setActing(action);
    setActionMessage('');
    setActionError('');
    try {
      const r = await api('POST', `/approvals/${selected.public_id}/actions`, {
        action,
        comments: comments.trim() || null,
      });
      if (r.status === 200) {
        const label = action === 'approve' ? 'approved' : 'rejected';
        setActionMessage(`Request ${label} successfully.`);
        setComments('');
        setRefreshKey((k) => k + 1);
        const d = await api('GET', `/approvals/${selected.public_id}`);
        if (d.status === 200) setSelected(d.body.data);
      } else {
        setActionError(r.body?.message || `Failed to ${action} request`);
      }
    } catch (err) {
      setActionError(err?.message || 'Network error');
    }
    setActing('');
  }

  return (
    <div className="flex flex-col gap-gutter-lg">
      <div>
        <h1 className="font-display text-display-lg text-on-surface">Approvals</h1>
        <p className="font-body text-body-md text-on-surface-variant mt-gutter-xs">
          Requests waiting for your review
        </p>
      </div>

      {actionMessage && (
        <Card className="text-on-success-container bg-success-container border-success/20" role="status">
          {actionMessage}
        </Card>
      )}
      {actionError && (
        <Card className="text-error" role="alert">{actionError}</Card>
      )}
      {error && (
        <Card className="text-error" role="alert">{error}</Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg items-start">
        <Card>
          <div className="flex items-center justify-between gap-gutter-sm mb-gutter-md">
            <h2 className="font-title text-title-lg text-on-surface">Pending approvals</h2>
            {!loading && <span className="font-label text-label-md text-on-surface-variant">{meta.total} total</span>}
          </div>

          {loading ? (
            <p className="font-body text-body-md text-on-surface-variant">Loading...</p>
          ) : items.length === 0 ? (
            <p className="font-body text-body-md text-on-surface-variant">No pending approvals.</p>
          ) : (
            <ul className="flex flex-col gap-gutter-sm">
              {items.map((item) => {
                const active = selected?.public_id === item.public_id;
                return (
                  <li key={item.public_id}>
                    <div
                      className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-sm p-gutter-md rounded-DEFAULT border ${
                        active ? 'border-royal-purple bg-primary-tint' : 'border-outline-variant bg-surface-container'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-body text-body-md text-on-surface truncate">{entityLabel(item.entity_type)}</p>
                        <p className="font-body text-body-sm text-on-surface-variant truncate">
                          {personName(item.requested_by)} · {item.workflow?.name || 'No workflow'}
                        </p>
                        <p className="font-body text-body-sm text-on-surface-variant">
                          Submitted {formatDate(item.created_at)}
                          {item.due_at ? ` · Due ${formatDate(item.due_at)}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-gutter-sm shrink-0">
                        <Badge variant={statusVariant(item.status)}>{item.status}</Badge>
                        <Button variant="secondary" size="sm" onClick={() => openDetail(item)}>
                          Review
                        </Button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {meta.totalPages > 1 && (
            <div className="flex items-center justify-between gap-gutter-sm pt-gutter-md mt-gutter-md border-t border-outline-variant">
              <Button variant="secondary" size="sm" disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <span className="font-body text-body-sm text-on-surface-variant">Page {meta.page} of {meta.totalPages}</span>
              <Button variant="secondary" size="sm" disabled={page >= meta.totalPages || loading} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </div>
          )}
        </Card>

        <Card>
          {!selected ? (
            <p className="font-body text-body-md text-on-surface-variant">Select a request to view its details.</p>
          ) : detailLoading ? (
            <p className="font-body text-body-md text-on-surface-variant">Loading details...</p>
          ) : detailError ? (
            <p className="font-body text-body-md text-error" role="alert">{detailError}</p>
          ) : (
            <div className="flex flex-col gap-gutter-lg">
              <div className="flex items-start justify-between gap-gutter-sm">
                <div>
                  <h2 className="font-title text-title-lg text-on-surface">{entityLabel(selected.entity_type)}</h2>
                  <p className="font-body text-body-sm text-on-surface-variant">Request {selected.public_id?.slice(0, 8)}</p>
                </div>
                <Badge variant={statusVariant(selected.status)}>{selected.status}</Badge>
              </div>

              <dl className="flex flex-col">
                <Row label="Requested by">{personName(selected.requested_by)}</Row>
                <Row label="Workflow">{selected.workflow?.name || '—'}</Row>
                <Row label="Submitted">{formatDate(selected.created_at)}</Row>
                <Row label="Due">{formatDate(selected.due_at)}</Row>
                <Row label="Cycle">{selected.cycle_no ?? '—'}</Row>
              </dl>

              <RequestContext context={context} />

              {(selected.tasks || []).length > 0 && (
                <div>
                  <h3 className="font-title text-title-md text-on-surface mb-gutter-sm">Approval steps</h3>
                  <ul className="flex flex-col gap-gutter-sm">
                    {selected.tasks.map((task) => (
                      <li key={task.public_id} className="flex items-center justify-between gap-gutter-sm p-gutter-sm rounded-DEFAULT border border-outline-variant">
                        <div className="min-w-0">
                          <p className="font-body text-body-md text-on-surface">
                            {task.step?.step_name || `Step ${task.step?.step_order ?? ''}`}
                          </p>
                          <p className="font-body text-body-sm text-on-surface-variant truncate">
                            {task.assigned_user ? personName(task.assigned_user) : task.assigned_role?.name || 'Approver'}
                          </p>
                        </div>
                        <Badge variant={statusVariant(task.status)}>{task.status}</Badge>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {(selected.actions || []).length > 0 && (
                <div>
                  <h3 className="font-title text-title-md text-on-surface mb-gutter-sm">History</h3>
                  <ul className="flex flex-col gap-gutter-sm">
                    {selected.actions.map((action, index) => (
                      <li key={`${action.acted_at}-${index}`} className="flex flex-col gap-gutter-xs p-gutter-sm rounded-DEFAULT border border-outline-variant">
                        <div className="flex items-center justify-between gap-gutter-sm">
                          <span className="font-label text-label-md text-on-surface capitalize">{action.action}</span>
                          <span className="font-body text-body-sm text-on-surface-variant">{formatDate(action.acted_at)}</span>
                        </div>
                        <p className="font-body text-body-sm text-on-surface-variant">
                          {personName(action.actor)}
                          {action.step_name ? ` · ${action.step_name}` : ''}
                        </p>
                        {action.comments && (
                          <p className="font-body text-body-sm text-on-surface">{action.comments}</p>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {selected.status === 'pending' && (
                canAct ? (
                  <div className="flex flex-col gap-gutter-sm pt-gutter-md border-t border-outline-variant">
                    <label htmlFor="approval-comments" className="font-label text-label-lg text-on-surface">
                      Comments (optional)
                    </label>
                    <textarea
                      id="approval-comments"
                      value={comments}
                      onChange={(e) => setComments(e.target.value)}
                      className="textarea-control"
                      rows={3}
                      placeholder="Add a note for the requester"
                    />
                    <div className="flex flex-wrap justify-end gap-gutter-sm">
                      <Button variant="danger" disabled={Boolean(acting)} onClick={() => handleAction('reject')}>
                        {acting === 'reject' ? 'Rejecting...' : 'Reject'}
                      </Button>
                      <Button disabled={Boolean(acting)} onClick={() => handleAction('approve')}>
                        {acting === 'approve' ? 'Approving...' : 'Approve'}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="font-body text-body-sm text-on-surface-variant pt-gutter-md border-t border-outline-variant">
                    You do not have permission to act on this approval request.
                  </p>
                )
              )}

              {selected.status !== 'pending' && (
                <p className="font-body text-body-sm text-on-surface-variant pt-gutter-md border-t border-outline-variant">
                  This request is no longer pending.
                </p>
              )}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
