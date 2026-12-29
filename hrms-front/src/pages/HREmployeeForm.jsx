import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../api';
import Card from '../components/ui/Card';
import Input from '../components/ui/Input';
import Button from '../components/ui/Button';

export default function HREmployeeForm() {
  const navigate = useNavigate();
  const { publicId } = useParams();
  const isEdit = Boolean(publicId);

  const [form, setForm] = useState({
    employee_number: '',
    first_name: '',
    middle_name: '',
    last_name: '',
    date_of_birth: '',
    gender: '',
    marital_status: '',
    nationality: '',
    national_id: '',
  });
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    if (!isEdit) return;
    let cancelled = false;
    (async () => {
      const r = await api('GET', `/employees/${publicId}`);
      if (cancelled) return;
      if (r.status === 200) {
        const d = r.body.data || {};
        setForm({
          employee_number: d.employee_number || '',
          first_name: d.first_name || '',
          middle_name: d.middle_name || '',
          last_name: d.last_name || '',
          date_of_birth: d.date_of_birth || '',
          gender: d.gender || '',
          marital_status: d.marital_status || '',
          nationality: d.nationality || '',
          national_id: d.national_id || '',
        });
      } else {
        setError(r.body?.message || 'Failed to load employee');
      }
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [publicId, isEdit]);

  function update(field, value) {
    setForm((f) => ({ ...f, [field]: value }));
    setFieldErrors((fe) => ({ ...fe, [field]: undefined }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setFieldErrors({});
    setSaving(true);
    try {
      const payload = {
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        middle_name: form.middle_name.trim() || null,
        date_of_birth: form.date_of_birth || null,
        gender: form.gender.trim() || null,
        marital_status: form.marital_status.trim() || null,
        nationality: form.nationality.trim() || null,
        national_id: form.national_id.trim() || null,
      };
      if (!isEdit && form.employee_number.trim()) {
        payload.employee_number = form.employee_number.trim();
      }

      const r = isEdit
        ? await api('PATCH', `/employees/${publicId}`, payload)
        : await api('POST', '/employees', payload);

      if (r.status === 200 || r.status === 201) {
        navigate('/hr/employees');
        return;
      }
      if (r.body?.errors && Array.isArray(r.body.errors)) {
        const fe = {};
        for (const err of r.body.errors) {
          if (err.field) fe[err.field] = err.message;
        }
        setFieldErrors(fe);
      }
      setError(r.body?.message || 'Failed to save employee');
    } catch (err) {
      setError(err?.message || 'Network error');
    } finally {
      setSaving(false);
    }
  }

  if (loading) return <Card>Loading employee...</Card>;

  const fields = [
    { key: 'first_name', label: 'First name', required: true, type: 'text' },
    { key: 'middle_name', label: 'Middle name', required: false, type: 'text' },
    { key: 'last_name', label: 'Last name', required: true, type: 'text' },
    { key: 'date_of_birth', label: 'Date of birth', required: false, type: 'date' },
    { key: 'gender', label: 'Gender', required: false, type: 'text' },
    { key: 'marital_status', label: 'Marital status', required: false, type: 'text' },
    { key: 'nationality', label: 'Nationality', required: false, type: 'text' },
    { key: 'national_id', label: 'National ID', required: false, type: 'text' },
  ];

  return (
    <div className="flex flex-col gap-gutter-lg">
      <div>
        <h1 className="font-display text-display-lg text-on-surface">
          {isEdit ? 'Edit Employee' : 'New Employee'}
        </h1>
        <p className="font-body text-body-md text-on-surface-variant mt-gutter-xs">
          {isEdit ? 'Update employee record' : 'Create a new employee record'}
        </p>
      </div>

      {error && <Card className="text-error">{error}</Card>}

      <Card>
        <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
          {!isEdit && (
            <div className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-on-surface">
                Employee number (optional, auto-generated if blank)
              </label>
              <Input
                type="text"
                value={form.employee_number}
                onChange={(e) => update('employee_number', e.target.value)}
                placeholder="e.g. KFC-EMP-000028"
              />
              {fieldErrors.employee_number && (
                <p className="font-body text-body-sm text-error">{fieldErrors.employee_number}</p>
              )}
            </div>
          )}

          {fields.map((f) => (
            <div key={f.key} className="flex flex-col gap-gutter-xs">
              <label className="font-label text-label-md text-on-surface">
                {f.label}{f.required ? ' *' : ''}
              </label>
              <Input
                type={f.type}
                value={form[f.key]}
                onChange={(e) => update(f.key, e.target.value)}
                required={f.required}
              />
              {fieldErrors[f.key] && (
                <p className="font-body text-body-sm text-error">{fieldErrors[f.key]}</p>
              )}
            </div>
          ))}

          <div className="flex items-center justify-end gap-gutter-sm pt-gutter-sm border-t border-outline-variant">
            <Button type="button" variant="secondary" onClick={() => navigate('/hr/employees')}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Employee'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
