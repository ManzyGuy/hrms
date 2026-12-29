import { useEffect, useState } from 'react';
import { api, BASE_URL } from '../api';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import Badge from '../components/ui/Badge';

export default function TimeOff() {
  const [balances, setBalances] = useState([]);
  const [leaveTypes, setLeaveTypes] = useState([]);
  const [applications, setApplications] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    leave_type_public_id: '',
    start_date: '',
    end_date: '',
    start_day_type: 'full',
    end_day_type: 'full',
    reason: '',
    supporting_document_public_id: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  async function loadData() {
    setLoading(true);
    const [b, a, d] = await Promise.all([
      api('GET', '/portal/leave/balances'),
      api('GET', '/portal/leave/applications'),
      api('GET', '/portal/documents'),
    ]);
    const balanceList = b.status === 200 ? (b.body.data || []) : [];
    setBalances(balanceList);
    if (a.status === 200) setApplications(a.body.data || []);
    if (d.status === 200) setDocuments(d.body.data || []);
    if (b.status !== 200) setError(b.body?.message || 'Failed to load balances');

    const seen = new Map();
    for (const bal of balanceList) {
      if (bal.leave_type?.public_id && !seen.has(bal.leave_type.public_id)) {
        seen.set(bal.leave_type.public_id, bal.leave_type);
      }
    }
    setLeaveTypes([...seen.values()]);
    setLoading(false);
  }

  useEffect(() => { loadData(); }, []);

  const selectedBalance = balances.find((b) => b.leave_type.public_id === form.leave_type_public_id);

  async function handleSubmit(e) {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);
    const r = await api('POST', '/portal/leave/applications', {
      leave_type_public_id: form.leave_type_public_id,
      start_date: form.start_date,
      end_date: form.end_date,
      start_day_type: form.start_day_type,
      end_day_type: form.end_day_type,
      reason: form.reason || null,
      supporting_document_public_id: form.supporting_document_public_id || null,
    });
    setSubmitting(false);
    if (r.status === 201 || r.status === 200) {
      setShowForm(false);
      setForm({ leave_type_public_id: '', start_date: '', end_date: '', start_day_type: 'full', end_day_type: 'full', reason: '', supporting_document_public_id: '' });
      loadData();
    } else {
      setFormError(r.body?.message || 'Failed to submit');
    }
  }

  async function handleCancel(pubId) {
    const r = await api('POST', `/portal/leave/applications/${pubId}/cancel`);
    if (r.status === 200) loadData();
    else alert(r.body?.message || 'Cancel failed');
  }

  if (loading) return <Card>Loading...</Card>;

  return (
    <div className="flex flex-col gap-gutter-lg">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-display-lg text-on-surface">Time Off</h1>
          <p className="font-body text-body-md text-on-surface-variant mt-gutter-xs">Leave balances and requests</p>
        </div>
        <Button onClick={() => setShowForm(true)}>Apply for Leave</Button>
      </div>

      {error && <Card className="text-error">{error}</Card>}

      <Card>
        <h2 className="font-title text-title-lg text-on-surface mb-gutter-md">Leave balances</h2>
        {balances.length === 0 ? (
          <p className="text-on-surface-variant">No balances recorded.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            {balances.map((b) => (
              <div key={b.public_id} className="border border-outline-variant rounded-DEFAULT p-gutter-md">
                <p className="font-label text-label-lg text-on-surface">{b.leave_type.name}</p>
                <p className="font-display text-headline-md text-royal-purple mt-gutter-xs">{b.available_days} days</p>
                <p className="font-body text-body-sm text-on-surface-variant">
                  Allocated {b.allocated_days} · Pending {b.pending_days} · Taken {b.taken_days}
                </p>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <h2 className="font-title text-title-lg text-on-surface mb-gutter-md">My requests</h2>
        {applications.length === 0 ? (
          <p className="text-on-surface-variant">No leave requests yet.</p>
        ) : (
          <ul className="flex flex-col gap-gutter-sm">
            {applications.map((a) => (
              <li key={a.public_id} className="border-b border-outline-variant pb-gutter-sm last:border-b-0 flex items-center justify-between">
                <div>
                  <p className="font-body text-body-md text-on-surface">
                    {a.leave_type.name} — {a.start_date} to {a.end_date} ({a.total_days} days)
                  </p>
                  <p className="font-body text-body-sm text-on-surface-variant">
                    {a.reason || 'No reason provided'}
                  </p>
                </div>
                <div className="flex items-center gap-gutter-sm">
                  <Badge variant={a.status === 'approved' ? 'success' : a.status === 'rejected' ? 'error' : a.status === 'pending' ? 'warning' : 'neutral'}>
                    {a.status}
                  </Badge>
                  {a.status === 'pending' && (
                    <Button variant="ghost" onClick={() => handleCancel(a.public_id)}>Cancel</Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {showForm && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-gutter-md">
          <div className="bg-surface-container-lowest rounded-lg p-gutter-xl w-full max-w-[520px] flex flex-col gap-gutter-md max-h-[90vh] overflow-auto">
            <h2 className="font-display text-headline-md text-on-surface">Apply for Leave</h2>
            {formError && <p className="text-error text-body-sm">{formError}</p>}
            <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <label className="font-label text-label-lg text-on-surface">Leave type</label>
                <select
                  value={form.leave_type_public_id}
                  onChange={(e) => setForm({ ...form, leave_type_public_id: e.target.value })}
                  className="rounded-DEFAULT border-outline-variant bg-surface-container-lowest font-body text-body-lg text-on-surface"
                  required
                >
                  <option value="">Select leave type</option>
                  {leaveTypes.map((lt) => (
                    <option key={lt.public_id} value={lt.public_id}>{lt.name}</option>
                  ))}
                </select>
                {selectedBalance && (
                  <p className="font-body text-body-sm text-on-surface-variant">
                    Available: {selectedBalance.available_days} days
                  </p>
                )}
                {leaveTypes.length === 0 && (
                  <p className="font-body text-body-sm text-on-surface-variant">No leave balances are allocated to you yet.</p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-gutter-md">
                <div className="flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-lg text-on-surface">Start date</label>
                  <Input type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} required />
                </div>
                <div className="flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-lg text-on-surface">End date</label>
                  <Input type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} required />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-gutter-md">
                <div className="flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-lg text-on-surface">Start day</label>
                  <select
                    value={form.start_day_type}
                    onChange={(e) => setForm({ ...form, start_day_type: e.target.value })}
                    className="rounded-DEFAULT border-outline-variant bg-surface-container-lowest font-body text-body-lg text-on-surface"
                  >
                    <option value="full">Full day</option>
                    <option value="first_half">First half</option>
                    <option value="second_half">Second half</option>
                  </select>
                </div>
                <div className="flex flex-col gap-gutter-xs">
                  <label className="font-label text-label-lg text-on-surface">End day</label>
                  <select
                    value={form.end_day_type}
                    onChange={(e) => setForm({ ...form, end_day_type: e.target.value })}
                    className="rounded-DEFAULT border-outline-variant bg-surface-container-lowest font-body text-body-lg text-on-surface"
                  >
                    <option value="full">Full day</option>
                    <option value="first_half">First half</option>
                    <option value="second_half">Second half</option>
                  </select>
                </div>
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <label className="font-label text-label-lg text-on-surface">Reason</label>
                <textarea
                  value={form.reason}
                  onChange={(e) => setForm({ ...form, reason: e.target.value })}
                  className="rounded-DEFAULT border-outline-variant bg-surface-container-lowest font-body text-body-lg text-on-surface p-gutter-sm"
                  rows={3}
                />
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <label className="font-label text-label-lg text-on-surface">Supporting document (optional)</label>
                <select
                  value={form.supporting_document_public_id}
                  onChange={(e) => setForm({ ...form, supporting_document_public_id: e.target.value })}
                  className="rounded-DEFAULT border-outline-variant bg-surface-container-lowest font-body text-body-lg text-on-surface"
                >
                  <option value="">None</option>
                  {documents.map((d) => (
                    <option key={d.public_id} value={d.public_id}>{d.original_filename}</option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-gutter-sm">
                <Button variant="secondary" type="button" onClick={() => setShowForm(false)}>Cancel</Button>
                <Button type="submit" disabled={submitting}>{submitting ? 'Submitting...' : 'Submit Request'}</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}