import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { useI18n, formatDate } from '../../i18n/I18nProvider.jsx';
import { Alert, Button, Card, EmptyState, Field, Spinner, StatusBadge, useToast } from '../../components/ui.jsx';

/** Any administrator can raise a privacy concern (used in department consoles too). */
export function ReportPrivacyConcern() {
  const { t } = useI18n();
  const toast = useToast();
  const [desc, setDesc] = useState('');
  const submit = async () => {
    await api('/admin/privacy-incidents', { method: 'POST', body: { description: desc } });
    setDesc(''); toast(t('common.save'));
  };
  return (
    <Card className="space-y-3">
      <h3 className="font-bold">{t('admin.reportPrivacy')}</h3>
      <Field label={t('admin.privacyDescription')}>{(p) => <textarea {...p} className="input min-h-20" maxLength={4000} value={desc} onChange={(e) => setDesc(e.target.value)} />}</Field>
      <Button size="sm" disabled={desc.trim().length < 10} onClick={submit}>{t('common.submit')}</Button>
    </Card>
  );
}

export default function AdminPrivacy() {
  const { t, lang } = useI18n();
  const [list, setList] = useState(null);
  const [edits, setEdits] = useState({});
  const load = useCallback(() => api('/admin/privacy-incidents').then((d) => setList(d.incidents)), []);
  useEffect(() => { load(); }, [load]);
  const upd = (id, k, v) => setEdits((x) => ({ ...x, [id]: { ...x[id], [k]: v } }));
  const save = async (pi) => {
    const e = edits[pi.id] || {};
    await api(`/admin/privacy-incidents/${pi.id}`, { method: 'PATCH', body: { status: e.status || pi.status, resolution: e.resolution ?? pi.resolution ?? '' } });
    load();
  };
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold">{t('admin.privacy')}</h2>
      <Alert>{t('admin.humanReview')}</Alert>
      <ReportPrivacyConcern />
      {!list ? <Spinner /> : list.length === 0 ? <EmptyState>{t('common.noResults')}</EmptyState> : list.map((pi) => (
        <Card key={pi.id} className="space-y-3">
          <div className="flex flex-wrap items-center gap-2"><StatusBadge kind="privacy" status={pi.status} /><span className="text-xs text-muted">{formatDate(pi.createdAt, lang, true)} · #{pi.id.slice(0, 8)}</span></div>
          <p className="whitespace-pre-wrap text-sm">{pi.description}</p>
          <div className="grid gap-3 sm:grid-cols-[200px_1fr_auto] sm:items-end">
            <select className="input" value={edits[pi.id]?.status || pi.status} onChange={(e) => upd(pi.id, 'status', e.target.value)} aria-label={t('common.status')}>
              {['OPEN', 'INVESTIGATING', 'RESOLVED', 'DISMISSED'].map((s) => <option key={s} value={s}>{t(`status.privacy.${s}`)}</option>)}
            </select>
            <input className="input" placeholder={t('admin.resolution')} defaultValue={pi.resolution || ''} onChange={(e) => upd(pi.id, 'resolution', e.target.value)} />
            <Button size="sm" onClick={() => save(pi)}>{t('common.save')}</Button>
          </div>
        </Card>
      ))}
    </div>
  );
}
