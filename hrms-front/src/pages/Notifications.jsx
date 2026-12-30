import { useEffect, useState, useCallback } from 'react';
import { api } from '../api';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';

const TYPE_LABELS = {
  announcement: 'Announcement',
  approval_request: 'Approval request',
  approval_action: 'Approval decision',
  system: 'System',
};

function typeLabel(type) {
  return TYPE_LABELS[type] || type || 'Notification';
}

function formatDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  });
}

function notifyChanged() {
  window.dispatchEvent(new Event('notifications:changed'));
}

export default function Notifications() {
  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState({ page: 1, pageSize: 20, total: 0, totalPages: 0 });
  const [page, setPage] = useState(1);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [includeDismissed, setIncludeDismissed] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [acting, setActing] = useState('');

  const loadUnreadCount = useCallback(async () => {
    try {
      const r = await api('GET', '/notifications/unread-count');
      if (r.status === 200) setUnreadCount(r.body?.data?.unread || 0);
    } catch {
      // Keep the previous count on a network error.
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await api('GET', '/notifications/unread-count');
        if (!cancelled && r.status === 200) setUnreadCount(r.body?.data?.unread || 0);
      } catch {
        // Keep the previous count on a network error.
      }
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
        if (unreadOnly) params.set('unread_only', 'true');
        if (includeDismissed) params.set('include_dismissed', 'true');
        const r = await api('GET', `/notifications?${params.toString()}`);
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
          setError(r.body?.message || 'Failed to load notifications');
        }
      } catch (err) {
        if (!cancelled) setError(err?.message || 'Network error');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [page, unreadOnly, includeDismissed, reloadKey]);

  function refreshAll() {
    setReloadKey((k) => k + 1);
    loadUnreadCount();
    notifyChanged();
  }

  async function handleMarkRead(item) {
    setError('');
    setSuccess('');
    setActing(item.public_id + ':read');
    try {
      const r = await api('POST', `/notifications/${item.public_id}/read`);
      if (r.status === 200) {
        setSuccess(`Marked "${item.title}" as read.`);
        refreshAll();
      } else {
        setError(r.body?.message || 'Failed to mark notification as read');
      }
    } catch (err) {
      setError(err?.message || 'Network error');
    }
    setActing('');
  }

  async function handleDismiss(item) {
    setError('');
    setSuccess('');
    setActing(item.public_id + ':dismiss');
    try {
      const r = await api('POST', `/notifications/${item.public_id}/dismiss`);
      if (r.status === 200) {
        setSuccess(`Dismissed "${item.title}".`);
        refreshAll();
      } else {
        setError(r.body?.message || 'Failed to dismiss notification');
      }
    } catch (err) {
      setError(err?.message || 'Network error');
    }
    setActing('');
  }

  async function handleMarkAllRead() {
    if (!window.confirm('Mark all notifications as read?')) return;
    setError('');
    setSuccess('');
    setActing('all');
    try {
      const r = await api('POST', '/notifications/read-all');
      if (r.status === 200) {
        const updated = r.body?.data?.updated ?? 0;
        setSuccess(updated > 0 ? `Marked ${updated} notification${updated === 1 ? '' : 's'} as read.` : 'No unread notifications to mark.');
        refreshAll();
      } else {
        setError(r.body?.message || 'Failed to mark all notifications as read');
      }
    } catch (err) {
      setError(err?.message || 'Network error');
    }
    setActing('');
  }

  return (
    <div className="flex flex-col gap-gutter-lg">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-gutter-md">
        <div>
          <h1 className="font-display text-display-lg text-on-surface">Notifications</h1>
          <p className="font-body text-body-md text-on-surface-variant mt-gutter-xs">
            {unreadCount > 0 ? `You have ${unreadCount} unread notification${unreadCount === 1 ? '' : 's'}.` : 'You have no unread notifications.'}
          </p>
        </div>
        <div className="flex items-center gap-gutter-sm shrink-0">
          <Badge variant={unreadCount > 0 ? 'gold' : 'neutral'} dot>{unreadCount} unread</Badge>
          <Button
            variant="secondary"
            size="sm"
            disabled={unreadCount === 0 || loading || Boolean(acting)}
            onClick={handleMarkAllRead}
          >
            {acting === 'all' ? 'Marking...' : 'Mark all as read'}
          </Button>
        </div>
      </div>

      {success && (
        <Card className="text-on-success-container bg-success-container border-success/20" role="status">
          {success}
        </Card>
      )}
      {error && (
        <Card className="text-error" role="alert">{error}</Card>
      )}

      <Card>
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-gutter-md mb-gutter-md">
          <div className="flex flex-col sm:flex-row gap-gutter-md w-full sm:max-w-xl">
            <div className="flex flex-col gap-gutter-xs flex-1">
              <label htmlFor="notification-filter" className="font-label text-label-md text-on-surface">Show</label>
              <select
                id="notification-filter"
                value={unreadOnly ? 'unread' : 'all'}
                onChange={(e) => { setUnreadOnly(e.target.value === 'unread'); setPage(1); }}
                className="field-control"
              >
                <option value="all">All notifications</option>
                <option value="unread">Unread only</option>
              </select>
            </div>
            <label htmlFor="notification-dismissed" className="flex items-center gap-gutter-sm font-body text-body-md text-on-surface sm:pt-gutter-md">
              <input
                id="notification-dismissed"
                type="checkbox"
                checked={includeDismissed}
                onChange={(e) => { setIncludeDismissed(e.target.checked); setPage(1); }}
                className="h-4 w-4 accent-royal-purple"
              />
              <span>Show dismissed</span>
            </label>
          </div>
          <div className="flex items-center gap-gutter-sm shrink-0">
            {!loading && <span className="font-label text-label-md text-on-surface-variant">{meta.total} total</span>}
            <Button variant="secondary" size="sm" onClick={refreshAll}>Refresh</Button>
          </div>
        </div>

        {loading ? (
          <p className="font-body text-body-md text-on-surface-variant">Loading...</p>
        ) : items.length === 0 ? (
          <p className="font-body text-body-md text-on-surface-variant">No notifications found.</p>
        ) : (
          <ul className="flex flex-col gap-gutter-sm">
            {items.map((item) => (
              <li
                key={item.public_id}
                className={`flex flex-col sm:flex-row sm:items-start sm:justify-between gap-gutter-sm p-gutter-md rounded-DEFAULT border ${
                  item.is_read ? 'border-outline-variant bg-surface-container' : 'border-royal-purple/30 bg-primary-tint'
                }`}
              >
                <div className="min-w-0">
                  <p className={`font-body text-body-md text-on-surface ${item.is_read ? '' : 'font-semibold'}`}>
                    {item.title}
                  </p>
                  {item.message && (
                    <p className="font-body text-body-sm text-on-surface-variant mt-gutter-xs whitespace-pre-line">{item.message}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-gutter-xs mt-gutter-sm">
                    <Badge variant={item.is_read ? 'neutral' : 'gold'}>{item.is_read ? 'read' : 'unread'}</Badge>
                    <Badge variant="primary">{typeLabel(item.notification_type)}</Badge>
                    {item.dismissed_at && <Badge variant="error">dismissed</Badge>}
                    <span className="font-body text-body-sm text-on-surface-variant">{formatDateTime(item.created_at)}</span>
                  </div>
                  {item.is_read && item.read_at && (
                    <p className="font-body text-body-sm text-on-surface-variant mt-gutter-xs">
                      Read: {formatDateTime(item.read_at)}
                    </p>
                  )}
                </div>
                {!item.dismissed_at && (
                  <div className="flex flex-wrap items-center gap-gutter-sm shrink-0">
                    {!item.is_read && (
                      <Button
                        size="sm"
                        disabled={Boolean(acting)}
                        onClick={() => handleMarkRead(item)}
                      >
                        {acting === item.public_id + ':read' ? 'Marking...' : 'Mark as read'}
                      </Button>
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={Boolean(acting)}
                      onClick={() => handleDismiss(item)}
                    >
                      {acting === item.public_id + ':dismiss' ? 'Dismissing...' : 'Dismiss'}
                    </Button>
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
      </Card>
    </div>
  );
}
