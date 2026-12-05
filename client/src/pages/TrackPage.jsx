import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Lock, Search } from 'lucide-react';
import { api } from '../api/client.js';
import { useI18n, formatDate } from '../i18n/I18nProvider.jsx';
import { notificationText } from '../hooks/useNotifications.js';
import { Alert, Button, Card, Field, PageHeader, StatusBadge, useApiErrorMessage } from '../components/ui.jsx';
import { MessageThread } from '../components/MessageThread.jsx';
import { CaseProgress } from '../components/CaseProgress.jsx';

export default function TrackPage() {
  const { t, lang } = useI18n();
  const errMsg = useApiErrorMessage();
  const [params] = useSearchParams();
  const [creds, setCreds] = useState({ referenceNumber: params.get('ref') || '', trackingCode: '' });
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = async (e) => {
    e?.preventDefault();
    setBusy(true); setError('');
    try { setData(await api('/reports/track', { method: 'POST', body: creds })); }
    catch (er) { setData(null); setError(er.status === 404 ? t('track.notFound') : errMsg(er)); }
    finally { setBusy(false); }
  };
  const close = () => { setData(null); setCreds({ referenceNumber: '', trackingCode: '' }); };

  if (!data) {
    return (
      <div className="container-page max-w-xl py-10">
        <PageHeader title={t('track.title')} intro={t('track.intro')} />
        <Card>
          <form onSubmit={load} className="space-y-4">
            <Field label={t('track.reference')}>
              {(p) => <input {...p} className="input font-mono uppercase" required maxLength={40} placeholder={t('track.referencePlaceholder')} value={creds.referenceNumber} onChange={(e) => setCreds((c) => ({ ...c, referenceNumber: e.target.value }))} autoComplete="off" />}
            </Field>
            <Field label={t('track.code')}>
              {(p) => <input {...p} type="password" className="input font-mono uppercase" required maxLength={40} placeholder={t('track.codePlaceholder')} value={creds.trackingCode} onChange={(e) => setCreds((c) => ({ ...c, trackingCode: e.target.value }))} autoComplete="off" />}
            </Field>
            {error && <Alert tone="error">{error}</Alert>}
            <Button type="submit" loading={busy} className="w-full"><Search className="h-4 w-4" aria-hidden />{t('track.submit')}</Button>
          </form>
        </Card>
      </div>
    );
  }

  const r = data.report;
  return (
    <div className="container-page max-w-4xl py-10">
      <PageHeader
        title={`${t('common.reference')}: ${r.referenceNumber}`}
        intro={`${t(`incidentType.${r.type}`)} · ${formatDate(r.createdAt, lang)}`}
        actions={<Button variant="outline" onClick={close}><Lock className="h-4 w-4" aria-hidden />{t('track.lock')}</Button>}
      />
      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <div className="space-y-6">
          <CaseProgress report={r} />
          {data.emergencies.length > 0 && (
            <Card>
              <h2 className="mb-3 font-bold">{t('track.emergencies')}</h2>
              <ul className="space-y-2 text-sm">
                {data.emergencies.map((e) => (
                  <li key={e.referenceNumber} className="flex flex-wrap items-center gap-2"><code>{e.referenceNumber}</code><StatusBadge kind="emergency" status={e.status} />{e.survivorUpdate && <span className="text-muted">— {e.survivorUpdate}</span>}</li>
                ))}
              </ul>
            </Card>
          )}
          <Card>
            <h2 className="mb-3 font-bold">{t('track.messages')}</h2>
            <MessageThread
              load={async () => (await api('/reports/track', { method: 'POST', body: creds })).messages.map((m) => ({ ...m, mine: m.senderRole === 'SURVIVOR' }))}
              send={(body) => api('/reports/track/messages', { method: 'POST', body: { ...creds, body } })}
              roleLabel={(m) => (m.senderRole === 'SURVIVOR' ? t('chat.you') : t('admin.roles.SUPER_ADMIN'))}
            />
          </Card>
        </div>
        <Card className="h-fit">
          <h2 className="mb-3 font-bold">{t('track.notifications')}</h2>
          <ul className="space-y-3">
            {data.notifications.map((n) => (
              <li key={n.id} className="border-l-2 border-brand pl-3 text-sm">
                <p>{notificationText(t, n)}</p>
                <p className="text-xs text-muted">{formatDate(n.createdAt, lang, true)}</p>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
