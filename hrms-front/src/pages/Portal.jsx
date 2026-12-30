import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api } from '../api';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';

export default function Portal() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [announcements, setAnnouncements] = useState([]);

  useEffect(() => {
    (async () => {
      const a = await api('GET', '/portal/announcements');
      if (a.status === 200) setAnnouncements(a.body.data || []);
    })();
  }, []);

  return (
    <div className="flex flex-col gap-gutter-lg">
      <Card>
        <h2 className="font-display text-headline-lg text-on-surface">
          Welcome{user ? `, ${user.first_name || user.email}` : ''}
        </h2>
        <p className="font-body text-body-md text-on-surface-variant mt-gutter-xs">
          Access your profile, leave, documents, and company notices.
        </p>
      </Card>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-md">
        {[{
          label: 'My Profile',
          icon: 'person',
          path: '/profile',
        }, {
          label: 'Time Off',
          icon: 'event_available',
          path: '/time-off',
        }, {
          label: 'My Documents',
          icon: 'description',
          path: '/documents',
        }].map((item) => (
          <button
            key={item.label}
            onClick={() => navigate(item.path)}
            className="bg-surface-container-lowest border border-outline-variant rounded-lg p-gutter-lg flex flex-col items-center gap-gutter-sm hover:border-royal-purple transition-colors w-full justify-center"
          >
            <span className="material-symbols-outlined text-[32px] text-royal-purple" aria-hidden="true">{item.icon}</span>
            <span className="font-label text-label-lg text-on-surface">{item.label}</span>
          </button>
        ))}
      </div>

      <Card>
        <h3 className="font-display text-headline-md text-on-surface mb-gutter-md">Announcements</h3>
        <ul className="flex flex-col gap-gutter-sm">
          {announcements.length === 0 ? (
            <li className="text-on-surface-variant text-body-sm p-gutter-md">
              No announcements yet.
            </li>
          ) : (
            <ul className="flex flex-col gap-gutter-sm">
              {announcements.slice(0, 5).map((a) => (
                <li key={a.public_id} className="border-b border-outline-variant pb-gutter-sm last:border-b-0">
                  <h4 className="font-title text-title-md text-on-surface">{a.title}</h4>
                  <p className="font-body text-body-md text-on-surface-variant mt-gutter-xs">
                    {a.summary || a.content}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </ul>
        <div className="mt-gutter-sm">
          <Button variant="ghost" onClick={() => navigate('/announcements')}>View all notices</Button>
        </div>
      </Card>
    </div>
  );
}