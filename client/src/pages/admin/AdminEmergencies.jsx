import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, MapPin } from 'lucide-react';
import { api } from '../../api/client.js';
import { useI18n, formatDate } from '../../i18n/I18nProvider.jsx';
import { Alert, Badge, Button, Card, EmptyState, Field, Spinner, StatusBadge, useApiErrorMessage, useToast } from '../../components/ui.jsx';

const typeKey = (k) => `emergency.type${k[0].toUpperCase()}${k.slice(1)}`;

export function AdminEmergencies() {
  const { t, lang } = useI18n();
  const [list, setList] = useState(null);
  useEffect(() => {
    const load = () => api('/admin/emergencies').then((d) => setList(d.emergencies)).catch(() => setList([]));
    load();
    const id = setInterval(load, 15000);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold">{t('admin.emergencies')}</h2>
      <Alert tone="warning">{t('emergency.disclaimer')}</Alert>
      {!list ? <Spinner /> : list.length === 0 ? <EmptyState>{t('common.noResults')}</EmptyState> : (
        <Card className="p-0"><div className="table-wrap"><table className="w-full min-w-[640px] text-sm">
          <thead className="border-b border-lilac text-left text-muted"><tr><th className="px-4 py-3">{t('common.reference')}</th><th>{t('admin.assistanceType')}</th><th>{t('common.status')}</th><th>{t('admin.location')}</th><th>{t('common.created')}</th></tr></thead>
          <tbody className="divide-y divide-lilac">
            {list.map((e) => (
              <tr key={e.id} className={['SUBMITTED', 'RECEIVED'].includes(e.status) ? 'bg-red-50/60' : ''}>
                <td className="px-4 py-3"><Link className="font-mono font-bold text-brand-darker hover:underline" to={`/admin/emergencies/${e.id}`}>{e.referenceNumber}</Link></td>
                <td>{t(typeKey(e.assistanceType))}</td>
                <td><StatusBadge kind="emergency" status={e.status} /></td>
                <td>{e.locationShared ? <Badge><MapPin className="h-3 w-3" />{t('emergency.locationSharedYes')}</Badge> : <span className="text-muted">—</span>}</td>
                <td className="text-muted">{formatDate(e.createdAt, lang, true)}</td>
              </tr>
            ))}
          </tbody>
        </table></div></Card>
      )}
    </div>
  );
}

export function AdminEmergencyDetail() {
  const { id } = useParams();
  const { t, lang } = useI18n();
  const toast = useToast();
  const errMsg = useApiErrorMessage();
  const [d, setD] = useState(null);
  const [form, setForm] = useState({ status: '', assignedTeam: '', coordinatorNote: '', survivorUpdate: '' });
  const load = useCallback(() => api(`/admin/emergencies/${id}`).then((x) => {
    setD(x);
    setForm({ status: x.emergency.status, assignedTeam: x.emergency.assignedTeam || '', coordinatorNote: x.emergency.coordinatorNote || '', survivorUpdate: x.emergency.survivorUpdate || '' });
  }), [id]);
  useEffect(() => { load(); }, [load]);
  if (!d) return <Spinner />;
  const e = d.emergency;
  const set = (k) => (x) => setForm((f) => ({ ...f, [k]: x.target.value }));
  const save = async () => {
    try { await api(`/admin/emergencies/${id}`, { method: 'PATCH', body: form }); toast(t('common.save')); load(); }
    catch (er) { toast(errMsg(er), 'error'); }
  };
  return (
    <div className="space-y-5">
      <Link to="/admin/emergencies" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-dark hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden />{t('admin.emergencies')}</Link>
      <h2 className="text-xl font-bold">{t('admin.emergencyDetail', { ref: e.referenceNumber })}</h2>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="space-y-3 text-sm">
          <div className="flex items-center gap-2"><StatusBadge kind="emergency" status={e.status} /><span className="text-muted">{formatDate(e.createdAt, lang, true)}</span></div>
          <p><span className="text-muted">{t('admin.assistanceType')}:</span> {t(typeKey(e.assistanceType))}</p>
          {e.message && <p className="whitespace-pre-wrap rounded-xl bg-pale p-3">{e.message}</p>}
          <p><span className="text-muted">{t('admin.contact')}:</span> {e.contactMethod}{e.contactValue && `: ${e.contactValue}`}</p>
          {e.latitude != null ? (
            <div className="rounded-xl bg-pale p-3">
              <p className="flex items-center gap-1 font-semibold"><MapPin className="h-4 w-4 text-brand" aria-hidden />{t('admin.sharedLocation')}</p>
              <p className="font-mono">{e.latitude}, {e.longitude} (±{Math.round(e.accuracyM ?? 0)} m) · {formatDate(e.locationSharedAt, lang, true)}</p>
              <a className="text-brand-dark underline" target="_blank" rel="noreferrer noopener" href={`https://www.openstreetmap.org/?mlat=${e.latitude}&mlon=${e.longitude}#map=17/${e.latitude}/${e.longitude}`}>{t('admin.openMap')}</a>
            </div>
          ) : <p className="text-muted">{t('emergency.locationSharedNo')}</p>}
          {e.incidentId && <Link className="text-brand-dark underline" to={`/admin/cases/${e.incidentId}`}>{t('admin.incident')}</Link>}
          <ol className="space-y-1 border-l border-lavender pl-4">
            {d.history.map((h) => <li key={h.id}>{t(`status.emergency.${h.toStatus}`)} <span className="text-xs text-muted">{formatDate(h.createdAt, lang, true)}</span></li>)}
          </ol>
        </Card>
        <Card className="space-y-3">
          <Field label={t('common.status')}>
            {(p) => <select {...p} className="input" value={form.status} onChange={set('status')}>{['RECEIVED', 'UNDER_REVIEW', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'].map((s) => <option key={s} value={s}>{t(`status.emergency.${s}`)}</option>)}</select>}
          </Field>
          <Field label={t('admin.assignedTeam')}>{(p) => <input {...p} className="input" maxLength={120} value={form.assignedTeam} onChange={set('assignedTeam')} />}</Field>
          <Field label={t('admin.survivorUpdate')}>{(p) => <textarea {...p} className="input min-h-20" maxLength={1000} value={form.survivorUpdate} onChange={set('survivorUpdate')} />}</Field>
          <Field label={t('admin.coordinatorNote')}>{(p) => <textarea {...p} className="input min-h-20" maxLength={2000} value={form.coordinatorNote} onChange={set('coordinatorNote')} />}</Field>
          <Button onClick={save}>{t('admin.update')}</Button>
        </Card>
      </div>
    </div>
  );
}
