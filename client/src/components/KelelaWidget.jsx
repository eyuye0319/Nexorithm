// Persistent floating entry point to Kelela AI on every public page (hidden on /chat itself).
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { MessageCircleHeart } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider.jsx';
import { KelelaChat } from './KelelaChat.jsx';

export function KelelaWidget({ openEmergency }) {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);
  if (pathname.startsWith('/chat')) return null;

  return (
    <>
      {open && (
        <div role="dialog" aria-modal="false" aria-label={t('kelela.name')}
          className="fixed inset-0 z-50 flex flex-col bg-white sm:inset-auto sm:bottom-24 sm:right-5 sm:h-[min(640px,calc(100vh-8rem))] sm:w-[400px] sm:overflow-hidden sm:rounded-2xl sm:shadow-2xl sm:ring-1 sm:ring-lavender">
          <KelelaChat variant="widget" onClose={() => setOpen(false)} openEmergency={() => { setOpen(false); openEmergency?.(); }} />
        </div>
      )}
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={open ? t('kelela.closeChat') : t('kelela.openChat')}
        className={`fixed bottom-5 right-5 z-40 items-center gap-2 rounded-full bg-brand px-4 py-3 font-semibold text-white shadow-lg ring-4 ring-white transition hover:bg-brand-dark focus:outline-none focus-visible:ring-lavender ${open ? 'hidden sm:inline-flex' : 'inline-flex'}`}
      >
        <MessageCircleHeart className="h-6 w-6" aria-hidden />
        <span className="hidden sm:inline">{open ? t('common.close') : t('kelela.openChatShort')}</span>
      </button>
    </>
  );
}
