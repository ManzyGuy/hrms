import { useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';
import Input from '../components/ui/Input';

const STATUS_OPTIONS = ['', 'draft', 'published', 'expired', 'archived'];

const AUDIENCE_TYPES = [
  { value: 'all', label: 'All employees' },
  { value: 'branch', label: 'Branch' },
  { value: 'department', label: 'Department' },
  { value: 'designation', label: 'Designation' },
  { value: 'employment_type', label: 'Employment type' },
];

const EMPTY_FORM = {
  title: '',
  summary: '',
  content: '',
  publish_at: '',
  expires_at: '',
  is_pinned: false,
  status: 'draft',
  audience_type: 'all',
  audience_target: '',
};

function statusVariant(status) {
  if (status === 'published') return 'success';
  if (status === 'expired') return 'warning';
  if (status === 'draft') return 'primary';
  return 'neutral';
}

function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

function toLocalInput(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function audienceTypeLabel(type) {
  return AUDIENCE_TYPES.find((t) => t.value === type)?.label || type;
}

function audienceSummary(audiences) {
  if (!audiences || audiences.length === 0) return 'All employees';
  return audiences
    .map((a) => {
      if (a.target_type === 'all') return 'All employees';
      if (a.target_type === 'user') return 'Specific user';
      return `${audienceTypeLabel(a.target_type)}: ${a.target?.name || 'Unknown'}`;
    })
    .join(', ');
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

export default function HRAnnouncements() {
  const { permissions } = useAuth();
  const canManage = (permissions || []).includes('announcements.manage');

  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 0 });
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [changeAudience, setChangeAudience] = useState(false);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [acting, setActing] = useState('');

  const [options, setOptions] = useState({
    branch: [],
    department: [],
    designation: [],
    employment_type: [],
  });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [b, d, g, e] = await Promise.all([
        api('GET', '/branches?page=1&pageSize=100'),
        api('GET', '/departments?page=1&pageSize=100'),
        api('GET', '/designations?page=1&pageSize=100'),
        api('GET', '/employment-types?page=1&pageSize=100'),
      ]);
      if (cancelled) return;
      setOptions({
        branch: b.status === 200 ? (b.body.data || []) : [],
        department: d.status === 200 ? (d.body.data || []) : [],
        designation: g.status === 200 ? (g.body.data || []) : [],
        employment_type: e.status === 200 ? (e.body.data || []) : [],
      });
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const params = new URLSearchParams({ page: String(page), pageSize: '20' });
        if (status) params.set('status', status);
        if (search) params.set('search', search);
        const r = await api('GET', `/announcements?${params.toString()}`);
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
          setError(r.body?.message || 'Failed to load announcements');
        }
      } catch (err) {
        if (!cancelled) setError(err?.message || 'Network error');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [page, status, search, reloadKey]);

  function resetMessages() {
    setError('');
    setSuccess('');
    setFormError('');
  }

  function startCreate() {
    resetMessages();
    setEditing('new');
    setForm(EMPTY_FORM);
    setChangeAudience(true);
  }

  function startEdit(item) {
    resetMessages();
    setEditing(item.public_id);
    const first = (item.audiences || [])[0];
    const simpleType = first && ['all', 'branch', 'department', 'designation', 'employment_type'].includes(first.target_type);
    setForm({
      title: item.title || '',
      summary: item.summary || '',
      content: item.content || '',
      publish_at: toLocalInput(item.publish_at),
      expires_at: toLocalInput(item.expires_at),
      is_pinned: Boolean(item.is_pinned),
      status: item.status || 'draft',
      audience_type: simpleType ? first.target_type : 'all',
      audience_target: simpleType && first.target_type !== 'all' ? (first.target?.public_id || '') : '',
    });
    setChangeAudience(false);
  }

  function buildAudiences() {
    if (form.audience_type === 'all') return [];
    return [{ target_type: form.audience_type, target_public_id: form.audience_target || null }];
  }

  async function handleSave(e) {
    e.preventDefault();
    setFormError('');
    resetMessages();

    if (!form.title.trim()) { setFormError('Title is required.'); return; }
    if (!form.content.trim()) { setFormError('Content is required.'); return; }
    if ((editing === 'new' || changeAudience) && form.audience_type !== 'all' && !form.audience_target) {
      setFormError('Select an audience target.'); return;
    }
    if (form.publish_at && form.expires_at && new Date(form.expires_at) <= new Date(form.publish_at)) {
      setFormError('Expiry date must be after the publication date.'); return;
    }

    const payload = {
      title: form.title.trim(),
      summary: form.summary.trim() || null,
      content: form.content.trim(),
      expires_at: form.expires_at ? new Date(form.expires_at).toISOString() : null,
      is_pinned: form.is_pinned,
    };
    if (form.publish_at) payload.publish_at = new Date(form.publish_at).toISOString();

    if (editing === 'new') {
      payload.status = form.status;
      payload.audiences = buildAudiences();
    } else if (changeAudience) {
      payload.audiences = buildAudiences();
    }

    setSaving(true);
    try {
      const r = editing === 'new'
        ? await api('POST', '/announcements', payload)
        : await api('PATCH', `/announcements/${editing}`, payload);
      if (r.status === 200 || r.status === 201) {
        setSuccess(editing === 'new' ? 'Announcement created successfully.' : 'Announcement updated successfully.');
        setEditing(null);
        setFormError('');
        setReloadKey((k) => k + 1);
      } else {
        setFormError(r.body?.message || 'Failed to save announcement');
      }
    } catch (err) {
      setFormError(err?.message || 'Network error');
    }
    setSaving(false);
  }

  async function handlePublish(item) {
    if (!window.confirm(`Publish announcement "${item.title}"? It will be visible to its audience.`)) return;
    resetMessages();
    setActing(item.public_id + ':publish');
    try {
      const r = await api('POST', `/announcements/${item.public_id}/publish`);
      if (r.status === 200) {
        setSuccess('Announcement published successfully.');
        setReloadKey((k) => k + 1);
      } else {
        setError(r.body?.message || 'Failed to publish announcement');
      }
    } catch (err) {
      setError(err?.message || 'Network error');
    }
    setActing('');
  }

  async function handleArchive(item) {
    if (!window.confirm(`Archive announcement "${item.title}"?`)) return;
    resetMessages();
    setActing(item.public_id + ':archive');
    try {
      const r = await api('POST', `/announcements/${item.public_id}/archive`);
      if (r.status === 200) {
        setSuccess('Announcement archived successfully.');
        setReloadKey((k) => k + 1);
      } else {
        setError(r.body?.message || 'Failed to archive announcement');
      }
    } catch (err) {
      setError(err?.message || 'Network error');
    }
    setActing('');
  }

  const targetOptions = form.audience_type === 'all' ? [] : (options[form.audience_type] || []);

  return (
    <div className="flex flex-col gap-gutter-lg">
      <div>
        <h1 className="font-display text-display-lg text-on-surface">Announcements</h1>
        <p className="font-body text-body-md text-on-surface-variant mt-gutter-xs">
          Create, publish and archive company announcements
        </p>
      </div>

      <Feedback success={success} error={error} />

      {canManage && editing && (
        <Card>
          <h2 className="font-title text-title-lg text-on-surface mb-gutter-md">
            {editing === 'new' ? 'New announcement' : 'Edit announcement'}
          </h2>
          {formError && <p className="font-body text-body-md text-error mb-gutter-md" role="alert">{formError}</p>}
          <form onSubmit={handleSave} className="flex flex-col gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="announcement-title" className="font-label text-label-lg text-on-surface">Title</label>
              <Input id="announcement-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="announcement-summary" className="font-label text-label-lg text-on-surface">Summary</label>
              <textarea
                id="announcement-summary"
                value={form.summary}
                onChange={(e) => setForm({ ...form, summary: e.target.value })}
                className="textarea-control"
                rows={2}
                placeholder="Short text shown in lists and notifications"
              />
            </div>
            <div className="flex flex-col gap-gutter-xs">
              <label htmlFor="announcement-content" className="font-label text-label-lg text-on-surface">Content</label>
              <textarea
                id="announcement-content"
                value={form.content}
                onChange={(e) => setForm({ ...form, content: e.target.value })}
                className="textarea-control"
                rows={6}
                required
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="announcement-publish-at" className="font-label text-label-lg text-on-surface">Publish date and time</label>
                <Input
                  id="announcement-publish-at"
                  type="datetime-local"
                  value={form.publish_at}
                  onChange={(e) => setForm({ ...form, publish_at: e.target.value })}
                />
                <p className="font-body text-body-sm text-on-surface-variant">
                  {editing === 'new' ? 'Leave empty to use the current time.' : 'Leave empty to keep the current date.'}
                </p>
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="announcement-expires-at" className="font-label text-label-lg text-on-surface">Expiry date and time</label>
                <Input
                  id="announcement-expires-at"
                  type="datetime-local"
                  value={form.expires_at}
                  onChange={(e) => setForm({ ...form, expires_at: e.target.value })}
                />
                <p className="font-body text-body-sm text-on-surface-variant">Optional. The announcement stops showing after this time.</p>
              </div>
            </div>

            {editing === 'new' && (
              <div className="flex flex-col gap-gutter-xs sm:max-w-xs">
                <label htmlFor="announcement-status" className="font-label text-label-lg text-on-surface">Status</label>
                <select
                  id="announcement-status"
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className="field-control"
                >
                  <option value="draft">Draft</option>
                  <option value="published">Published</option>
                </select>
              </div>
            )}

            <div className="flex flex-col gap-gutter-sm pt-gutter-sm border-t border-outline-variant">
              <h3 className="font-title text-title-md text-on-surface">Audience</h3>
              {editing !== 'new' && !changeAudience ? (
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-sm">
                  <p className="font-body text-body-md text-on-surface">
                    {audienceSummary(items.find((i) => i.public_id === editing)?.audiences)}
                  </p>
                  <Button variant="secondary" size="sm" onClick={() => setChangeAudience(true)}>
                    Change audience
                  </Button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
                  <div className="flex flex-col gap-gutter-xs">
                    <label htmlFor="announcement-audience-type" className="font-label text-label-md text-on-surface">Send to</label>
                    <select
                      id="announcement-audience-type"
                      value={form.audience_type}
                      onChange={(e) => setForm({ ...form, audience_type: e.target.value, audience_target: '' })}
                      className="field-control"
                    >
                      {AUDIENCE_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>{t.label}</option>
                      ))}
                    </select>
                  </div>
                  {form.audience_type !== 'all' && (
                    <div className="flex flex-col gap-gutter-xs">
                      <label htmlFor="announcement-audience-target" className="font-label text-label-md text-on-surface">
                        {audienceTypeLabel(form.audience_type)}
                      </label>
                      <select
                        id="announcement-audience-target"
                        value={form.audience_target}
                        onChange={(e) => setForm({ ...form, audience_target: e.target.value })}
                        className="field-control"
                      >
                        <option value="">Select {audienceTypeLabel(form.audience_type).toLowerCase()}</option>
                        {targetOptions.map((opt) => (
                          <option key={opt.public_id} value={opt.public_id}>{opt.name}</option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
              )}
            </div>

            <CheckField
              id="announcement-pinned"
              label="Pin this announcement"
              checked={form.is_pinned}
              onChange={(v) => setForm({ ...form, is_pinned: v })}
            />

            <div className="flex justify-end gap-gutter-sm">
              <Button variant="secondary" onClick={() => { setEditing(null); setFormError(''); }}>Cancel</Button>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : editing === 'new' ? 'Create announcement' : 'Save changes'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      <Card>
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-gutter-md mb-gutter-md">
          <div className="flex flex-col sm:flex-row gap-gutter-md w-full sm:max-w-xl">
            <div className="flex flex-col gap-gutter-xs flex-1">
              <label htmlFor="announcement-status-filter" className="font-label text-label-md text-on-surface">Status</label>
              <select
                id="announcement-status-filter"
                value={status}
                onChange={(e) => { setStatus(e.target.value); setPage(1); }}
                className="field-control"
              >
                {STATUS_OPTIONS.map((value) => (
                  <option key={value || 'all'} value={value}>{value || 'All statuses'}</option>
                ))}
              </select>
            </div>
            <form
              className="flex flex-col gap-gutter-xs flex-1"
              onSubmit={(e) => { e.preventDefault(); setSearch(searchInput.trim()); setPage(1); }}
            >
              <label htmlFor="announcement-search" className="font-label text-label-md text-on-surface">Search</label>
              <div className="flex gap-gutter-xs">
                <Input
                  id="announcement-search"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Title or summary"
                />
                <Button variant="secondary" type="submit">Search</Button>
              </div>
            </form>
          </div>
          <div className="flex items-center gap-gutter-sm shrink-0">
            {!loading && <span className="font-label text-label-md text-on-surface-variant">{meta.total} total</span>}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => { setSearchInput(''); setSearch(''); setPage(1); }}
            >
              Clear
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setReloadKey((k) => k + 1)}>Refresh</Button>
            {canManage && <Button size="sm" onClick={startCreate}>New announcement</Button>}
          </div>
        </div>

        {loading ? (
          <p className="font-body text-body-md text-on-surface-variant">Loading...</p>
        ) : items.length === 0 ? (
          <p className="font-body text-body-md text-on-surface-variant">No announcements found.</p>
        ) : (
          <ul className="flex flex-col gap-gutter-sm">
            {items.map((item) => (
              <li key={item.public_id} className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-gutter-sm p-gutter-md rounded-DEFAULT border border-outline-variant bg-surface-container">
                <div className="min-w-0">
                  <p className="font-body text-body-md text-on-surface">{item.title}</p>
                  {item.summary && (
                    <p className="font-body text-body-sm text-on-surface-variant mt-gutter-xs">{item.summary}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-gutter-xs mt-gutter-sm">
                    <Badge variant={statusVariant(item.status)}>{item.status}</Badge>
                    {item.status === 'published' && (
                      <Badge variant={item.is_live ? 'success' : 'warning'}>{item.is_live ? 'live' : 'not live'}</Badge>
                    )}
                    {item.is_pinned && <Badge variant="gold">pinned</Badge>}
                    <span className="font-body text-body-sm text-on-surface-variant">{audienceSummary(item.audiences)}</span>
                  </div>
                  <p className="font-body text-body-sm text-on-surface-variant mt-gutter-xs">
                    Publish: {formatDateTime(item.publish_at)}
                    {item.expires_at ? ` · Expires: ${formatDateTime(item.expires_at)}` : ''}
                    {item.published_by ? ` · ${item.published_by.first_name} ${item.published_by.last_name}` : ''}
                  </p>
                </div>
                {canManage && (
                  <div className="flex flex-wrap items-center gap-gutter-sm shrink-0">
                    <Button variant="secondary" size="sm" onClick={() => startEdit(item)}>Edit</Button>
                    {(item.status === 'draft' || item.status === 'expired') && (
                      <Button
                        size="sm"
                        disabled={Boolean(acting)}
                        onClick={() => handlePublish(item)}
                      >
                        {acting === item.public_id + ':publish' ? 'Publishing...' : 'Publish'}
                      </Button>
                    )}
                    {item.status !== 'archived' && (
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={Boolean(acting)}
                        onClick={() => handleArchive(item)}
                      >
                        {acting === item.public_id + ':archive' ? 'Archiving...' : 'Archive'}
                      </Button>
                    )}
                  </div>
                )}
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
            You can view published announcements but cannot manage them.
          </p>
        )}
      </Card>
    </div>
  );
}
