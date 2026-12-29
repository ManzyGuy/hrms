import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api } from '../api';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';

export default function Profile() {
  const { user, memberships } = useAuth();
  const navigate = useNavigate();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [saveSaving, setSaveSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [editForm, setEditForm] = useState({});

  useEffect(() => {
    (async () => {
      const r = await api('GET', '/portal/profile');
      if (r.status === 200) setProfile(r.body.data);
      else setError(r.body?.message || 'Failed to load profile');
      setLoading(false);
    })();
  }, []);

  const editableFields = ['first_name', 'last_name', 'middle_name', 'date_of_birth', 'gender', 'marital_status', 'nationality'];

  function startEdit() {
    const form = {};
    editableFields.forEach((field) => {
      form[field] = profile?.[field] || '';
    });
    setEditForm(form);
    setEditing(true);
    setSaveError('');
  }

  async function handleSave(e) {
    e.preventDefault();
    setSaveSaving(true);
    const payload = {};
    editableFields.forEach((field) => {
      payload[field] = editForm[field].trim() || null;
    });
    const r = await api('PATCH', '/portal/profile', payload);
    setSaveSaving(false);
    if (r.status === 200) {
      setProfile(r.body.data);
      setEditing(false);
      setSaveError('');
    } else {
      setSaveError(r.body?.message || 'Failed to save profile');
    }
  }

  if (loading) return <Card>Loading profile...</Card>;
  if (error) return <Card className="text-error">{error}</Card>;
  if (!profile) return <Card>No profile found.</Card>;

  const sections = [
    { title: 'Personal details', rows: [
      ['Employee number', profile.employee_number],
      ['Full name', profile.full_name],
      ['Date of birth', profile.date_of_birth],
      ['Gender', profile.gender],
      ['Marital status', profile.marital_status],
      ['Nationality', profile.nationality],
    ]},
    { title: 'Current employment', rows: [
      ['Employment status', profile.current_employment?.employment_status],
      ['Start date', profile.current_employment?.start_date],
      ['End date', profile.current_employment?.end_date],
    ]},
    { title: 'Current assignment', rows: [
      ['Branch', profile.current_assignment?.branch?.name],
      ['Department', profile.current_assignment?.department?.name],
      ['Designation', profile.current_assignment?.designation?.name],
    ]},
  ];

  return (
    <div className="flex flex-col gap-gutter-lg">
      <div>
        <h1 className="font-display text-display-lg text-on-surface">My Profile</h1>
        <p className="font-body text-body-md text-on-surface-variant mt-gutter-xs">Official employment and contact record</p>
      </div>

      {sections.map((sec) => (
        <Card key={sec.title}>
          <h2 className="font-title text-title-lg text-on-surface mb-gutter-md">{sec.title}</h2>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
            {sec.rows.map(([label, value]) => (
              <div key={label} className="flex flex-col">
                <dt className="font-label text-label-md text-on-surface-variant">{label}</dt>
                {editing && editableFields.includes(label.toLowerCase().replace(/\s/g, '_')) ? (
                  <dd className="font-body text-body-md text-on-surface">
                    <Input
                      type={label === 'Date of birth' ? 'date' : 'text'}
                      value={editForm[label.toLowerCase().replace(/\s/g, '_')] || ''}
                      onChange={(e) => setEditForm({ ...editForm, [label.toLowerCase().replace(/\s/g, '_')]: e.target.value })}
                    />
                  </dd>
                ) : (
                  <dd className="font-body text-body-md text-on-surface">{value || '—'}</dd>
                )}
              </div>
            ))}
          </dl>
        </Card>
      ))}

      {/* Contacts */}
      <Card>
        <h2 className="font-title text-title-lg text-on-surface mb-gutter-md">Contacts</h2>
        {profile.contacts?.length ? (
          <ul className="flex flex-col gap-gutter-sm">
            {profile.contacts.map((c) => (
              <li key={c.public_id} className="flex items-center gap-gutter-sm">
                <span className="font-label text-label-md text-on-surface-variant">{c.contact_type}</span>
                <span className="font-body text-body-md text-on-surface">{c.value}</span>
                {c.is_primary && <span className="text-xs text-royal-purple">(primary)</span>}
              </li>
            ))}
          </ul>
        ) : <p className="text-on-surface-variant">No contacts recorded.</p>}
      </Card>

      {/* Addresses */}
      <Card>
        <h2 className="font-title text-title-lg text-on-surface mb-gutter-md">Addresses</h2>
        {profile.addresses?.length ? (
          <ul className="flex flex-col gap-gutter-sm">
            {profile.addresses.map((a) => (
              <li key={a.public_id} className="border-b border-outline-variant pb-gutter-sm last:border-b-0">
                <p className="font-label text-label-md text-on-surface">{a.address_type}</p>
                <p className="font-body text-body-md text-on-surface-variant">
                  {[a.address_line1, a.address_line2, a.city, a.state, a.postal_code, a.country].filter(Boolean).join(', ') }
                </p>
              </li>
            ))}
          </ul>
        ) : <p className="text-on-surface-variant">No addresses recorded.</p>}
      </Card>

      {/* Bank accounts */}
      <Card>
        <h2 className="font-title text-title-lg text-on-surface mb-gutter-md">Bank accounts</h2>
        {profile.bank_accounts?.length ? (
          <ul className="flex flex-col gap-gutter-sm">
            {profile.bank_accounts.map((b) => (
              <li key={b.public_id} className="flex items-center gap-gutter-sm">
                <span className="font-body text-body-md text-on-surface">{b.bank_name} — {b.account_name}</span>
                <span className="font-mono text-mono-sm text-on-surface-variant">{b.account_number_masked}</span>
                {b.is_primary && <span className="text-xs text-royal-purple">(primary)</span>}
              </li>
            ))}
          </ul>
        ) : <p className="text-on-surface-variant">No bank accounts recorded.</p>}
      </Card>

      {/* Employment history */}
      <Card>
        <h2 className="font-title text-title-lg text-on-surface mb-gutter-md">Employment history</h2>
        {profile.employment_records?.length ? (
          <ul className="flex flex-col gap-gutter-sm">
            {profile.employment_records.map((e) => (
              <li key={e.public_id} className="border-b border-outline-variant pb-gutter-sm last:border-b-0">
                <p className="font-body text-body-md text-on-surface">
                  {e.employment_type?.name} — {e.employment_status}
                </p>
                <p className="font-body text-body-sm text-on-surface-variant">
                  {e.start_date} to {e.end_date || 'present'}
                </p>
              </li>
            ))}
          </ul>
        ) : <p className="text-on-surface-variant">No employment history.</p>}
      </Card>

      {editing ? (
        <div className="flex justify-end gap-gutter-sm">
          <Button variant="secondary" type="button" onClick={() => setEditing(false)}>Cancel</Button>
          <Button type="submit" onClick={handleSave} disabled={saveSaving}>
            {saveSaving ? 'Saving...' : 'Save Changes'}
          </Button>
        </div>
      ) : (
        <div>
          <Button onClick={startEdit}>Edit</Button>
          {saveError && <Card className="text-error mt-gutter-md">{saveError}</Card>}
        </div>
      )}
    </div>
  );
}