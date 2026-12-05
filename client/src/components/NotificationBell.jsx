import { useEffect, useRef, useState } from 'react';
import { Bell } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useI18n, formatDate } from '../i18n/I18nProvider.jsx';
import { useNotifications, notificationText } from '../hooks/useNotifications.js';
import { cx } from './ui.jsx';

export function NotificationBell() {
  const { t, lang } = useI18n();
  const nav = useNavigate();
  const { unread, notifications, markAll, markOne } = useNotifications(true);
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} className="relative rounded-xl p-2 text-brand-darker hover:bg-lilac" aria-label={`${t('nav.notifications')} (${unread})`} aria-expanded={open}>
        <Bell className="h-5 w-5" aria-hidden />
        {unread > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-danger px-1 text-center text-[11px] font-bold text-white">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-[min(92vw,360px)] overflow-hidden rounded-2xl border border-lilac bg-white shadow-xl">
          <div className="flex items-center justify-between border-b border-lilac px-4 py-2.5">
            <p className="font-semibold">{t('notify.title')}</p>
            {unread > 0 && <button className="text-xs font-semibold text-brand-dark hover:underline" onClick={markAll}>{t('notify.markAllRead')}</button>}
          </div>
          <ul className="max-h-96 overflow-y-auto">
            {notifications.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted">{t('notify.empty')}</li>}
            {notifications.map((n) => (
              <li key={n.id}>
                <button
                  className={cx('block w-full px-4 py-3 text-left text-sm hover:bg-pale', !n.readAt && 'bg-lilac/40')}
                  onClick={() => { markOne(n.id); setOpen(false); if (n.link) nav(n.link); }}
                >
                  <span className={cx('block', !n.readAt && 'font-semibold')}>{notificationText(t, n)}</span>
                  <span className="mt-0.5 block text-xs text-muted">{formatDate(n.createdAt, lang, true)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
