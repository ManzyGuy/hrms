import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { api } from '../api';
import Card from '../components/ui/Card';
import Badge from '../components/ui/Badge';
import Button from '../components/ui/Button';

export default function Announcements() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    (async () => {
      const r = await api('GET', '/portal/announcements');
      if (r.status === 200) setItems(r.body.data || []);
      else setError(r.body?.message || 'Failed to load announcements');
      setLoading(false);
    })();
  }, []);

  if (loading) return <Card>Loading announcements...</Card>;
  if (error) return <Card className="text-error">{error}</Card>;

  if (selected) {
    return (
      <div className="flex flex-col gap-gutter-lg">
        <Button variant="ghost" onClick={() => setSelected(null)}>← Back</Button>
        <Card>
          <h1 className="font-display text-display-lg text-on-surface">{selected.title}</h1>
          <div className="flex items-center gap-gutter-sm mt-gutter-sm text-on-surface-variant">
            <Badge variant={selected.is_pinned ? 'primary' : 'neutral'}>{selected.is_pinned ? 'Pinned' : 'Notice'}</Badge>
            <span className="font-body text-body-sm">{selected.publish_at ? new Date(selected.publish_at).toLocaleDateString() : ''}</span>
            {selected.published_by && <span className="font-body text-body-sm">by {selected.published_by.first_name} {selected.published_by.last_name}</span>}
          </div>
          {selected.summary && <p className="font-body text-body-md text-on-surface-variant mt-gutter-md">{selected.summary}</p>}
          <div className="font-body text-body-lg text-on-surface mt-gutter-md whitespace-pre-wrap">{selected.content}</div>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-gutter-lg">
      <div>
        <h1 className="font-display text-display-lg text-on-surface">Announcements</h1>
        <p className="font-body text-body-md text-on-surface-variant mt-gutter-xs">Company notices and updates</p>
      </div>

      {items.length === 0 ? (
        <Card><p className="text-on-surface-variant">No announcements yet.</p></Card>
      ) : (
        <div className="flex flex-col gap-gutter-md">
          {items.map((a) => (
            <Card key={a.public_id} className="cursor-pointer hover:border-royal-purple transition-colors" onClick={() => setSelected(a)}>
              <div className="flex items-start justify-between gap-gutter-md">
                <div className="flex-1">
                  <h3 className="font-title text-title-lg text-on-surface">{a.title}</h3>
                  {a.summary && <p className="font-body text-body-md text-on-surface-variant mt-gutter-xs">{a.summary}</p>}
                  <p className="font-body text-body-sm text-on-surface-variant mt-gutter-sm">
                    {a.publish_at ? new Date(a.publish_at).toLocaleDateString() : ''}
                    {a.published_by ? ` · ${a.published_by.first_name} ${a.published_by.last_name}` : ''}
                  </p>
                </div>
                {a.is_pinned && <Badge variant="primary">Pinned</Badge>}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}