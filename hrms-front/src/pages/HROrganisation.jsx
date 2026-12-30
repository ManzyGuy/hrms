import { useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';

function emptyForm(fields) {
  const form = {};
  for (const field of fields) form[field.key] = '';
  return form;
}

function FieldError({ id, message }) {
  if (!message) return null;
  return (
    <p id={id} className="font-body text-body-sm text-error" role="alert">{message}</p>
  );
}

function EntityTab({ config, canManage }) {
  const { endpoint, singular, plural, fields, subtitle, lookups, lookupOptions } = config;

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');

  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(() => emptyForm(fields));
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setListError('');
      try {
        const r = await api('GET', `${endpoint}?page=1&pageSize=100`);
        if (cancelled) return;
        if (r.status === 200) setItems(r.body.data || []);
        else setListError(r.body?.message || `Failed to load ${plural}`);
      } catch (err) {
        if (!cancelled) setListError(err?.message || 'Network error');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [endpoint, plural, reloadKey]);

  function resetFormState() {
    setFieldErrors({});
    setError('');
  }

  function startCreate() {
    setSuccess('');
    resetFormState();
    setEditing('new');
    setForm(emptyForm(fields));
  }

  function startEdit(item) {
    setSuccess('');
    resetFormState();
    setEditing(item.public_id);
    const next = emptyForm(fields);
    for (const field of fields) {
      const value = item[field.key];
      next[field.key] = value === null || value === undefined ? '' : String(value);
    }
    setForm(next);
  }

  function validate() {
    const errs = {};
    for (const field of fields) {
      const value = String(form[field.key] ?? '').trim();
      if (field.required && !value) {
        errs[field.key] = `${field.label} is required.`;
      } else if (value.length > field.maxLength) {
        errs[field.key] = `${field.label} must be ${field.maxLength} characters or fewer.`;
      }
    }
    return errs;
  }

  async function handleSave(e) {
    e.preventDefault();
    const errs = validate();
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      setError('');
      return;
    }
    setFieldErrors({});
    setError('');
    setSuccess('');
    setSaving(true);
    try {
      const payload = {};
      for (const field of fields) {
        const raw = String(form[field.key] ?? '').trim();
        if (field.optionalNull) payload[field.key] = raw || null;
        else payload[field.key] = raw;
      }
      const r = editing === 'new'
        ? await api('POST', endpoint, payload)
        : await api('PATCH', `${endpoint}/${editing}`, payload);
      if (r.status === 200 || r.status === 201) {
        setSuccess(editing === 'new'
          ? `${singular} created successfully.`
          : `${singular} updated successfully.`);
        setEditing(null);
        setReloadKey((k) => k + 1);
      } else {
        const mapped = {};
        for (const item of r.body?.errors || []) {
          if (item?.field && !mapped[item.field]) mapped[item.field] = item.message;
        }
        setFieldErrors(mapped);
        setError(r.body?.message || `Failed to save ${singular.toLowerCase()}`);
      }
    } catch (err) {
      setError(err?.message || 'Network error');
    }
    setSaving(false);
  }

  async function handleDeactivate(item) {
    const label = item.name || item.title || item.public_id;
    if (!window.confirm(`Deactivate ${singular.toLowerCase()} "${label}"? This action cannot be undone from this screen.`)) return;
    setError('');
    setSuccess('');
    try {
      const r = await api('DELETE', `${endpoint}/${item.public_id}`);
      if (r.status === 200) {
        setSuccess(`${singular} deactivated successfully.`);
        setReloadKey((k) => k + 1);
      } else {
        setError(r.body?.message || `Failed to deactivate ${singular.toLowerCase()}`);
      }
    } catch (err) {
      setError(err?.message || 'Network error');
    }
  }

  return (
    <div className="flex flex-col gap-gutter-md">
      {success && (
        <Card className="text-on-success-container bg-success-container border-success/20" role="status">
          {success}
        </Card>
      )}
      {error && (
        <Card className="text-error" role="alert">{error}</Card>
      )}

      {canManage && editing && (
        <Card>
          <h2 className="font-title text-title-lg text-on-surface mb-gutter-md">
            {editing === 'new' ? `New ${singular.toLowerCase()}` : `Edit ${singular.toLowerCase()}`}
          </h2>
          <form onSubmit={handleSave} noValidate className="flex flex-col gap-gutter-md">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              {fields.map((field) => (
                <div key={field.key} className="flex flex-col gap-gutter-xs">
                  <label htmlFor={`entity-${field.key}`} className="font-label text-label-lg text-on-surface">
                    {field.label}{field.required ? '' : ' (optional)'}
                  </label>
                  {field.type === 'select' ? (
                    <select
                      id={`entity-${field.key}`}
                      value={form[field.key]}
                      onChange={(e) => setForm({ ...form, [field.key]: e.target.value })}
                      className="field-control"
                      aria-invalid={Boolean(fieldErrors[field.key])}
                      aria-describedby={fieldErrors[field.key] ? `entity-${field.key}-error` : undefined}
                    >
                      <option value="">{field.placeholder || `Select ${field.label.toLowerCase()}`}</option>
                      {(lookupOptions?.[field.key] || lookups?.[field.key] || []).map((opt) => (
                        <option key={opt.public_id} value={opt.public_id}>{opt.name}</option>
                      ))}
                    </select>
                  ) : (
                    <Input
                      id={`entity-${field.key}`}
                      value={form[field.key]}
                      onChange={(e) => setForm({ ...form, [field.key]: e.target.value })}
                      maxLength={field.maxLength}
                      aria-invalid={Boolean(fieldErrors[field.key])}
                      aria-describedby={fieldErrors[field.key] ? `entity-${field.key}-error` : undefined}
                      required={field.required}
                    />
                  )}
                  <FieldError id={`entity-${field.key}-error`} message={fieldErrors[field.key]} />
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-gutter-sm">
              <Button variant="secondary" onClick={() => { setEditing(null); resetFormState(); }}>Cancel</Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : editing === 'new' ? `Create ${singular.toLowerCase()}` : 'Save changes'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm mb-gutter-md">
          <div>
            <h2 className="font-title text-title-lg text-on-surface">{plural}</h2>
            <p className="font-body text-body-sm text-on-surface-variant mt-gutter-xs">{items.length} active</p>
          </div>
          {canManage && (
            <Button size="sm" onClick={startCreate}>New {singular.toLowerCase()}</Button>
          )}
        </div>

        {listError && <p className="font-body text-body-md text-error" role="alert">{listError}</p>}
        {loading ? (
          <p className="font-body text-body-md text-on-surface-variant">Loading...</p>
        ) : items.length === 0 ? (
          <p className="font-body text-body-md text-on-surface-variant">No {plural.toLowerCase()} found.</p>
        ) : (
          <ul className="flex flex-col gap-gutter-sm">
            {items.map((item) => (
              <li key={item.public_id} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-sm p-gutter-md rounded-DEFAULT border border-outline-variant bg-surface-container">
                <div className="min-w-0">
                  <p className="font-body text-body-md text-on-surface">
                    {item.name} <span className="text-on-surface-variant">({item.code})</span>
                  </p>
                  {subtitle && subtitle(item) && (
                    <p className="font-body text-body-sm text-on-surface-variant truncate">{subtitle(item)}</p>
                  )}
                </div>
                {canManage && (
                  <div className="flex items-center gap-gutter-sm shrink-0">
                    <Button variant="secondary" size="sm" onClick={() => startEdit(item)}>Edit</Button>
                    <Button variant="danger" size="sm" onClick={() => handleDeactivate(item)}>Deactivate</Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {!canManage && (
          <p className="font-body text-body-sm text-on-surface-variant mt-gutter-md">
            You can view {plural.toLowerCase()} but cannot change them.
          </p>
        )}
      </Card>
    </div>
  );
}

export default function HROrganisation() {
  const { permissions } = useAuth();
  const canManage = (permissions || []).includes('organisation.manage');
  const [tab, setTab] = useState('branches');
  const [branches, setBranches] = useState([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const r = await api('GET', '/branches?page=1&pageSize=100');
      if (cancelled) return;
      if (r.status === 200) setBranches(r.body.data || []);
    })();
    return () => { cancelled = true; };
  }, []);

  const configs = {
    branches: {
      key: 'branches',
      label: 'Branches',
      endpoint: '/branches',
      singular: 'Branch',
      plural: 'Branches',
      fields: [
        { key: 'name', label: 'Name', required: true, maxLength: 100 },
        { key: 'code', label: 'Code', required: true, maxLength: 50 },
        { key: 'location', label: 'Location', required: false, maxLength: 255, optionalNull: true },
      ],
      subtitle: (item) => item.location || '',
    },
    departments: {
      key: 'departments',
      label: 'Departments',
      endpoint: '/departments',
      singular: 'Department',
      plural: 'Departments',
      fields: [
        { key: 'name', label: 'Name', required: true, maxLength: 100 },
        { key: 'code', label: 'Code', required: true, maxLength: 50 },
        {
          key: 'branch_public_id',
          label: 'Branch',
          required: false,
          optionalNull: true,
          type: 'select',
          placeholder: 'No branch (unassigned)',
        },
      ],
      lookups: { branch_public_id: branches },
      subtitle: (item) => (item.branch?.name ? `Branch: ${item.branch.name}` : 'No branch'),
    },
    designations: {
      key: 'designations',
      label: 'Designations',
      endpoint: '/designations',
      singular: 'Designation',
      plural: 'Designations',
      fields: [
        { key: 'name', label: 'Name', required: true, maxLength: 100 },
        { key: 'code', label: 'Code', required: true, maxLength: 50 },
      ],
    },
    'employment-types': {
      key: 'employment-types',
      label: 'Employment Types',
      endpoint: '/employment-types',
      singular: 'Employment type',
      plural: 'Employment types',
      fields: [
        { key: 'name', label: 'Name', required: true, maxLength: 100 },
        { key: 'code', label: 'Code', required: true, maxLength: 50 },
      ],
    },
  };

  const active = configs[tab];

  return (
    <div className="flex flex-col gap-gutter-lg">
      <div>
        <h1 className="font-display text-display-lg text-on-surface">Organisation Setup</h1>
        <p className="font-body text-body-md text-on-surface-variant mt-gutter-xs">
          Branches, departments, designations and employment types
        </p>
      </div>

      <div className="flex flex-wrap gap-gutter-sm border-b border-outline-variant pb-gutter-md" role="tablist" aria-label="Organisation setup sections">
        {Object.values(configs).map((c) => (
          <button
            key={c.key}
            type="button"
            role="tab"
            aria-selected={tab === c.key}
            aria-controls={`org-tab-${c.key}`}
            onClick={() => setTab(c.key)}
            className={`px-gutter-md py-gutter-sm font-label text-label-md transition-colors ${
              tab === c.key
                ? 'text-royal-purple border-b-2 border-royal-purple'
                : 'text-on-surface-variant hover:text-on-surface font-medium'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div id={`org-tab-${tab}`} role="tabpanel">
        <EntityTab key={active.key} config={active} canManage={canManage} />
      </div>
    </div>
  );
}
