import { useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';

const EMPTY_TEMPLATE = { name: '', code: '', description: '' };
const EMPTY_TASK = { name: '', description: '', task_order: '1', due_days_after_hire: '' };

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

function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

function TaskForm({ templateId, editingTask, onSaved, onCancel }) {
  const isEdit = Boolean(editingTask);
  const [form, setForm] = useState(
    isEdit
      ? {
          name: editingTask.name || '',
          description: editingTask.description || '',
          task_order: String(editingTask.task_order || 1),
          due_days_after_hire: editingTask.due_days_after_hire === null || editingTask.due_days_after_hire === undefined
            ? ''
            : String(editingTask.due_days_after_hire),
        }
      : EMPTY_TASK,
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        task_order: Number(form.task_order),
        due_days_after_hire: form.due_days_after_hire === '' ? null : Number(form.due_days_after_hire),
      };
      const r = isEdit
        ? await api('PATCH', `/onboarding/templates/${templateId}/tasks/${editingTask.public_id}`, payload)
        : await api('POST', `/onboarding/templates/${templateId}/tasks`, payload);
      if (r.status === 200 || r.status === 201) {
        onSaved(r.body.data, isEdit);
        if (!isEdit) setForm(EMPTY_TASK);
        return;
      }
      setError(r.body?.message || 'Failed to save task');
    } catch (err) {
      setError(err?.message || 'Network error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-sm border border-outline-variant rounded-lg p-gutter-md bg-surface-container-low">
      <h3 className="font-label text-label-lg text-on-surface">{isEdit ? 'Edit task' : 'Add task'}</h3>
      {error && <p className="font-body text-body-sm text-error" role="alert">{error}</p>}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
        <div className="flex flex-col gap-gutter-xs">
          <label htmlFor="task-name" className="font-label text-label-md text-on-surface">Name</label>
          <Input id="task-name" value={form.name} onChange={(e) => update('name', e.target.value)} required />
        </div>
        <div className="flex flex-col gap-gutter-xs">
          <label htmlFor="task-order" className="font-label text-label-md text-on-surface">Order</label>
          <Input id="task-order" type="number" min="1" value={form.task_order} onChange={(e) => update('task_order', e.target.value)} required />
        </div>
        <div className="flex flex-col gap-gutter-xs">
          <label htmlFor="task-due" className="font-label text-label-md text-on-surface">Due days after hire</label>
          <Input id="task-due" type="number" min="0" value={form.due_days_after_hire} onChange={(e) => update('due_days_after_hire', e.target.value)} placeholder="Optional" />
        </div>
        <div className="flex flex-col gap-gutter-xs sm:col-span-2">
          <label htmlFor="task-description" className="font-label text-label-md text-on-surface">Description</label>
          <Input id="task-description" value={form.description} onChange={(e) => update('description', e.target.value)} placeholder="Optional" />
        </div>
      </div>
      <div className="flex gap-gutter-sm flex-wrap">
        <Button type="submit" size="sm" disabled={saving}>{saving ? 'Saving...' : isEdit ? 'Save task' : 'Add task'}</Button>
        {isEdit && (
          <Button type="button" variant="secondary" size="sm" onClick={onCancel}>Cancel</Button>
        )}
      </div>
    </form>
  );
}

export default function HROnboardingTemplates() {
  const { permissions } = useAuth();
  const canManage = (permissions || []).includes('lifecycle.manage');

  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_TEMPLATE);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [editingTask, setEditingTask] = useState(null);
  const [taskError, setTaskError] = useState('');

  async function loadTemplates() {
    const r = await api('GET', '/onboarding/templates');
    if (r.status === 200) {
      setTemplates(r.body.data || []);
    } else {
      setError(r.body?.message || 'Failed to load onboarding templates');
    }
    setLoading(false);
  }

  async function loadDetail(publicId) {
    if (!publicId) {
      setDetail(null);
      return;
    }
    setDetailLoading(true);
    setDetailError('');
    try {
      const r = await api('GET', `/onboarding/templates/${publicId}`);
      if (r.status === 200) {
        setDetail(r.body.data);
      } else {
        setDetailError(r.body?.message || 'Failed to load template');
      }
    } catch (err) {
      setDetailError(err?.message || 'Network error');
    } finally {
      setDetailLoading(false);
    }
  }

  useEffect(() => {
    if (!canManage) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const r = await api('GET', '/onboarding/templates');
        if (cancelled) return;
        if (r.status === 200) setTemplates(r.body.data || []);
        else setError(r.body?.message || 'Failed to load onboarding templates');
      } catch (err) {
        if (!cancelled) setError(err?.message || 'Network error');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [canManage]);

  useEffect(() => {
    if (!canManage || !selectedId) return undefined;
    let cancelled = false;
    (async () => {
      setDetailLoading(true);
      setDetailError('');
      try {
        const r = await api('GET', `/onboarding/templates/${selectedId}`);
        if (cancelled) return;
        if (r.status === 200) setDetail(r.body.data);
        else setDetailError(r.body?.message || 'Failed to load template');
      } catch (err) {
        if (!cancelled) setDetailError(err?.message || 'Network error');
      } finally {
        if (!cancelled) setDetailLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [canManage, selectedId]);

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  function resetTemplateForm() {
    setEditingId(null);
    setForm(EMPTY_TEMPLATE);
    setFormError('');
  }

  function startEdit(template) {
    setEditingId(template.public_id);
    setForm({ name: template.name || '', code: template.code || '', description: template.description || '' });
    setFormError('');
    setSuccess('');
    setError('');
  }

  async function handleTemplateSubmit(e) {
    e.preventDefault();
    setFormError('');
    setSuccess('');
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || null,
      };
      if (!editingId) payload.code = form.code.trim();
      const r = editingId
        ? await api('PATCH', `/onboarding/templates/${editingId}`, payload)
        : await api('POST', '/onboarding/templates', payload);
      if (r.status === 200 || r.status === 201) {
        const saved = r.body.data;
        setSuccess(editingId ? 'Template updated.' : 'Template created.');
        await loadTemplates();
        resetTemplateForm();
        if (editingId && selectedId === editingId) await loadDetail(editingId);
        if (!editingId && saved?.public_id) setSelectedId(saved.public_id);
        return;
      }
      setFormError(r.body?.message || 'Failed to save template');
    } catch (err) {
      setFormError(err?.message || 'Network error');
    } finally {
      setSaving(false);
    }
  }

  async function deactivateTemplate(template) {
    if (!window.confirm(`Deactivate template "${template.name}"?`)) return;
    setError('');
    setSuccess('');
    try {
      const r = await api('DELETE', `/onboarding/templates/${template.public_id}`);
      if (r.status === 200) {
        setSuccess('Template deactivated.');
        if (selectedId === template.public_id) setSelectedId(null);
        if (editingId === template.public_id) resetTemplateForm();
        await loadTemplates();
      } else {
        setError(r.body?.message || 'Failed to deactivate template');
      }
    } catch (err) {
      setError(err?.message || 'Network error');
    }
  }

  function handleTaskSaved(task, isEdit, templateId) {
    setTaskError('');
    setEditingTask(null);
    setSuccess(isEdit ? 'Task updated.' : 'Task added.');
    setDetail((d) => {
      if (!d || d.public_id !== templateId) return d;
      const tasks = isEdit
        ? d.tasks.map((t) => (t.public_id === task.public_id ? task : t))
        : [...(d.tasks || []), task];
      tasks.sort((a, b) => (a.task_order || 0) - (b.task_order || 0));
      return { ...d, tasks };
    });
  }

  async function deactivateTask(task) {
    if (!detail) return;
    if (!window.confirm(`Deactivate task "${task.name}"?`)) return;
    setTaskError('');
    setSuccess('');
    try {
      const r = await api('DELETE', `/onboarding/templates/${detail.public_id}/tasks/${task.public_id}`);
      if (r.status === 200) {
        setSuccess('Task deactivated.');
        setDetail((d) => (d ? { ...d, tasks: d.tasks.filter((t) => t.public_id !== task.public_id) } : d));
        if (editingTask?.public_id === task.public_id) setEditingTask(null);
      } else {
        setTaskError(r.body?.message || 'Failed to deactivate task');
      }
    } catch (err) {
      setTaskError(err?.message || 'Network error');
    }
  }

  if (!canManage) {
    return (
      <Card role="alert" className="text-error">
        You do not have permission to manage onboarding templates.
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-gutter-lg">
      <div>
        <h1 className="font-display text-display-lg text-on-surface">Onboarding Templates</h1>
        <p className="font-body text-body-md text-on-surface-variant mt-gutter-xs">
          Manage onboarding templates and the tasks that new employees complete.
        </p>
      </div>

      <Feedback success={success} error={error} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
        <div className="flex flex-col gap-gutter-md">
          <Card>
            <h2 className="font-display text-title-lg text-on-surface mb-gutter-md">
              {editingId ? 'Edit template' : 'New template'}
            </h2>
            {formError && <p className="font-body text-body-sm text-error mb-gutter-sm" role="alert">{formError}</p>}
            <form onSubmit={handleTemplateSubmit} className="flex flex-col gap-gutter-sm">
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="template-name" className="font-label text-label-md text-on-surface">Name</label>
                <Input id="template-name" value={form.name} onChange={(e) => update('name', e.target.value)} required />
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="template-code" className="font-label text-label-md text-on-surface">Code</label>
                <Input
                  id="template-code"
                  value={form.code}
                  onChange={(e) => update('code', e.target.value)}
                  required
                  disabled={Boolean(editingId)}
                  placeholder="For example: STANDARD_ONBOARDING"
                />
                {editingId && <p className="font-body text-body-sm text-on-surface-variant">The code cannot be changed.</p>}
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <label htmlFor="template-description" className="font-label text-label-md text-on-surface">Description</label>
                <Input id="template-description" value={form.description} onChange={(e) => update('description', e.target.value)} placeholder="Optional" />
              </div>
              <div className="flex gap-gutter-sm flex-wrap">
                <Button type="submit" disabled={saving}>{saving ? 'Saving...' : editingId ? 'Save template' : 'Create template'}</Button>
                {editingId && (
                  <Button type="button" variant="secondary" onClick={resetTemplateForm}>Cancel</Button>
                )}
              </div>
            </form>
          </Card>

          <Card>
            <h2 className="font-display text-title-lg text-on-surface mb-gutter-md">Templates</h2>
            {loading ? (
              <p className="font-body text-body-md text-on-surface-variant">Loading...</p>
            ) : templates.length === 0 ? (
              <p className="font-body text-body-md text-on-surface-variant">No onboarding templates found.</p>
            ) : (
              <ul className="flex flex-col gap-gutter-sm">
                {templates.map((t) => (
                  <li key={t.public_id} className="border-b border-outline-variant pb-gutter-sm last:border-b-0 last:pb-0 flex items-start justify-between gap-gutter-sm flex-wrap">
                    <div className="min-w-0">
                      <p className="font-body text-body-md text-on-surface">{t.name}</p>
                      <p className="font-body text-body-sm text-on-surface-variant">
                        {t.code}{t.description ? ` · ${t.description}` : ''}
                      </p>
                      <p className="font-body text-body-sm text-on-surface-variant">Updated {formatDateTime(t.updated_at)}</p>
                    </div>
                    <div className="flex items-center gap-gutter-xs flex-wrap">
                      <Button
                        size="sm"
                        variant={selectedId === t.public_id ? 'primary' : 'secondary'}
                        onClick={() => { setSelectedId(t.public_id); setEditingTask(null); setTaskError(''); }}
                      >
                        Tasks
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => startEdit(t)}>Edit</Button>
                      <Button size="sm" variant="danger" onClick={() => deactivateTemplate(t)}>Deactivate</Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="flex flex-col gap-gutter-md">
          <Card>
            <h2 className="font-display text-title-lg text-on-surface mb-gutter-md">Template tasks</h2>
            {!selectedId ? (
              <p className="font-body text-body-md text-on-surface-variant">Select a template to view and manage its tasks.</p>
            ) : detailLoading ? (
              <p className="font-body text-body-md text-on-surface-variant">Loading template...</p>
            ) : detailError ? (
              <p className="font-body text-body-md text-error" role="alert">{detailError}</p>
            ) : detail ? (
              <div className="flex flex-col gap-gutter-md">
                <div>
                  <p className="font-body text-body-md text-on-surface">{detail.name}</p>
                  <p className="font-body text-body-sm text-on-surface-variant">{detail.code}</p>
                  {detail.description && (
                    <p className="font-body text-body-sm text-on-surface-variant mt-gutter-xs">{detail.description}</p>
                  )}
                </div>

                {taskError && <p className="font-body text-body-sm text-error" role="alert">{taskError}</p>}

                {detail.tasks?.length === 0 ? (
                  <p className="font-body text-body-md text-on-surface-variant">This template has no tasks yet.</p>
                ) : (
                  <ul className="flex flex-col gap-gutter-sm">
                    {detail.tasks.map((task) => (
                      <li key={task.public_id} className="border border-outline-variant rounded-lg p-gutter-md">
                        <div className="flex items-start justify-between gap-gutter-sm flex-wrap">
                          <div className="min-w-0">
                            <p className="font-body text-body-md text-on-surface">
                              {task.task_order}. {task.name}
                            </p>
                            {task.description && (
                              <p className="font-body text-body-sm text-on-surface-variant">{task.description}</p>
                            )}
                            <p className="font-body text-body-sm text-on-surface-variant">
                              {task.due_days_after_hire === null || task.due_days_after_hire === undefined
                                ? 'No due day'
                                : `Due ${task.due_days_after_hire} day(s) after hire`}
                            </p>
                          </div>
                          <div className="flex items-center gap-gutter-xs flex-wrap">
                            <Button size="sm" variant="secondary" onClick={() => setEditingTask(task)}>Edit</Button>
                            <Button size="sm" variant="danger" onClick={() => deactivateTask(task)}>Deactivate</Button>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                <TaskForm
                  key={editingTask?.public_id || 'new'}
                  templateId={detail.public_id}
                  editingTask={editingTask}
                  onSaved={(task, isEdit) => handleTaskSaved(task, isEdit, detail.public_id)}
                  onCancel={() => setEditingTask(null)}
                />
              </div>
            ) : null}
          </Card>
        </div>
      </div>
    </div>
  );
}
