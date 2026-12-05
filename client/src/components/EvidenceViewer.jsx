// In-app evidence viewer. No download controls; short-lived single-use token; watermark with viewer
// identity + time; context menu and dragging disabled. This deters casual copying but CANNOT prevent
// screenshots or photographs — every view is recorded in the audit log.
import { useEffect, useState } from 'react';
import { Eye, FileAudio, FileImage, FileText, ShieldAlert } from 'lucide-react';
import { api } from '../api/client.js';
import { useI18n, formatDate } from '../i18n/I18nProvider.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { Alert, Button, EmptyState, Modal, Spinner } from './ui.jsx';

export function EvidenceList({ incidentId }) {
  const { t, lang } = useI18n();
  const [state, setState] = useState(null);
  const [viewing, setViewing] = useState(null);
  useEffect(() => { api(`/evidence/incident/${incidentId}`).then(setState).catch(() => setState({ evidence: [], access: 'error' })); }, [incidentId]);
  if (!state) return <Spinner />;
  if (state.access === 'not_granted') return <EmptyState icon={ShieldAlert}>{t('admin.evidenceNotGranted')}</EmptyState>;
  if (!state.evidence.length) return <EmptyState>{t('admin.noEvidence')}</EmptyState>;
  return (
    <>
      <ul className="divide-y divide-lilac rounded-xl border border-lilac">
        {state.evidence.map((e, i) => {
          const Icon = e.mimeType.startsWith('image/') ? FileImage : e.mimeType.startsWith('audio/') ? FileAudio : FileText;
          return (
            <li key={e.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
              <Icon className="h-5 w-5 text-brand" aria-hidden />
              <span className="flex-1">#{i + 1} · {e.mimeType} · {(e.sizeBytes / 1024).toFixed(0)} KB · {formatDate(e.createdAt, lang, true)}</span>
              <Button size="sm" variant="outline" onClick={() => setViewing(e)}><Eye className="h-4 w-4" aria-hidden />{t('admin.viewEvidence')}</Button>
            </li>
          );
        })}
      </ul>
      <EvidenceModal item={viewing} onClose={() => setViewing(null)} />
    </>
  );
}

function EvidenceModal({ item, onClose }) {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const [src, setSrc] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    setSrc(null); setError('');
    if (!item) return;
    api(`/evidence/${item.id}/view-token`, { method: 'POST' })
      .then((d) => setSrc(`/api/evidence/view/${encodeURIComponent(d.token)}`))
      .catch(() => setError(t('common.error')));
  }, [item, t]);
  const mark = t('admin.evidenceWatermark', { user: user?.email, time: formatDate(new Date(), lang, true) });
  const block = (e) => e.preventDefault();
  return (
    <Modal open={Boolean(item)} onClose={onClose} title={t('admin.evidenceViewer')} size="xl">
      <Alert tone="warning" className="mb-3">{t('admin.evidenceNotice')}</Alert>
      {error && <Alert tone="error">{error}</Alert>}
      {!src && !error && <Spinner />}
      {src && item && (
        <div className="no-select relative overflow-hidden rounded-xl bg-ink/5" onContextMenu={block} onDragStart={block}>
          {item.mimeType.startsWith('image/') && <img src={src} alt="" draggable={false} className="pointer-events-none mx-auto max-h-[65vh] object-contain" />}
          {item.mimeType.startsWith('audio/') && <audio src={src} controls controlsList="nodownload noplaybackrate" className="w-full p-6" />}
          {item.mimeType === 'application/pdf' && <iframe src={`${src}#toolbar=0&navpanes=0`} title={t('admin.evidenceViewer')} className="h-[65vh] w-full" sandbox="" />}
          <div aria-hidden className="pointer-events-none absolute inset-0 grid grid-cols-2 place-items-center gap-8 overflow-hidden p-4 opacity-25">
            {Array.from({ length: 6 }).map((_, i) => <span key={i} className="-rotate-[24deg] whitespace-nowrap text-sm font-bold text-brand-darker">{mark}</span>)}
          </div>
        </div>
      )}
    </Modal>
  );
}
