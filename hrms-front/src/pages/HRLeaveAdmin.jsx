import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';
import Input from '../components/ui/Input';

const STATUS_OPTIONS = ['', 'pending', 'approved', 'rejected', 'returned', 'cancelled'];

function statusVariant(status) {
  if (status === 'approved' || status === 'active') return 'success';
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

function personName(person) {
  if (!person) return '—';
  if (person.full_name) return person.full_name;
  const name = [person.first_name, person.last_name].filter(Boolean).join(' ');
  return name || person.employee_number || '—';
}

function CheckField({ id, label, checked, onChange }) {
  return (
    <label htmlFor={id} className="flex items-center gap-gutter-sm font-body text-body-md text-on-surface">
      <input
        id={id}
        type="checkbox"
        checked={Boolean(checked)}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-royal-purple"
      />
      <span>{label}</span>
    </label>
  );
}

function Feedback({ success, error }) {
  return (
    <>
      {success && (
        <Card className="text-on-success-container bg-success-container border-success/20" role="status">
          {success}
        </Card>
      )}
      {error && (
        <Card className="text-error" role="alert">{error}</Card>
      )}
    </>
  );
}

function InactiveToggle({ checked, onChange }) {
  return (
    <CheckField
      id="include-inactive"
      label="Show inactive"
      checked={checked}
      onChange={onChange}
    />
  );
}

// ── Applications ─────────────────────────────────────────────────────────────

function ApplicationsTab({ canManage }) {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 0 });
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams({ page: String(page), pageSize: '20' });
        if (status) params.set('status', status);
        const r = await api('GET', `/leave/applications?${params.toString()}`);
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
          setError(r.body?.message || 'Failed to load leave applications');
        }
      } catch (err) {
        if (!cancelled) setError(err?.message || 'Network error');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [page, status, reloadKey]);

  return (
    <div className="flex flex-col gap-gutter-md">
      {error && <Card className="text-error" role="alert">{error}</Card>}
      <Card>
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-gutter-md mb-gutter-md">
          <div className="flex flex-col gap-gutter-xs w-full sm:max-w-xs">
            <label htmlFor="application-status-filter" className="font-label text-label-md text-on-surface">Status</label>
            <select
              id="application-status-filter"
              value={status}
              onChange={(e) => { setStatus(e.target.value); setPage(1); }}
              className="field-control"
            >
              {STATUS_OPTIONS.map((value) => (
                <option key={value || 'all'} value={value}>{value ? value : 'All statuses'}</option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-gutter-sm">
            {!loading && <span className="font-label text-label-md text-on-surface-variant">{meta.total} total</span>}
            <Button variant="secondary" size="sm" onClick={() => setReloadKey((k) => k + 1)}>Refresh</Button>
          </div>
        </div>

        {loading ? (
          <p className="font-body text-body-md text-on-surface-variant">Loading...</p>
        ) : items.length === 0 ? (
          <p className="font-body text-body-md text-on-surface-variant">No leave applications found.</p>
        ) : (
          <ul className="flex flex-col gap-gutter-sm">
            {items.map((a) => (
              <li key={a.public_id} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-sm p-gutter-md rounded-DEFAULT border border-outline-variant bg-surface-container">
                <div className="min-w-0">
                  <p className="font-body text-body-md text-on-surface truncate">
                    {personName(a.employee)}
                    {a.employee?.employee_number ? ` (${a.employee.employee_number})` : ''}
                  </p>
                  <p className="font-body text-body-sm text-on-surface-variant">
                    {a.leave_type?.name || '—'} · {a.start_date} to {a.end_date} · {a.total_days} days
                  </p>
                  <p className="font-body text-body-sm text-on-surface-variant truncate">
                    {a.reason || 'No reason provided'}
                  </p>
                </div>
                <div className="flex items-center gap-gutter-sm shrink-0">
                  <Badge variant={statusVariant(a.status)}>{a.status}</Badge>
                  {a.status === 'pending' && (
                    <Button variant="secondary" size="sm" onClick={() => navigate('/hr/approvals')}>
                      Review in Approvals
                    </Button>
                  )}
                </div>
              </li>
            ))}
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
        {!canManage && (
          <p className="font-body text-body-sm text-on-surface-variant mt-gutter-md">
            You can view leave applications but cannot manage leave settings.
          </p>
        )}
      </Card>
    </div>
  );
}

// ── Leave types ──────────────────────────────────────────────────────────────

const EMPTY_TYPE = {
  name: '',
  code: '',
  is_paid: true,
  allows_negative_balance: false,
  requires_supporting_document: false,
};

function LeaveTypesTab({ canManage }) {
  const [items, setItems] = useState([]);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_TYPE);
  const [saving, setSaving] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const r = await api('GET', `/leave/types?include_inactive=${includeInactive}`);
        if (cancelled) return;
        if (r.status === 200) setItems(r.body.data || []);
        else setError(r.body?.message || 'Failed to load leave types');
      } catch (err) {
        if (!cancelled) setError(err?.message || 'Network error');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [includeInactive, reloadKey]);

  function startCreate() {
    setSuccess('');
    setError('');
    setEditing('new');
    setForm(EMPTY_TYPE);
  }

  function startEdit(item) {
    setSuccess('');
    setError('');
    setEditing(item.public_id);
    setForm({
      name: item.name,
      code: item.code,
      is_paid: item.is_paid,
      allows_negative_balance: item.allows_negative_balance,
      requires_supporting_document: item.requires_supporting_document,
    });
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      if (editing === 'new') {
        const r = await api('POST', '/leave/types', {
          name: form.name.trim(),
          code: form.code.trim(),
          is_paid: form.is_paid,
          allows_negative_balance: form.allows_negative_balance,
          requires_supporting_document: form.requires_supporting_document,
        });
        if (r.status === 201 || r.status === 200) {
          setSuccess('Leave type created successfully.');
          setEditing(null);
          setReloadKey((k) => k + 1);
        } else {
          setError(r.body?.message || 'Failed to create leave type');
        }
      } else {
        const r = await api('PATCH', `/leave/types/${editing}`, {
          name: form.name.trim(),
          is_paid: form.is_paid,
          allows_negative_balance: form.allows_negative_balance,
          requires_supporting_document: form.requires_supporting_document,
        });
        if (r.status === 200) {
          setSuccess('Leave type updated successfully.');
          setEditing(null);
          setReloadKey((k) => k + 1);
        } else {
          setError(r.body?.message || 'Failed to update leave type');
        }
      }
    } catch (err) {
      setError(err?.message || 'Network error');
    }
    setSaving(false);
  }

  async function handleDeactivate(item) {
    if (!window.confirm(`Deactivate leave type "${item.name}"?`)) return;
    setError('');
    setSuccess('');
    const r = await api('DELETE', `/leave/types/${item.public_id}`);
    if (r.status === 200) {
      setSuccess('Leave type deactivated successfully.');
      setReloadKey((k) => k + 1);
    } else {
      setError(r.body?.message || 'Failed to deactivate leave type');
    }
  }

  return (
    <div className="flex flex-col gap-gutter-md">
      <Feedback success={success} error={error} />

      {canManage && editing && (
        <Card>
          <h2 className="font-title text-title-lg text-on-surface mb-gutter-md">
            {editing === 'new' ? 'New leave type' : 'Edit leave type'}
          </h2>
          <form onSubmit={handleSave} className="flex flex-col gap-gutter-md">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="type-name" className="font-label text-label-lg text-on-surface">Name</label>
                <Input id="type-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="type-code" className="font-label text-label-lg text-on-surface">Code</label>
                <Input id="type-code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} disabled={editing !== 'new'} required />
              </div>
            </div>
            <div className="flex flex-wrap gap-gutter-lg">
              <CheckField id="type-paid" label="Paid leave" checked={form.is_paid} onChange={(v) => setForm({ ...form, is_paid: v })} />
              <CheckField id="type-negative" label="Allows negative balance" checked={form.allows_negative_balance} onChange={(v) => setForm({ ...form, allows_negative_balance: v })} />
              <CheckField id="type-document" label="Requires supporting document" checked={form.requires_supporting_document} onChange={(v) => setForm({ ...form, requires_supporting_document: v })} />
            </div>
            <div className="flex justify-end gap-gutter-sm">
              <Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
              <Button type="submit" disabled={saving}>{saving ? 'Saving...' : editing === 'new' ? 'Create leave type' : 'Save changes'}</Button>
            </div>
          </form>
        </Card>
      )}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm mb-gutter-md">
          <div>
            <h2 className="font-title text-title-lg text-on-surface">Leave types</h2>
            <p className="font-body text-body-sm text-on-surface-variant mt-gutter-xs">{items.length} shown</p>
          </div>
          <div className="flex items-center gap-gutter-md">
            <InactiveToggle checked={includeInactive} onChange={setIncludeInactive} />
            {canManage && <Button size="sm" onClick={startCreate}>New leave type</Button>}
          </div>
        </div>

        {loading ? (
          <p className="font-body text-body-md text-on-surface-variant">Loading...</p>
        ) : items.length === 0 ? (
          <p className="font-body text-body-md text-on-surface-variant">No leave types found.</p>
        ) : (
          <ul className="flex flex-col gap-gutter-sm">
            {items.map((item) => (
              <li key={item.public_id} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-sm p-gutter-md rounded-DEFAULT border border-outline-variant bg-surface-container">
                <div className="min-w-0">
                  <p className="font-body text-body-md text-on-surface">
                    {item.name} <span className="text-on-surface-variant">({item.code})</span>
                  </p>
                  <div className="flex flex-wrap items-center gap-gutter-xs mt-gutter-xs">
                    <Badge variant={item.is_active ? 'success' : 'neutral'}>{item.is_active ? 'active' : 'inactive'}</Badge>
                    <Badge variant={item.is_paid ? 'gold' : 'neutral'}>{item.is_paid ? 'paid' : 'unpaid'}</Badge>
                    {item.allows_negative_balance && <Badge variant="warning">negative balance</Badge>}
                    {item.requires_supporting_document && <Badge variant="primary">document required</Badge>}
                  </div>
                </div>
                {canManage && (
                  <div className="flex items-center gap-gutter-sm shrink-0">
                    <Button variant="secondary" size="sm" onClick={() => startEdit(item)}>Edit</Button>
                    {item.is_active && (
                      <Button variant="danger" size="sm" onClick={() => handleDeactivate(item)}>Deactivate</Button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

// ── Leave policies ───────────────────────────────────────────────────────────

const EMPTY_POLICY = { name: '', code: '', description: '' };

function LeavePoliciesTab({ canManage }) {
  const [items, setItems] = useState([]);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_POLICY);
  const [saving, setSaving] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const r = await api('GET', `/leave/policies?include_inactive=${includeInactive}`);
        if (cancelled) return;
        if (r.status === 200) setItems(r.body.data || []);
        else setError(r.body?.message || 'Failed to load leave policies');
      } catch (err) {
        if (!cancelled) setError(err?.message || 'Network error');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [includeInactive, reloadKey]);

  function startCreate() {
    setSuccess('');
    setError('');
    setEditing('new');
    setForm(EMPTY_POLICY);
  }

  function startEdit(item) {
    setSuccess('');
    setError('');
    setEditing(item.public_id);
    setForm({ name: item.name, code: item.code, description: item.description || '' });
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      if (editing === 'new') {
        const r = await api('POST', '/leave/policies', {
          name: form.name.trim(),
          code: form.code.trim(),
          description: form.description.trim() || null,
        });
        if (r.status === 201 || r.status === 200) {
          setSuccess('Leave policy created successfully.');
          setEditing(null);
          setReloadKey((k) => k + 1);
        } else {
          setError(r.body?.message || 'Failed to create leave policy');
        }
      } else {
        const r = await api('PATCH', `/leave/policies/${editing}`, {
          name: form.name.trim(),
          description: form.description.trim() || null,
        });
        if (r.status === 200) {
          setSuccess('Leave policy updated successfully.');
          setEditing(null);
          setReloadKey((k) => k + 1);
        } else {
          setError(r.body?.message || 'Failed to update leave policy');
        }
      }
    } catch (err) {
      setError(err?.message || 'Network error');
    }
    setSaving(false);
  }

  async function handleDeactivate(item) {
    if (!window.confirm(`Deactivate leave policy "${item.name}"?`)) return;
    setError('');
    setSuccess('');
    const r = await api('DELETE', `/leave/policies/${item.public_id}`);
    if (r.status === 200) {
      setSuccess('Leave policy deactivated successfully.');
      setReloadKey((k) => k + 1);
    } else {
      setError(r.body?.message || 'Failed to deactivate leave policy');
    }
  }

  return (
    <div className="flex flex-col gap-gutter-md">
      <Feedback success={success} error={error} />

      {canManage && editing && (
        <Card>
          <h2 className="font-title text-title-lg text-on-surface mb-gutter-md">
            {editing === 'new' ? 'New leave policy' : 'Edit leave policy'}
          </h2>
          <form onSubmit={handleSave} className="flex flex-col gap-gutter-md">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="policy-name" className="font-label text-label-lg text-on-surface">Name</label>
                <Input id="policy-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="policy-code" className="font-label text-label-lg text-on-surface">Code</label>
                <Input id="policy-code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} disabled={editing !== 'new'} required />
              </div>
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="policy-description" className="font-label text-label-lg text-on-surface">Description</label>
              <textarea
                id="policy-description"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="textarea-control"
                rows={3}
              />
            </div>
            <div className="flex justify-end gap-gutter-sm">
              <Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
              <Button type="submit" disabled={saving}>{saving ? 'Saving...' : editing === 'new' ? 'Create leave policy' : 'Save changes'}</Button>
            </div>
          </form>
        </Card>
      )}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm mb-gutter-md">
          <div>
            <h2 className="font-title text-title-lg text-on-surface">Leave policies</h2>
            <p className="font-body text-body-sm text-on-surface-variant mt-gutter-xs">{items.length} shown</p>
          </div>
          <div className="flex items-center gap-gutter-md">
            <InactiveToggle checked={includeInactive} onChange={setIncludeInactive} />
            {canManage && <Button size="sm" onClick={startCreate}>New leave policy</Button>}
          </div>
        </div>

        {loading ? (
          <p className="font-body text-body-md text-on-surface-variant">Loading...</p>
        ) : items.length === 0 ? (
          <p className="font-body text-body-md text-on-surface-variant">No leave policies found.</p>
        ) : (
          <ul className="flex flex-col gap-gutter-sm">
            {items.map((item) => (
              <li key={item.public_id} className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-gutter-sm p-gutter-md rounded-DEFAULT border border-outline-variant bg-surface-container">
                <div className="min-w-0">
                  <p className="font-body text-body-md text-on-surface">
                    {item.name} <span className="text-on-surface-variant">({item.code})</span>
                  </p>
                  {item.description && (
                    <p className="font-body text-body-sm text-on-surface-variant mt-gutter-xs">{item.description}</p>
                  )}
                  {(item.entitlements || []).length > 0 && (
                    <ul className="flex flex-wrap gap-gutter-xs mt-gutter-sm">
                      {item.entitlements.map((ent) => (
                        <li key={ent.public_id} className="font-body text-body-sm text-on-surface-variant border border-outline-variant rounded-DEFAULT px-gutter-sm py-gutter-xs bg-surface-container-lowest">
                          {ent.leave_type?.name || ent.leave_type?.code}: {ent.entitlement_days} days
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="mt-gutter-sm">
                    <Badge variant={item.is_active ? 'success' : 'neutral'}>{item.is_active ? 'active' : 'inactive'}</Badge>
                  </div>
                </div>
                {canManage && (
                  <div className="flex items-center gap-gutter-sm shrink-0">
                    <Button variant="secondary" size="sm" onClick={() => startEdit(item)}>Edit</Button>
                    {item.is_active && (
                      <Button variant="danger" size="sm" onClick={() => handleDeactivate(item)}>Deactivate</Button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

// ── Holidays ─────────────────────────────────────────────────────────────────

const EMPTY_HOLIDAY = { name: '', holiday_date: '', is_recurring: false, description: '' };

function HolidaysTab({ canManage }) {
  const [items, setItems] = useState([]);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_HOLIDAY);
  const [saving, setSaving] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const r = await api('GET', `/leave/holidays?include_inactive=${includeInactive}`);
        if (cancelled) return;
        if (r.status === 200) setItems(r.body.data || []);
        else setError(r.body?.message || 'Failed to load public holidays');
      } catch (err) {
        if (!cancelled) setError(err?.message || 'Network error');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [includeInactive, reloadKey]);

  function startCreate() {
    setSuccess('');
    setError('');
    setEditing('new');
    setForm(EMPTY_HOLIDAY);
  }

  function startEdit(item) {
    setSuccess('');
    setError('');
    setEditing(item.public_id);
    setForm({
      name: item.name,
      holiday_date: item.holiday_date,
      is_recurring: item.is_recurring,
      description: item.description || '',
    });
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const payload = {
        name: form.name.trim(),
        holiday_date: form.holiday_date,
        is_recurring: form.is_recurring,
        description: form.description.trim() || null,
      };
      const r = editing === 'new'
        ? await api('POST', '/leave/holidays', payload)
        : await api('PATCH', `/leave/holidays/${editing}`, payload);
      if (r.status === 200 || r.status === 201) {
        setSuccess(editing === 'new' ? 'Public holiday created successfully.' : 'Public holiday updated successfully.');
        setEditing(null);
        setReloadKey((k) => k + 1);
      } else {
        setError(r.body?.message || 'Failed to save public holiday');
      }
    } catch (err) {
      setError(err?.message || 'Network error');
    }
    setSaving(false);
  }

  async function handleDeactivate(item) {
    if (!window.confirm(`Deactivate public holiday "${item.name}"?`)) return;
    setError('');
    setSuccess('');
    const r = await api('DELETE', `/leave/holidays/${item.public_id}`);
    if (r.status === 200) {
      setSuccess('Public holiday deactivated successfully.');
      setReloadKey((k) => k + 1);
    } else {
      setError(r.body?.message || 'Failed to deactivate public holiday');
    }
  }

  return (
    <div className="flex flex-col gap-gutter-md">
      <Feedback success={success} error={error} />

      {canManage && editing && (
        <Card>
          <h2 className="font-title text-title-lg text-on-surface mb-gutter-md">
            {editing === 'new' ? 'New public holiday' : 'Edit public holiday'}
          </h2>
          <form onSubmit={handleSave} className="flex flex-col gap-gutter-md">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="holiday-name" className="font-label text-label-lg text-on-surface">Name</label>
                <Input id="holiday-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="holiday-date" className="font-label text-label-lg text-on-surface">Date</label>
                <Input id="holiday-date" type="date" value={form.holiday_date} onChange={(e) => setForm({ ...form, holiday_date: e.target.value })} required />
              </div>
            </div>
            <CheckField id="holiday-recurring" label="Repeats every year" checked={form.is_recurring} onChange={(v) => setForm({ ...form, is_recurring: v })} />
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="holiday-description" className="font-label text-label-lg text-on-surface">Description</label>
              <textarea
                id="holiday-description"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="textarea-control"
                rows={2}
              />
            </div>
            <div className="flex justify-end gap-gutter-sm">
              <Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
              <Button type="submit" disabled={saving}>{saving ? 'Saving...' : editing === 'new' ? 'Create holiday' : 'Save changes'}</Button>
            </div>
          </form>
        </Card>
      )}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm mb-gutter-md">
          <div>
            <h2 className="font-title text-title-lg text-on-surface">Public holidays</h2>
            <p className="font-body text-body-sm text-on-surface-variant mt-gutter-xs">{items.length} shown</p>
          </div>
          <div className="flex items-center gap-gutter-md">
            <InactiveToggle checked={includeInactive} onChange={setIncludeInactive} />
            {canManage && <Button size="sm" onClick={startCreate}>New holiday</Button>}
          </div>
        </div>

        {loading ? (
          <p className="font-body text-body-md text-on-surface-variant">Loading...</p>
        ) : items.length === 0 ? (
          <p className="font-body text-body-md text-on-surface-variant">No public holidays found.</p>
        ) : (
          <ul className="flex flex-col gap-gutter-sm">
            {items.map((item) => (
              <li key={item.public_id} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-sm p-gutter-md rounded-DEFAULT border border-outline-variant bg-surface-container">
                <div className="min-w-0">
                  <p className="font-body text-body-md text-on-surface">
                    {item.name} <span className="text-on-surface-variant">· {formatDate(item.holiday_date)}</span>
                  </p>
                  {item.description && (
                    <p className="font-body text-body-sm text-on-surface-variant mt-gutter-xs">{item.description}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-gutter-xs mt-gutter-xs">
                    <Badge variant={item.is_active ? 'success' : 'neutral'}>{item.is_active ? 'active' : 'inactive'}</Badge>
                    {item.is_recurring && <Badge variant="primary">recurring</Badge>}
                  </div>
                </div>
                {canManage && (
                  <div className="flex items-center gap-gutter-sm shrink-0">
                    <Button variant="secondary" size="sm" onClick={() => startEdit(item)}>Edit</Button>
                    {item.is_active && (
                      <Button variant="danger" size="sm" onClick={() => handleDeactivate(item)}>Deactivate</Button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

// ── Blackout periods ─────────────────────────────────────────────────────────

const EMPTY_BLACKOUT = { leave_type_public_id: '', start_date: '', end_date: '', reason: '' };

function BlackoutsTab({ canManage }) {
  const [items, setItems] = useState([]);
  const [leaveTypes, setLeaveTypes] = useState([]);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_BLACKOUT);
  const [saving, setSaving] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const [r, t] = await Promise.all([
          api('GET', `/leave/blackout-periods?include_inactive=${includeInactive}`),
          api('GET', '/leave/types?include_inactive=true'),
        ]);
        if (cancelled) return;
        if (r.status === 200) setItems(r.body.data || []);
        else setError(r.body?.message || 'Failed to load blackout periods');
        if (t.status === 200) setLeaveTypes(t.body.data || []);
      } catch (err) {
        if (!cancelled) setError(err?.message || 'Network error');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [includeInactive, reloadKey]);

  function startCreate() {
    setSuccess('');
    setError('');
    setEditing('new');
    setForm(EMPTY_BLACKOUT);
  }

  function startEdit(item) {
    setSuccess('');
    setError('');
    setEditing(item.public_id);
    setForm({
      leave_type_public_id: item.leave_type?.public_id || '',
      start_date: item.start_date,
      end_date: item.end_date,
      reason: item.reason,
    });
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const payload = {
        leave_type_public_id: form.leave_type_public_id || null,
        start_date: form.start_date,
        end_date: form.end_date,
        reason: form.reason.trim(),
      };
      const r = editing === 'new'
        ? await api('POST', '/leave/blackout-periods', payload)
        : await api('PATCH', `/leave/blackout-periods/${editing}`, payload);
      if (r.status === 200 || r.status === 201) {
        setSuccess(editing === 'new' ? 'Blackout period created successfully.' : 'Blackout period updated successfully.');
        setEditing(null);
        setReloadKey((k) => k + 1);
      } else {
        setError(r.body?.message || 'Failed to save blackout period');
      }
    } catch (err) {
      setError(err?.message || 'Network error');
    }
    setSaving(false);
  }

  async function handleDeactivate(item) {
    if (!window.confirm(`Deactivate blackout period "${item.reason}"?`)) return;
    setError('');
    setSuccess('');
    const r = await api('DELETE', `/leave/blackout-periods/${item.public_id}`);
    if (r.status === 200) {
      setSuccess('Blackout period deactivated successfully.');
      setReloadKey((k) => k + 1);
    } else {
      setError(r.body?.message || 'Failed to deactivate blackout period');
    }
  }

  return (
    <div className="flex flex-col gap-gutter-md">
      <Feedback success={success} error={error} />

      {canManage && editing && (
        <Card>
          <h2 className="font-title text-title-lg text-on-surface mb-gutter-md">
            {editing === 'new' ? 'New blackout period' : 'Edit blackout period'}
          </h2>
          <form onSubmit={handleSave} className="flex flex-col gap-gutter-md">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="blackout-leave-type" className="font-label text-label-lg text-on-surface">Leave type</label>
                <select
                  id="blackout-leave-type"
                  value={form.leave_type_public_id}
                  onChange={(e) => setForm({ ...form, leave_type_public_id: e.target.value })}
                  className="field-control"
                >
                  <option value="">All leave types</option>
                  {leaveTypes.map((lt) => (
                    <option key={lt.public_id} value={lt.public_id}>{lt.name}</option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="blackout-start" className="font-label text-label-lg text-on-surface">Start date</label>
                <Input id="blackout-start" type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} required />
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="blackout-end" className="font-label text-label-lg text-on-surface">End date</label>
                <Input id="blackout-end" type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} required />
              </div>
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="blackout-reason" className="font-label text-label-lg text-on-surface">Reason</label>
              <Input id="blackout-reason" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} required />
            </div>
            <div className="flex justify-end gap-gutter-sm">
              <Button variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
              <Button type="submit" disabled={saving}>{saving ? 'Saving...' : editing === 'new' ? 'Create blackout period' : 'Save changes'}</Button>
            </div>
          </form>
        </Card>
      )}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm mb-gutter-md">
          <div>
            <h2 className="font-title text-title-lg text-on-surface">Blackout periods</h2>
            <p className="font-body text-body-sm text-on-surface-variant mt-gutter-xs">{items.length} shown</p>
          </div>
          <div className="flex items-center gap-gutter-md">
            <InactiveToggle checked={includeInactive} onChange={setIncludeInactive} />
            {canManage && <Button size="sm" onClick={startCreate}>New blackout period</Button>}
          </div>
        </div>

        {loading ? (
          <p className="font-body text-body-md text-on-surface-variant">Loading...</p>
        ) : items.length === 0 ? (
          <p className="font-body text-body-md text-on-surface-variant">No blackout periods found.</p>
        ) : (
          <ul className="flex flex-col gap-gutter-sm">
            {items.map((item) => (
              <li key={item.public_id} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-sm p-gutter-md rounded-DEFAULT border border-outline-variant bg-surface-container">
                <div className="min-w-0">
                  <p className="font-body text-body-md text-on-surface">{item.reason}</p>
                  <p className="font-body text-body-sm text-on-surface-variant">
                    {item.start_date} to {item.end_date} · {item.leave_type?.name || 'All leave types'}
                  </p>
                  <div className="mt-gutter-xs">
                    <Badge variant={item.is_active ? 'success' : 'neutral'}>{item.is_active ? 'active' : 'inactive'}</Badge>
                  </div>
                </div>
                {canManage && (
                  <div className="flex items-center gap-gutter-sm shrink-0">
                    <Button variant="secondary" size="sm" onClick={() => startEdit(item)}>Edit</Button>
                    {item.is_active && (
                      <Button variant="danger" size="sm" onClick={() => handleDeactivate(item)}>Deactivate</Button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

// ── Allocations ──────────────────────────────────────────────────────────────

const EMPTY_ALLOCATION = {
  employee_public_id: '',
  leave_type_public_id: '',
  entitlement_days: '',
  cycle_start_date: '',
  cycle_end_date: '',
};

function AllocationsTab({ canManage }) {
  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 0 });
  const [page, setPage] = useState(1);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [employees, setEmployees] = useState([]);
  const [leaveTypes, setLeaveTypes] = useState([]);
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState(EMPTY_ALLOCATION);
  const [saving, setSaving] = useState(false);

  const [ledger, setLedger] = useState(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [ledgerError, setLedgerError] = useState('');

  const [adjustFor, setAdjustFor] = useState(null);
  const [adjustForm, setAdjustForm] = useState({ days: '', reason: '' });
  const [adjusting, setAdjusting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [e, t] = await Promise.all([
        api('GET', '/employees?page=1&pageSize=100'),
        api('GET', '/leave/types'),
      ]);
      if (cancelled) return;
      if (e.status === 200) setEmployees(e.body.data || []);
      if (t.status === 200) setLeaveTypes(t.body.data || []);
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const r = await api('GET', `/leave/allocations?page=${page}&pageSize=20&include_inactive=${includeInactive}`);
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
          setError(r.body?.message || 'Failed to load leave allocations');
        }
      } catch (err) {
        if (!cancelled) setError(err?.message || 'Network error');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [page, includeInactive, reloadKey]);

  async function openLedger(allocation) {
    setLedger(null);
    setLedgerError('');
    setLedgerLoading(true);
    setLedger({ allocation });
    try {
      const r = await api('GET', `/leave/allocations/${allocation.public_id}/ledger`);
      if (r.status === 200) {
        const data = r.body.data;
        setLedger({
          ...data,
          allocation: {
            ...data.allocation,
            employee: allocation.employee,
            leave_type: allocation.leave_type,
          },
        });
      }
      else setLedgerError(r.body?.message || 'Failed to load allocation ledger');
    } catch (err) {
      setLedgerError(err?.message || 'Network error');
    }
    setLedgerLoading(false);
  }

  function startAdjust(allocation) {
    setSuccess('');
    setError('');
    setAdjustFor(allocation);
    setAdjustForm({ days: '', reason: '' });
  }

  async function handleAdjust(e) {
    e.preventDefault();
    if (!adjustFor) return;
    setAdjusting(true);
    setError('');
    setSuccess('');
    try {
      const r = await api('POST', `/leave/allocations/${adjustFor.public_id}/adjustments`, {
        days: Number(adjustForm.days),
        reason: adjustForm.reason.trim(),
      });
      if (r.status === 200) {
        setSuccess(`Balance adjustment posted for ${personName(adjustFor.employee)} (${adjustFor.leave_type?.name}).`);
        setAdjustFor(null);
        setReloadKey((k) => k + 1);
        if (ledger?.allocation?.public_id === adjustFor.public_id) openLedger(adjustFor);
      } else {
        setError(r.body?.message || 'Failed to post adjustment');
      }
    } catch (err) {
      setError(err?.message || 'Network error');
    }
    setAdjusting(false);
  }

  async function handleCreate(e) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const r = await api('POST', '/leave/allocations', {
        employee_public_id: createForm.employee_public_id,
        leave_type_public_id: createForm.leave_type_public_id,
        entitlement_days: Number(createForm.entitlement_days),
        cycle_start_date: createForm.cycle_start_date,
        cycle_end_date: createForm.cycle_end_date,
      });
      if (r.status === 201 || r.status === 200) {
        setSuccess('Leave allocation created successfully.');
        setShowCreate(false);
        setCreateForm(EMPTY_ALLOCATION);
        setReloadKey((k) => k + 1);
      } else {
        setError(r.body?.message || 'Failed to create allocation');
      }
    } catch (err) {
      setError(err?.message || 'Network error');
    }
    setSaving(false);
  }

  return (
    <div className="flex flex-col gap-gutter-md">
      <Feedback success={success} error={error} />

      {canManage && showCreate && (
        <Card>
          <h2 className="font-title text-title-lg text-on-surface mb-gutter-md">New leave allocation</h2>
          <form onSubmit={handleCreate} className="flex flex-col gap-gutter-md">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="allocation-employee" className="font-label text-label-lg text-on-surface">Employee</label>
                <select
                  id="allocation-employee"
                  value={createForm.employee_public_id}
                  onChange={(e) => setCreateForm({ ...createForm, employee_public_id: e.target.value })}
                  className="field-control"
                  required
                >
                  <option value="">Select employee</option>
                  {employees.map((emp) => (
                    <option key={emp.public_id} value={emp.public_id}>
                      {emp.full_name || `${emp.first_name || ''} ${emp.last_name || ''}`.trim()} ({emp.employee_number})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="allocation-leave-type" className="font-label text-label-lg text-on-surface">Leave type</label>
                <select
                  id="allocation-leave-type"
                  value={createForm.leave_type_public_id}
                  onChange={(e) => setCreateForm({ ...createForm, leave_type_public_id: e.target.value })}
                  className="field-control"
                  required
                >
                  <option value="">Select leave type</option>
                  {leaveTypes.map((lt) => (
                    <option key={lt.public_id} value={lt.public_id}>{lt.name}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="allocation-days" className="font-label text-label-lg text-on-surface">Entitlement days</label>
                <Input id="allocation-days" type="number" min="0" step="0.5" value={createForm.entitlement_days} onChange={(e) => setCreateForm({ ...createForm, entitlement_days: e.target.value })} required />
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="allocation-start" className="font-label text-label-lg text-on-surface">Cycle start</label>
                <Input id="allocation-start" type="date" value={createForm.cycle_start_date} onChange={(e) => setCreateForm({ ...createForm, cycle_start_date: e.target.value })} required />
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="allocation-end" className="font-label text-label-lg text-on-surface">Cycle end</label>
                <Input id="allocation-end" type="date" value={createForm.cycle_end_date} onChange={(e) => setCreateForm({ ...createForm, cycle_end_date: e.target.value })} required />
              </div>
            </div>
            <div className="flex justify-end gap-gutter-sm">
              <Button variant="secondary" onClick={() => setShowCreate(false)}>Cancel</Button>
              <Button type="submit" disabled={saving}>{saving ? 'Saving...' : 'Create allocation'}</Button>
            </div>
          </form>
        </Card>
      )}

      {canManage && adjustFor && (
        <Card>
          <h2 className="font-title text-title-lg text-on-surface mb-gutter-md">
            Adjust balance: {personName(adjustFor.employee)} · {adjustFor.leave_type?.name}
          </h2>
          <form onSubmit={handleAdjust} className="flex flex-col gap-gutter-md">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="adjust-days" className="font-label text-label-lg text-on-surface">Days (negative to deduct)</label>
                <Input id="adjust-days" type="number" step="0.5" value={adjustForm.days} onChange={(e) => setAdjustForm({ ...adjustForm, days: e.target.value })} required />
              </div>
              <div className="flex flex-col gap-gutter-xs sm:col-span-2">
                <label htmlFor="adjust-reason" className="font-label text-label-lg text-on-surface">Reason</label>
                <Input id="adjust-reason" value={adjustForm.reason} onChange={(e) => setAdjustForm({ ...adjustForm, reason: e.target.value })} required />
              </div>
            </div>
            <div className="flex justify-end gap-gutter-sm">
              <Button variant="secondary" onClick={() => setAdjustFor(null)}>Cancel</Button>
              <Button type="submit" disabled={adjusting}>{adjusting ? 'Posting...' : 'Post adjustment'}</Button>
            </div>
          </form>
        </Card>
      )}

      {ledger && (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm mb-gutter-md">
            <div>
              <h2 className="font-title text-title-lg text-on-surface">Allocation ledger</h2>
              <p className="font-body text-body-sm text-on-surface-variant">
                {personName(ledger.allocation?.employee)} · {ledger.allocation?.cycle_start_date} to {ledger.allocation?.cycle_end_date}
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => setLedger(null)}>Close ledger</Button>
          </div>
          {ledgerLoading ? (
            <p className="font-body text-body-md text-on-surface-variant">Loading ledger...</p>
          ) : ledgerError ? (
            <p className="font-body text-body-md text-error" role="alert">{ledgerError}</p>
          ) : (ledger.ledger || []).length === 0 ? (
            <p className="font-body text-body-md text-on-surface-variant">No ledger entries.</p>
          ) : (
            <ul className="flex flex-col gap-gutter-sm">
              {ledger.ledger.map((entry, index) => (
                <li key={`${entry.transaction_date}-${index}`} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-xs p-gutter-sm rounded-DEFAULT border border-outline-variant bg-surface-container">
                  <div className="min-w-0">
                    <p className="font-body text-body-md text-on-surface capitalize">
                      {String(entry.transaction_type).replace(/_/g, ' ')}
                      <span className="text-on-surface-variant"> · {entry.transaction_date}</span>
                    </p>
                    {entry.comments && (
                      <p className="font-body text-body-sm text-on-surface-variant">{entry.comments}</p>
                    )}
                  </div>
                  <div className="text-left sm:text-right shrink-0">
                    <p className="font-label text-label-md text-on-surface tabular-nums">
                      {entry.days > 0 ? '+' : ''}{entry.days} days
                    </p>
                    <p className="font-body text-body-sm text-on-surface-variant tabular-nums">Balance after: {entry.balance_after}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm mb-gutter-md">
          <div>
            <h2 className="font-title text-title-lg text-on-surface">Leave allocations</h2>
            <p className="font-body text-body-sm text-on-surface-variant mt-gutter-xs">{meta.total} total</p>
          </div>
          <div className="flex items-center gap-gutter-md">
            <InactiveToggle checked={includeInactive} onChange={(v) => { setIncludeInactive(v); setPage(1); }} />
            {canManage && <Button size="sm" onClick={() => { setSuccess(''); setError(''); setShowCreate(true); }}>New allocation</Button>}
          </div>
        </div>

        {loading ? (
          <p className="font-body text-body-md text-on-surface-variant">Loading...</p>
        ) : items.length === 0 ? (
          <p className="font-body text-body-md text-on-surface-variant">No leave allocations found.</p>
        ) : (
          <ul className="flex flex-col gap-gutter-sm">
            {items.map((item) => (
              <li key={item.public_id} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-sm p-gutter-md rounded-DEFAULT border border-outline-variant bg-surface-container">
                <div className="min-w-0">
                  <p className="font-body text-body-md text-on-surface">
                    {personName(item.employee)}
                    {item.employee?.employee_number ? ` (${item.employee.employee_number})` : ''}
                  </p>
                  <p className="font-body text-body-sm text-on-surface-variant">
                    {item.leave_type?.name} · {item.cycle_start_date} to {item.cycle_end_date}
                  </p>
                  <p className="font-body text-body-sm text-on-surface-variant">
                    Available {item.balance?.available_days} · Allocated {item.balance?.allocated_days} · Pending {item.balance?.pending_days} · Taken {item.balance?.taken_days}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-gutter-sm shrink-0">
                  <Button variant="secondary" size="sm" onClick={() => openLedger(item)}>Ledger</Button>
                  {canManage && (
                    <Button variant="secondary" size="sm" onClick={() => startAdjust(item)}>Adjust</Button>
                  )}
                </div>
              </li>
            ))}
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
    </div>
  );
}

// ── Page ─────────────────────────────────────────────────────────────────────

export default function HRLeaveAdmin() {
  const { permissions } = useAuth();
  const canManage = (permissions || []).includes('leave.manage');
  const [tab, setTab] = useState('applications');

  const tabs = [
    { key: 'applications', label: 'Applications' },
    { key: 'types', label: 'Leave Types' },
    { key: 'policies', label: 'Policies' },
    { key: 'holidays', label: 'Holidays' },
    { key: 'blackouts', label: 'Blackout Periods' },
    { key: 'allocations', label: 'Allocations' },
  ];

  return (
    <div className="flex flex-col gap-gutter-lg">
      <div>
        <h1 className="font-display text-display-lg text-on-surface">Leave Administration</h1>
        <p className="font-body text-body-md text-on-surface-variant mt-gutter-xs">
          Leave applications, types, policies, holidays, blackout periods and allocations
        </p>
      </div>

      <div className="flex flex-wrap gap-gutter-sm border-b border-outline-variant pb-gutter-md" role="tablist" aria-label="Leave administration sections">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            aria-controls={`leave-tab-${t.key}`}
            onClick={() => setTab(t.key)}
            className={`px-gutter-md py-gutter-sm font-label text-label-md transition-colors ${
              tab === t.key
                ? 'text-royal-purple border-b-2 border-royal-purple'
                : 'text-on-surface-variant hover:text-on-surface font-medium'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div id={`leave-tab-${tab}`} role="tabpanel">
        {tab === 'applications' && <ApplicationsTab canManage={canManage} />}
        {tab === 'types' && <LeaveTypesTab canManage={canManage} />}
        {tab === 'policies' && <LeavePoliciesTab canManage={canManage} />}
        {tab === 'holidays' && <HolidaysTab canManage={canManage} />}
        {tab === 'blackouts' && <BlackoutsTab canManage={canManage} />}
        {tab === 'allocations' && <AllocationsTab canManage={canManage} />}
      </div>
    </div>
  );
}
