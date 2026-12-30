import { useEffect, useState } from 'react';
import { api, BASE_URL } from '../api';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';

export default function Documents() {
  const [docs, setDocs] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showUpload, setShowUpload] = useState(false);
  const [uploadFile, setUploadFile] = useState(null);
  const [uploadCategory, setUploadCategory] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [downloadError, setDownloadError] = useState('');

  async function loadData() {
    const [d, c] = await Promise.all([
      api('GET', '/portal/documents'),
      api('GET', '/portal/document-categories'),
    ]);
    if (d.status === 200) setDocs(d.body.data || []);
    else setError(d.body?.message || 'Failed to load documents');
    if (c.status === 200) setCategories(c.body.data || []);
    setLoading(false);
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await loadData();
      if (cancelled) return;
    })();
    return () => { cancelled = true; };
  }, []);

  async function handleDownload(doc) {
    setDownloadError('');
    const res = await fetch(`${BASE_URL}/documents/${doc.public_id}/download`, { credentials: 'include' });
    if (!res.ok) {
      setDownloadError('Download failed');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = doc.original_filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleUpload(e) {
    e.preventDefault();
    if (!uploadFile) return;
    setUploading(true);
    setUploadError('');
    const reader = new FileReader();
    reader.onload = async () => {
      const base64 = reader.result.split(',')[1];
      const r = await api('POST', '/portal/documents', {
        filename: uploadFile.name,
        mime_type: uploadFile.type || 'application/octet-stream',
        content_base64: base64,
        category_public_id: uploadCategory || undefined,
      });
      setUploading(false);
      if (r.status === 201 || r.status === 200) {
        setShowUpload(false);
        setUploadFile(null);
        setUploadCategory('');
        loadData();
      } else {
        setUploadError(r.body?.message || 'Upload failed');
      }
    };
    reader.readAsDataURL(uploadFile);
  }

  if (loading) return <Card>Loading documents...</Card>;
  if (error) return <Card className="text-error">{error}</Card>;

  return (
    <div className="flex flex-col gap-gutter-lg">
      <div className="flex items-center justify-between flex-wrap gap-gutter-sm">
        <div>
          <h1 className="font-display text-display-lg text-on-surface">My Documents</h1>
          <p className="font-body text-body-md text-on-surface-variant mt-gutter-xs">Documents linked to your employee record</p>
        </div>
        <Button onClick={() => setShowUpload(true)}>Upload Document</Button>
      </div>

      {downloadError && <Card className="text-error">{downloadError}</Card>}

      {docs.length === 0 ? (
        <Card><p className="text-on-surface-variant">No documents available.</p></Card>
      ) : (
        <Card>
          <ul className="flex flex-col gap-gutter-sm">
            {docs.map((d) => (
              <li key={d.public_id} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-sm border-b border-outline-variant pb-gutter-sm last:border-b-0">
                <div className="flex flex-col min-w-0">
                  <span className="font-body text-body-md text-on-surface break-words">{d.original_filename}</span>
                  <span className="font-body text-body-sm text-on-surface-variant">
                    {d.category?.name || 'Uncategorised'} · {d.mime_type} · {Math.round(d.file_size / 1024)} KB
                  </span>
                </div>
                <Button variant="secondary" size="sm" onClick={() => handleDownload(d)}>Download</Button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {showUpload && (
        <div className="fixed inset-0 bg-inverse-surface/40 flex items-center justify-center z-50 p-gutter-md">
          <div className="bg-surface-container-lowest rounded-lg p-gutter-xl w-full max-w-[520px] flex flex-col gap-gutter-md max-h-[90vh] overflow-auto shadow-elevated">
            <h2 className="font-display text-headline-md text-on-surface">Upload Document</h2>
            {uploadError && <p className="text-error text-body-sm">{uploadError}</p>}
            <form onSubmit={handleUpload} className="flex flex-col gap-gutter-md">
              <div className="flex flex-col gap-gutter-xs">
                <label className="font-label text-label-lg text-on-surface">File</label>
                <input
                  type="file"
                  onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                  className="field-control"
                  required
                />
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <label className="font-label text-label-lg text-on-surface">Category</label>
                <select
                  value={uploadCategory}
                  onChange={(e) => setUploadCategory(e.target.value)}
                  className="field-control"
                >
                  <option value="">No category</option>
                  {categories.map((c) => (
                    <option key={c.public_id} value={c.public_id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-gutter-sm">
                <Button variant="secondary" type="button" onClick={() => setShowUpload(false)}>Cancel</Button>
                <Button type="submit" disabled={uploading || !uploadFile}>{uploading ? 'Uploading...' : 'Upload'}</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}