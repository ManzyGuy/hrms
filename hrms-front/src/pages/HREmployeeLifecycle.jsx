import { useEffect, useState, useCallback } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../context/AuthContext';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';
import Input from '../components/ui/Input';

const CHANGE_TYPES = [
  { value: 'promotion', label: 'Promotion' },
  { value: 'transfer', label: 'Transfer' },
  { value: 'contract_renewal', label: 'Contract renewal' },
  { value: 'salary_change', label: 'Salary change' },
  { value: 'confirmation', label: 'Confirmation' },
];

const EXIT_TYPES = [
  { value: 'resignation', label: 'Resignation' },
  { value: 'termination', label: 'Termination' },
  { value: 'retirement', label: 'Retirement' },
  { value: 'contract_end', label: 'Contract end' },
];

const CLEARANCE_OPTIONS = ['pending', 'in_progress', 'completed'];
const PROBATION_STATUSES = ['pending', 'passed', 'extended', 'failed'];
const TASK_STATUSES = ['pending', 'completed', 'skipped'];

const DETAIL_LABELS = {
  branch_public_id: 'Branch',
  department_public_id: 'Department',
  designation_public_id: 'Designation',
  employment_type_public_id: 'Employment type',
  end_date: 'End date',
  confirmation_date: 'Confirmation date',
};

function today() {
  return new Date().toISOString().slice(0, 10);
}

function labelFor(list, value) {
  return list.find((item) => item.value === value)?.label || value || '—';
}

function statusVariant(status) {
  if (['completed', 'passed', 'active', 'approved'].includes(status)) return 'success';
  if (['pending', 'in_progress', 'extended'].includes(status)) return 'warning';
  if (['failed', 'rejected', 'cancelled', 'terminated'].includes(status)) return 'error';
  return 'neutral';
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

function recordLabel(record) {
  const type = record.employment_type?.name || 'Employment record';
  return `${type} · from ${formatDate(record.start_date)} · ${record.employment_status || 'unknown'}`;
}

function Field({ id, label, children }) {
  return (
    <div className="flex flex-col gap-gutter-xs">
      <label htmlFor={id} className="font-label text-label-md text-on-surface">{label}</label>
      {children}
    </div>
  );
}

function SelectField({ id, label, value, onChange, options }) {
  return (
    <Field id={id} label={label}>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className="field-control">
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
    </Field>
  );
}

function RecordSelect({ id, label, records, value, onChange }) {
  return (
    <SelectField
      id={id}
      label={label}
      value={value}
      onChange={onChange}
      options={records.map((r) => ({ value: r.public_id, label: recordLabel(r) }))}
    />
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

// ── Onboarding ───────────────────────────────────────────────────────────────

function OnboardingTaskRow({ employeeId, onboardingId, task, onUpdated }) {
  const [status, setStatus] = useState(task.status);
  const [notes, setNotes] = useState(task.notes || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    setError('');
    setSaving(true);
    try {
      const r = await api('PATCH', `/employees/${employeeId}/onboarding/${onboardingId}/tasks/${task.public_id}`, {
        status,
        notes: notes.trim() || null,
      });
      if (r.status === 200) {
        await onUpdated();
      } else {
        setError(r.body?.message || 'Failed to update task');
      }
    } catch (err) {
      setError(err?.message || 'Network error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <li className="border border-outline-variant rounded-lg p-gutter-md flex flex-col gap-gutter-sm">
      <div className="flex items-start justify-between gap-gutter-sm flex-wrap">
        <div>
          <p className="font-body text-body-md text-on-surface">{task.task_order}. {task.task_name}</p>
          {task.task_description && (
            <p className="font-body text-body-sm text-on-surface-variant">{task.task_description}</p>
          )}
          <p className="font-body text-body-sm text-on-surface-variant">
            {task.due_days_after_hire === null || task.due_days_after_hire === undefined
              ? 'No due day'
              : `Due ${task.due_days_after_hire} day(s) after hire`}
            {task.completed_at ? ` · Completed ${formatDateTime(task.completed_at)}` : ''}
          </p>
        </div>
        <Badge variant={statusVariant(task.status)}>{task.status}</Badge>
      </div>
      {error && <p className="font-body text-body-sm text-error" role="alert">{error}</p>}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm items-end">
        <SelectField
          id={`task-status-${task.public_id}`}
          label="Status"
          value={status}
          onChange={setStatus}
          options={TASK_STATUSES.map((s) => ({ value: s, label: s }))}
        />
        <Field id={`task-notes-${task.public_id}`} label="Notes">
          <Input id={`task-notes-${task.public_id}`} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" />
        </Field>
        <Button size="sm" onClick={save} disabled={saving}>{saving ? 'Saving...' : 'Update task'}</Button>
      </div>
    </li>
  );
}

function OnboardingSection({ employeeId, records, templates, onboardings, refresh, notify }) {
  const [templateId, setTemplateId] = useState('');
  const [recordId, setRecordId] = useState('');
  const [startDate, setStartDate] = useState(today());
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const effectiveTemplateId = templateId || templates[0]?.public_id || '';
  const effectiveRecordId = recordId || records[0]?.public_id || '';

  async function startOnboarding(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const payload = {
        template_public_id: effectiveTemplateId,
        employment_record_public_id: effectiveRecordId,
      };
      if (startDate) payload.start_date = startDate;
      const r = await api('POST', `/employees/${employeeId}/onboarding`, payload);
      if (r.status === 201 || r.status === 200) {
        notify('Onboarding started.');
        await refresh();
      } else {
        setError(r.body?.message || 'Failed to start onboarding');
      }
    } catch (err) {
      setError(err?.message || 'Network error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-gutter-md">
      {templates.length === 0 ? (
        <p className="font-body text-body-md text-on-surface-variant">
          No active onboarding templates. Create one in Onboarding Templates first.
        </p>
      ) : (
        <form onSubmit={startOnboarding} className="border border-outline-variant rounded-lg p-gutter-md flex flex-col gap-gutter-sm bg-surface-container-low">
          <h3 className="font-label text-label-lg text-on-surface">Start onboarding</h3>
          {error && <p className="font-body text-body-sm text-error" role="alert">{error}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
            <SelectField
              id="onboarding-template"
              label="Template"
              value={effectiveTemplateId}
              onChange={setTemplateId}
              options={templates.map((t) => ({ value: t.public_id, label: t.name }))}
            />
            <RecordSelect id="onboarding-record" label="Employment record" records={records} value={effectiveRecordId} onChange={setRecordId} />
            <Field id="onboarding-start" label="Start date">
              <Input id="onboarding-start" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </Field>
          </div>
          <div>
            <Button type="submit" size="sm" disabled={saving || !effectiveTemplateId || !effectiveRecordId}>
              {saving ? 'Starting...' : 'Start onboarding'}
            </Button>
          </div>
        </form>
      )}

      {onboardings.length === 0 ? (
        <p className="font-body text-body-md text-on-surface-variant">No onboarding records yet.</p>
      ) : (
        onboardings.map((ob) => (
          <div key={ob.public_id} className="border border-outline-variant rounded-lg p-gutter-md flex flex-col gap-gutter-md">
            <div className="flex items-start justify-between gap-gutter-sm flex-wrap">
              <div>
                <p className="font-body text-body-md text-on-surface">{ob.template?.name || 'Onboarding'}</p>
                <p className="font-body text-body-sm text-on-surface-variant">
                  Start date {formatDate(ob.start_date)} · {ob.tasks?.length || 0} task(s)
                </p>
              </div>
              <Badge variant={statusVariant(ob.status)}>{ob.status}</Badge>
            </div>
            <ul className="flex flex-col gap-gutter-sm">
              {(ob.tasks || []).map((task) => (
                <OnboardingTaskRow
                  key={task.public_id}
                  employeeId={employeeId}
                  onboardingId={ob.public_id}
                  task={task}
                  onUpdated={async () => {
                    notify('Onboarding task updated.');
                    await refresh();
                  }}
                />
              ))}
              {(ob.tasks || []).length === 0 && (
                <li className="font-body text-body-sm text-on-surface-variant">This onboarding has no tasks.</li>
              )}
            </ul>
          </div>
        ))
      )}
    </div>
  );
}

// ── Probation reviews ────────────────────────────────────────────────────────

function ProbationRow({ review, onUpdated, notify }) {
  const [status, setStatus] = useState(review.status);
  const [comments, setComments] = useState(review.comments || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    setError('');
    setSaving(true);
    try {
      const r = await api('PATCH', `/probation-reviews/${review.public_id}`, {
        status,
        comments: comments.trim() || null,
      });
      if (r.status === 200) {
        notify('Probation review updated.');
        await onUpdated();
      } else {
        setError(r.body?.message || 'Failed to update review');
      }
    } catch (err) {
      setError(err?.message || 'Network error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <li className="border border-outline-variant rounded-lg p-gutter-md flex flex-col gap-gutter-sm">
      <div className="flex items-start justify-between gap-gutter-sm flex-wrap">
        <div>
          <p className="font-body text-body-md text-on-surface">Review date {formatDate(review.review_date)}</p>
          <p className="font-body text-body-sm text-on-surface-variant">{review.comments || 'No comments'}</p>
        </div>
        <Badge variant={statusVariant(review.status)}>{review.status}</Badge>
      </div>
      {error && <p className="font-body text-body-sm text-error" role="alert">{error}</p>}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm items-end">
        <SelectField
          id={`probation-status-${review.public_id}`}
          label="Status"
          value={status}
          onChange={setStatus}
          options={PROBATION_STATUSES.map((s) => ({ value: s, label: s }))}
        />
        <Field id={`probation-comments-${review.public_id}`} label="Comments">
          <Input id={`probation-comments-${review.public_id}`} value={comments} onChange={(e) => setComments(e.target.value)} placeholder="Optional" />
        </Field>
        <Button size="sm" onClick={save} disabled={saving}>{saving ? 'Saving...' : 'Save review'}</Button>
      </div>
    </li>
  );
}

function ProbationSection({ employeeId, records, reviews, refresh, notify }) {
  const [recordId, setRecordId] = useState('');
  const [reviewDate, setReviewDate] = useState(today());
  const [comments, setComments] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const effectiveRecordId = recordId || records[0]?.public_id || '';

  async function createReview(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const r = await api('POST', `/employees/${employeeId}/probation-reviews`, {
        employment_record_public_id: effectiveRecordId,
        review_date: reviewDate,
        comments: comments.trim() || null,
      });
      if (r.status === 201 || r.status === 200) {
        notify('Probation review created.');
        setComments('');
        await refresh();
      } else {
        setError(r.body?.message || 'Failed to create probation review');
      }
    } catch (err) {
      setError(err?.message || 'Network error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-gutter-md">
      <form onSubmit={createReview} className="border border-outline-variant rounded-lg p-gutter-md flex flex-col gap-gutter-sm bg-surface-container-low">
        <h3 className="font-label text-label-lg text-on-surface">New probation review</h3>
        {error && <p className="font-body text-body-sm text-error" role="alert">{error}</p>}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
          <RecordSelect id="probation-record" label="Employment record" records={records} value={effectiveRecordId} onChange={setRecordId} />
          <Field id="probation-date" label="Review date">
            <Input id="probation-date" type="date" value={reviewDate} onChange={(e) => setReviewDate(e.target.value)} required />
          </Field>
          <Field id="probation-new-comments" label="Comments">
            <Input id="probation-new-comments" value={comments} onChange={(e) => setComments(e.target.value)} placeholder="Optional" />
          </Field>
        </div>
        <div>
          <Button type="submit" size="sm" disabled={saving || !effectiveRecordId || !reviewDate}>
            {saving ? 'Creating...' : 'Create review'}
          </Button>
        </div>
        <p className="font-body text-body-sm text-on-surface-variant">
          Marking a review as passed also records the confirmation date on the employment record.
        </p>
      </form>

      {reviews.length === 0 ? (
        <p className="font-body text-body-md text-on-surface-variant">No probation reviews yet.</p>
      ) : (
        <ul className="flex flex-col gap-gutter-sm">
          {reviews.map((review) => (
            <ProbationRow
              key={review.public_id}
              review={review}
              notify={notify}
              onUpdated={refresh}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

// ── Confirmation ─────────────────────────────────────────────────────────────

function ConfirmationSection({ employeeId, records, refresh, notify }) {
  const [recordId, setRecordId] = useState('');
  const [confirmationDate, setConfirmationDate] = useState(today());
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const effectiveRecordId = recordId || records[0]?.public_id || '';
  const selectedRecord = records.find((r) => r.public_id === effectiveRecordId);

  async function confirmEmployee(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const r = await api('POST', `/employees/${employeeId}/confirm`, {
        employment_record_public_id: effectiveRecordId,
        confirmation_date: confirmationDate,
      });
      if (r.status === 200 || r.status === 201) {
        notify('Employee confirmed.');
        await refresh();
      } else {
        setError(r.body?.message || 'Failed to confirm employee');
      }
    } catch (err) {
      setError(err?.message || 'Network error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={confirmEmployee} className="border border-outline-variant rounded-lg p-gutter-md flex flex-col gap-gutter-sm bg-surface-container-low">
      <h3 className="font-label text-label-lg text-on-surface">Employee confirmation</h3>
      {error && <p className="font-body text-body-sm text-error" role="alert">{error}</p>}
      {selectedRecord?.confirmation_date && (
        <p className="font-body text-body-sm text-on-surface-variant">
          Current confirmation date: {formatDate(selectedRecord.confirmation_date)}
        </p>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm items-end">
        <RecordSelect id="confirm-record" label="Employment record" records={records} value={effectiveRecordId} onChange={setRecordId} />
        <Field id="confirm-date" label="Confirmation date">
          <Input id="confirm-date" type="date" value={confirmationDate} onChange={(e) => setConfirmationDate(e.target.value)} required />
        </Field>
        <Button type="submit" size="sm" disabled={saving || !effectiveRecordId || !confirmationDate}>
          {saving ? 'Confirming...' : 'Confirm employee'}
        </Button>
      </div>
    </form>
  );
}

// ── Employment changes ───────────────────────────────────────────────────────

function changesDetailSummary(details, refs) {
  if (!details) return '—';
  const refLists = {
    branch_public_id: refs?.branches,
    department_public_id: refs?.departments,
    designation_public_id: refs?.designations,
    employment_type_public_id: refs?.employmentTypes,
  };
  const parts = Object.entries(details)
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(([key, value]) => {
      const list = refLists[key];
      const resolved = list ? (list.find((item) => item.public_id === value)?.name || value) : value;
      return `${DETAIL_LABELS[key] || key}: ${resolved}`;
    });
  return parts.length ? parts.join(', ') : '—';
}

function EmploymentChangesSection({ employeeId, records, refs, changes, refresh, notify }) {
  const [recordId, setRecordId] = useState('');
  const [changeType, setChangeType] = useState('promotion');
  const [effectiveDate, setEffectiveDate] = useState(today());
  const [reason, setReason] = useState('');
  const [branchId, setBranchId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [designationId, setDesignationId] = useState('');
  const [employmentTypeId, setEmploymentTypeId] = useState('');
  const [endDate, setEndDate] = useState('');
  const [confirmationDate, setConfirmationDate] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const effectiveRecordId = recordId || records[0]?.public_id || '';

  async function createChange(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const details = {};
      if (branchId) details.branch_public_id = branchId;
      if (departmentId) details.department_public_id = departmentId;
      if (designationId) details.designation_public_id = designationId;
      if (employmentTypeId) details.employment_type_public_id = employmentTypeId;
      if (endDate) details.end_date = endDate;
      if (confirmationDate) details.confirmation_date = confirmationDate;
      const r = await api('POST', `/employees/${employeeId}/employment-changes`, {
        employment_record_public_id: effectiveRecordId,
        change_type: changeType,
        effective_date: effectiveDate,
        details: Object.keys(details).length ? details : null,
        reason: reason.trim() || null,
      });
      if (r.status === 201 || r.status === 200) {
        const started = Boolean(r.body.data?.approval_instance_public_id);
        notify(started ? 'Employment change created and sent for approval.' : 'Employment change created.');
        setReason('');
        setBranchId('');
        setDepartmentId('');
        setDesignationId('');
        setEmploymentTypeId('');
        setEndDate('');
        setConfirmationDate('');
        await refresh();
      } else {
        setError(r.body?.message || 'Failed to create employment change');
      }
    } catch (err) {
      setError(err?.message || 'Network error');
    } finally {
      setSaving(false);
    }
  }

  const toOptions = (items) => [{ value: '', label: 'No change' }, ...items.map((i) => ({ value: i.public_id, label: i.name }))];

  return (
    <div className="flex flex-col gap-gutter-md">
      <form onSubmit={createChange} className="border border-outline-variant rounded-lg p-gutter-md flex flex-col gap-gutter-sm bg-surface-container-low">
        <h3 className="font-label text-label-lg text-on-surface">New employment change</h3>
        {error && <p className="font-body text-body-sm text-error" role="alert">{error}</p>}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
          <RecordSelect id="change-record" label="Employment record" records={records} value={effectiveRecordId} onChange={setRecordId} />
          <SelectField id="change-type" label="Change type" value={changeType} onChange={setChangeType} options={CHANGE_TYPES} />
          <Field id="change-date" label="Effective date">
            <Input id="change-date" type="date" value={effectiveDate} onChange={(e) => setEffectiveDate(e.target.value)} required />
          </Field>
          <SelectField id="change-branch" label="New branch" value={branchId} onChange={setBranchId} options={toOptions(refs.branches)} />
          <SelectField id="change-department" label="New department" value={departmentId} onChange={setDepartmentId} options={toOptions(refs.departments)} />
          <SelectField id="change-designation" label="New designation" value={designationId} onChange={setDesignationId} options={toOptions(refs.designations)} />
          <SelectField id="change-employment-type" label="New employment type" value={employmentTypeId} onChange={setEmploymentTypeId} options={toOptions(refs.employmentTypes)} />
          <Field id="change-end-date" label="New end date">
            <Input id="change-end-date" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
          </Field>
          <Field id="change-confirmation-date" label="New confirmation date">
            <Input id="change-confirmation-date" type="date" value={confirmationDate} onChange={(e) => setConfirmationDate(e.target.value)} />
          </Field>
          <div className="sm:col-span-3">
            <Field id="change-reason" label="Reason">
              <Input id="change-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Optional" />
            </Field>
          </div>
        </div>
        <p className="font-body text-body-sm text-on-surface-variant">
          Changes take effect after approval.
        </p>
        <div>
          <Button type="submit" size="sm" disabled={saving || !effectiveRecordId || !effectiveDate}>
            {saving ? 'Creating...' : 'Create change'}
          </Button>
        </div>
      </form>

      {changes.length === 0 ? (
        <p className="font-body text-body-md text-on-surface-variant">No employment changes yet.</p>
      ) : (
        <ul className="flex flex-col gap-gutter-sm">
          {changes.map((change) => (
            <li key={change.public_id} className="border border-outline-variant rounded-lg p-gutter-md">
              <div className="flex items-start justify-between gap-gutter-sm flex-wrap">
                <div>
                  <p className="font-body text-body-md text-on-surface">
                    {labelFor(CHANGE_TYPES, change.change_type)} · effective {formatDate(change.effective_date)}
                  </p>
                  <p className="font-body text-body-sm text-on-surface-variant">{change.reason || 'No reason recorded'}</p>
                  <p className="font-body text-body-sm text-on-surface-variant">{changesDetailSummary(change.details, refs)}</p>
                </div>
                <Badge variant={change.approval_instance_id ? 'warning' : 'neutral'}>
                  {change.approval_instance_id ? 'Approval in progress' : 'No approval linked'}
                </Badge>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ── Exit records ─────────────────────────────────────────────────────────────

function ExitInterviews({ exitId, notify }) {
  const [open, setOpen] = useState(false);
  const [interviews, setInterviews] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [date, setDate] = useState(today());
  const [feedback, setFeedback] = useState('');
  const [saving, setSaving] = useState(false);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const r = await api('GET', `/exit-records/${exitId}/interviews`);
      if (r.status === 200) setInterviews(r.body.data || []);
      else setError(r.body?.message || 'Failed to load interviews');
    } catch (err) {
      setError(err?.message || 'Network error');
    } finally {
      setLoading(false);
    }
  }

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next) await load();
  }

  async function createInterview(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const r = await api('POST', `/exit-records/${exitId}/interviews`, {
        interview_date: date,
        feedback: feedback.trim() ? { notes: feedback.trim() } : null,
      });
      if (r.status === 201 || r.status === 200) {
        notify('Exit interview recorded.');
        setFeedback('');
        await load();
      } else {
        setError(r.body?.message || 'Failed to save interview');
      }
    } catch (err) {
      setError(err?.message || 'Network error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="border-t border-outline-variant pt-gutter-sm flex flex-col gap-gutter-sm">
      <div>
        <Button size="sm" variant="secondary" onClick={toggle}>
          {open ? 'Hide exit interviews' : 'Exit interviews'}
        </Button>
      </div>
      {open && (
        <div className="flex flex-col gap-gutter-sm">
          {error && <p className="font-body text-body-sm text-error" role="alert">{error}</p>}
          {loading ? (
            <p className="font-body text-body-sm text-on-surface-variant">Loading...</p>
          ) : interviews.length === 0 ? (
            <p className="font-body text-body-sm text-on-surface-variant">No exit interviews recorded.</p>
          ) : (
            <ul className="flex flex-col gap-gutter-xs">
              {interviews.map((iv) => (
                <li key={iv.public_id} className="font-body text-body-sm text-on-surface">
                  {formatDate(iv.interview_date)} · {iv.feedback?.notes || (iv.feedback ? JSON.stringify(iv.feedback) : 'No feedback')}
                </li>
              ))}
            </ul>
          )}
          <form onSubmit={createInterview} className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm items-end">
            <Field id={`interview-date-${exitId}`} label="Interview date">
              <Input id={`interview-date-${exitId}`} type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            </Field>
            <Field id={`interview-feedback-${exitId}`} label="Feedback">
              <Input id={`interview-feedback-${exitId}`} value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="Optional" />
            </Field>
            <Button type="submit" size="sm" disabled={saving || !date}>{saving ? 'Saving...' : 'Add interview'}</Button>
          </form>
        </div>
      )}
    </div>
  );
}

function ExitRecordRow({ exit, refresh, notify }) {
  const [clearance, setClearance] = useState(exit.clearance_status);
  const [rehire, setRehire] = useState(Boolean(exit.is_eligible_for_rehire));
  const [reason, setReason] = useState(exit.reason || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function save() {
    setError('');
    setSaving(true);
    try {
      const r = await api('PATCH', `/exit-records/${exit.public_id}`, {
        clearance_status: clearance,
        is_eligible_for_rehire: rehire,
        reason: reason.trim() || null,
      });
      if (r.status === 200) {
        notify('Exit record updated.');
        await refresh();
      } else {
        setError(r.body?.message || 'Failed to update exit record');
      }
    } catch (err) {
      setError(err?.message || 'Network error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <li className="border border-outline-variant rounded-lg p-gutter-md flex flex-col gap-gutter-sm">
      <div className="flex items-start justify-between gap-gutter-sm flex-wrap">
        <div>
          <p className="font-body text-body-md text-on-surface">
            {labelFor(EXIT_TYPES, exit.exit_type)} · exit date {formatDate(exit.exit_date)}
          </p>
          <p className="font-body text-body-sm text-on-surface-variant">{exit.reason || 'No reason recorded'}</p>
          <p className="font-body text-body-sm text-on-surface-variant">
            Rehire eligible: {exit.is_eligible_for_rehire ? 'Yes' : 'No'}
            {exit.approval_instance_id ? ' · Approval linked' : ''}
          </p>
        </div>
        <Badge variant={statusVariant(exit.clearance_status)}>Clearance: {exit.clearance_status}</Badge>
      </div>
      {error && <p className="font-body text-body-sm text-error" role="alert">{error}</p>}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm items-end">
        <SelectField
          id={`clearance-${exit.public_id}`}
          label="Clearance status"
          value={clearance}
          onChange={setClearance}
          options={CLEARANCE_OPTIONS.map((c) => ({ value: c, label: c.replace(/_/g, ' ') }))}
        />
        <Field id={`exit-reason-${exit.public_id}`} label="Reason">
          <Input id={`exit-reason-${exit.public_id}`} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Optional" />
        </Field>
        <div className="flex flex-col gap-gutter-sm">
          <CheckField id={`rehire-${exit.public_id}`} label="Eligible for rehire" checked={rehire} onChange={setRehire} />
          <Button size="sm" onClick={save} disabled={saving}>{saving ? 'Saving...' : 'Save exit record'}</Button>
        </div>
      </div>
      <ExitInterviews exitId={exit.public_id} notify={notify} />
    </li>
  );
}

function ExitSection({ employeeId, records, exits, refresh, notify }) {
  const [recordId, setRecordId] = useState('');
  const [exitType, setExitType] = useState('resignation');
  const [exitDate, setExitDate] = useState(today());
  const [reason, setReason] = useState('');
  const [rehire, setRehire] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const effectiveRecordId = recordId || records[0]?.public_id || '';

  async function createExit(e) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const r = await api('POST', `/employees/${employeeId}/exit`, {
        employment_record_public_id: effectiveRecordId,
        exit_type: exitType,
        exit_date: exitDate,
        reason: reason.trim() || null,
        is_eligible_for_rehire: rehire,
      });
      if (r.status === 201 || r.status === 200) {
        const started = Boolean(r.body.data?.approval_instance_public_id);
        notify(started ? 'Exit record created and sent for approval.' : 'Exit record created.');
        setReason('');
        setRehire(false);
        await refresh();
      } else {
        setError(r.body?.message || 'Failed to create exit record');
      }
    } catch (err) {
      setError(err?.message || 'Network error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-gutter-md">
      <form onSubmit={createExit} className="border border-outline-variant rounded-lg p-gutter-md flex flex-col gap-gutter-sm bg-surface-container-low">
        <h3 className="font-label text-label-lg text-on-surface">New exit record</h3>
        {error && <p className="font-body text-body-sm text-error" role="alert">{error}</p>}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
          <RecordSelect id="exit-record" label="Employment record" records={records} value={effectiveRecordId} onChange={setRecordId} />
          <SelectField id="exit-type" label="Exit type" value={exitType} onChange={setExitType} options={EXIT_TYPES} />
          <Field id="exit-date" label="Exit date">
            <Input id="exit-date" type="date" value={exitDate} onChange={(e) => setExitDate(e.target.value)} required />
          </Field>
          <div className="sm:col-span-2">
            <Field id="exit-new-reason" label="Reason">
              <Input id="exit-new-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Optional" />
            </Field>
          </div>
          <div className="flex items-end pb-gutter-xs">
            <CheckField id="exit-rehire" label="Eligible for rehire" checked={rehire} onChange={setRehire} />
          </div>
        </div>
        <p className="font-body text-body-sm text-on-surface-variant">
          The employee is marked as inactive after approval.
        </p>
        <div>
          <Button type="submit" size="sm" disabled={saving || !effectiveRecordId || !exitDate}>
            {saving ? 'Creating...' : 'Create exit record'}
          </Button>
        </div>
      </form>

      {exits.length === 0 ? (
        <p className="font-body text-body-md text-on-surface-variant">No exit records yet.</p>
      ) : (
        <ul className="flex flex-col gap-gutter-sm">
          {exits.map((exit) => (
            <ExitRecordRow key={exit.public_id} exit={exit} refresh={refresh} notify={notify} />
          ))}
        </ul>
      )}
    </div>
  );
}

// ── Lifecycle events ─────────────────────────────────────────────────────────

function LifecycleEventsSection({ events, refs }) {
  if (events.length === 0) {
    return <p className="font-body text-body-md text-on-surface-variant">No lifecycle events recorded yet.</p>;
  }
  return (
    <ol className="flex flex-col gap-gutter-sm">
      {events.map((ev) => (
        <li key={ev.public_id} className="border-l-2 border-royal-purple/30 pl-gutter-md py-gutter-xs">
          <div className="flex items-start justify-between gap-gutter-sm flex-wrap">
            <p className="font-body text-body-md text-on-surface">
              {ev.event_type.replace(/_/g, ' ')} · effective {formatDate(ev.effective_date)}
            </p>
            <p className="font-body text-body-sm text-on-surface-variant">{formatDateTime(ev.created_at)}</p>
          </div>
          {ev.notes && <p className="font-body text-body-sm text-on-surface-variant">{ev.notes}</p>}
          {ev.details && (
            <p className="font-body text-body-sm text-on-surface-variant">
              {changesDetailSummary(ev.details, refs)}
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}

// ── Page ─────────────────────────────────────────────────────────────────────

function SectionCard({ title, children }) {
  return (
    <Card>
      <h2 className="font-display text-title-lg text-on-surface mb-gutter-md">{title}</h2>
      {children}
    </Card>
  );
}

export default function HREmployeeLifecycle() {
  const { publicId } = useParams();
  const { permissions } = useAuth();
  const canManage = (permissions || []).includes('lifecycle.manage');

  const [employee, setEmployee] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [refs, setRefs] = useState({ branches: [], departments: [], designations: [], employmentTypes: [] });
  const [onboardings, setOnboardings] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [changes, setChanges] = useState([]);
  const [exits, setExits] = useState([]);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const notify = useCallback((message) => {
    setSuccess(message);
    setError('');
  }, []);

  const refresh = useCallback(async () => {
    if (!canManage) return;
    try {
      const [
        onboardingRes,
        reviewsRes,
        changesRes,
        exitsRes,
        eventsRes,
        employeeRes,
      ] = await Promise.all([
        api('GET', `/employees/${publicId}/onboarding`),
        api('GET', `/employees/${publicId}/probation-reviews`),
        api('GET', `/employees/${publicId}/employment-changes`),
        api('GET', `/employees/${publicId}/exit-records`),
        api('GET', `/employees/${publicId}/lifecycle-events`),
        api('GET', `/employees/${publicId}`),
      ]);
      if (onboardingRes.status === 200) setOnboardings(onboardingRes.body.data || []);
      if (reviewsRes.status === 200) setReviews(reviewsRes.body.data || []);
      if (changesRes.status === 200) setChanges(changesRes.body.data || []);
      if (exitsRes.status === 200) setExits(exitsRes.body.data || []);
      if (eventsRes.status === 200) setEvents(eventsRes.body.data || []);
      if (employeeRes.status === 200) setEmployee(employeeRes.body.data);
    } catch (err) {
      setError(err?.message || 'Network error');
    }
  }, [publicId, canManage]);

  useEffect(() => {
    if (!canManage) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const [empRes, templatesRes, branchesRes, departmentsRes, designationsRes, employmentTypesRes] = await Promise.all([
          api('GET', `/employees/${publicId}`),
          api('GET', '/onboarding/templates'),
          api('GET', '/branches?page=1&pageSize=100'),
          api('GET', '/departments?page=1&pageSize=100'),
          api('GET', '/designations?page=1&pageSize=100'),
          api('GET', '/employment-types?page=1&pageSize=100'),
        ]);
        if (cancelled) return;
        if (empRes.status === 200) setEmployee(empRes.body.data);
        else setError(empRes.body?.message || 'Failed to load employee');
        if (templatesRes.status === 200) setTemplates(templatesRes.body.data || []);
        setRefs({
          branches: branchesRes.status === 200 ? branchesRes.body.data || [] : [],
          departments: departmentsRes.status === 200 ? departmentsRes.body.data || [] : [],
          designations: designationsRes.status === 200 ? designationsRes.body.data || [] : [],
          employmentTypes: employmentTypesRes.status === 200 ? employmentTypesRes.body.data || [] : [],
        });
        const [onboardingRes, reviewsRes, changesRes, exitsRes, eventsRes] = await Promise.all([
          api('GET', `/employees/${publicId}/onboarding`),
          api('GET', `/employees/${publicId}/probation-reviews`),
          api('GET', `/employees/${publicId}/employment-changes`),
          api('GET', `/employees/${publicId}/exit-records`),
          api('GET', `/employees/${publicId}/lifecycle-events`),
        ]);
        if (cancelled) return;
        if (onboardingRes.status === 200) setOnboardings(onboardingRes.body.data || []);
        if (reviewsRes.status === 200) setReviews(reviewsRes.body.data || []);
        if (changesRes.status === 200) setChanges(changesRes.body.data || []);
        if (exitsRes.status === 200) setExits(exitsRes.body.data || []);
        if (eventsRes.status === 200) setEvents(eventsRes.body.data || []);
      } catch (err) {
        if (!cancelled) setError(err?.message || 'Network error');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [publicId, canManage]);

  if (!canManage) {
    return (
      <Card role="alert" className="text-error">
        You do not have permission to manage employee lifecycle records.
      </Card>
    );
  }

  if (loading) return <Card>Loading employee lifecycle...</Card>;

  const records = employee?.employment_records || [];

  return (
    <div className="flex flex-col gap-gutter-lg">
      <div className="flex items-start justify-between gap-gutter-sm flex-wrap">
        <div>
          <h1 className="font-display text-display-lg text-on-surface">
            {employee ? `${employee.full_name} · Lifecycle` : 'Employee Lifecycle'}
          </h1>
          <p className="font-body text-body-md text-on-surface-variant mt-gutter-xs">
            {employee ? `${employee.employee_number || 'Employee'} · ${employee.is_active ? 'Active' : 'Inactive'}` : publicId}
          </p>
        </div>
        <Link to="/hr/employees" className="font-label text-label-md text-royal-purple underline self-center">
          Back to directory
        </Link>
      </div>

      {success && (
        <Card className="text-on-success-container bg-success-container border-success/20" role="status">
          {success}
        </Card>
      )}
      {error && (
        <Card className="text-error" role="alert">{error}</Card>
      )}

      {records.length === 0 ? (
        <Card>
          <p className="font-body text-body-md text-on-surface-variant">
            This employee has no employment record. Add one before you use lifecycle tools.
          </p>
        </Card>
      ) : (
        <>
          <SectionCard title="Lifecycle events">
            <LifecycleEventsSection events={events} refs={refs} />
          </SectionCard>

          <SectionCard title="Onboarding">
            <OnboardingSection
              employeeId={publicId}
              records={records}
              templates={templates}
              onboardings={onboardings}
              refresh={refresh}
              notify={notify}
            />
          </SectionCard>

          <SectionCard title="Probation reviews">
            <ProbationSection
              employeeId={publicId}
              records={records}
              reviews={reviews}
              refresh={refresh}
              notify={notify}
            />
          </SectionCard>

          <SectionCard title="Confirmation">
            <ConfirmationSection employeeId={publicId} records={records} refresh={refresh} notify={notify} />
          </SectionCard>

          <SectionCard title="Employment changes">
            <EmploymentChangesSection
              employeeId={publicId}
              records={records}
              refs={refs}
              changes={changes}
              refresh={refresh}
              notify={notify}
            />
          </SectionCard>

          <SectionCard title="Exit">
            <ExitSection
              employeeId={publicId}
              records={records}
              exits={exits}
              refresh={refresh}
              notify={notify}
            />
          </SectionCard>
        </>
      )}
    </div>
  );
}
