import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { api } from '../../api/client.js';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { Alert, Badge, Button, Card, Checkbox, Field, Modal, Spinner, VerificationBadge, useApiErrorMessage, useToast } from '../../components/ui.jsx';

const CENTER = { name: '', city: '', region: '', address: '', phone: '', email: '', hours: '', latitude: '', longitude: '', isVerified: false, isDemo: false, isActive: true };
const SERVICE = { centerId: '', category: 'LEGAL', name: '', description: '', phone: '', availability: '', isVerified: false, isDemo: false, isActive: true };
const CATS = ['LEGAL', 'HEALTHCARE', 'PSYCHOLOGICAL', 'PROTECTION', 'SHELTER', 'EMERGENCY', 'ONE_STOP'];
const pick = (o, tmpl) => Object.fromEntries(Object.keys(tmpl).map((k) => [k, o[k] ?? tmpl[k]]));

export default function AdminDirectory() {
  const { t } = useI18n();
  const toast = useToast();
  const errMsg = useApiErrorMessage();
  const [centers, setCenters] = useState(null);
  const [services, setServices] = useState([]);
  const [edit, setEdit] = useState(null); // { kind: 'center'|'service', id?, data }
  const load = useCallback(() => {
    api('/admin/centers').then((d) => setCenters(d.centers));
    api('/admin/services').then((d) => setServices(d.services));
  }, []);
  useEffect(() => { load(); }, [load]);

  const save = async () => {
    const { kind, id, data } = edit;
    const body = { ...data };
    if (kind === 'center') {
      body.latitude = body.latitude === '' || body.latitude == null ? null : Number(body.latitude);
      body.longitude = body.longitude === '' || body.longitude == null ? null : Number(body.longitude);
    } else body.centerId = body.centerId || null;
    try {
      await api(`/admin/${kind === 'center' ? 'centers' : 'services'}${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', body });
      setEdit(null); load(); toast(t('common.save'));
    } catch (e) { toast(e.details?.map((d) => `${d.path}: ${d.message}`).join(' · ') || errMsg(e), 'error'); }
  };
  const verifyCenter = async (c) => {
    const note = window.prompt(t('review.verifyPrompt', { name: c.name }));
    if (note === null) return;
    try { await api(`/admin/centers/${c.id}/verify`, { method: 'POST', body: { note } }); load(); toast(t('review.verifiedToast')); }
    catch (e) { toast(errMsg(e), 'error'); }
  };
  const setD = (k) => (v) => setEdit((e) => ({ ...e, data: { ...e.data, [k]: v?.target ? v.target.value : v } }));
  const input = (k, label, extra = {}) => (
    <Field label={label} className={extra.wide ? 'sm:col-span-2' : ''}>
      {(p) => (extra.area
        ? <textarea {...p} className="input" value={edit.data[k] ?? ''} onChange={setD(k)} />
        : <input {...p} className="input" value={edit.data[k] ?? ''} onChange={setD(k)} inputMode={extra.num ? 'decimal' : undefined} />)}
    </Field>
  );

  if (!centers) return <Spinner />;
  return (
    <div className="space-y-5">
      <Alert tone="warning">{t('support.demoNotice')}</Alert>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">{t('admin.centers')}</h2>
        <Button size="sm" onClick={() => setEdit({ kind: 'center', data: CENTER })}><Plus className="h-4 w-4" aria-hidden />{t('admin.addCenter')}</Button>
      </div>
      {centers.map((c) => (
        <Card key={c.id} className="flex flex-wrap items-center justify-between gap-2 p-4">
          <div>
            <p className="font-semibold">{c.name}</p><p className="text-xs text-muted">{c.city}, {c.region} · {c.phone || '—'}</p>
            <p className="text-xs text-muted">{c.lastVerifiedAt ? t('review.lastVerified', { date: new Date(c.lastVerifiedAt).toLocaleDateString() }) : t('review.neverVerified')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <VerificationBadge isVerified={c.isVerified} isDemo={c.isDemo} />
            {!c.isDemo && <Button size="sm" variant="ghost" onClick={() => verifyCenter(c)}>{t('review.markVerified')}</Button>}
            {!c.isActive && <Badge tone="gray">✕ {t('admin.isActive')}</Badge>}
            <Button size="sm" variant="outline" onClick={() => setEdit({ kind: 'center', id: c.id, data: pick(c, CENTER) })}>{t('admin.edit')}</Button>
          </div>
        </Card>
      ))}
      <div className="flex items-center justify-between pt-2">
        <h2 className="text-lg font-bold">{t('admin.services')}</h2>
        <Button size="sm" onClick={() => setEdit({ kind: 'service', data: SERVICE })}><Plus className="h-4 w-4" aria-hidden />{t('admin.addService')}</Button>
      </div>
      {services.map((s) => (
        <Card key={s.id} className="flex flex-wrap items-center justify-between gap-2 p-4">
          <div><p className="font-semibold">{s.name} <Badge>{t(`serviceCategory.${s.category}`)}</Badge></p><p className="text-xs text-muted">{s.phone || '—'} · {s.availability || ''}</p></div>
          <div className="flex items-center gap-2">
            <VerificationBadge isVerified={s.isVerified} isDemo={s.isDemo} />
            <Button size="sm" variant="outline" onClick={() => setEdit({ kind: 'service', id: s.id, data: pick(s, SERVICE) })}>{t('admin.edit')}</Button>
          </div>
        </Card>
      ))}

      <Modal open={Boolean(edit)} onClose={() => setEdit(null)} title={edit?.kind === 'center' ? t('admin.centers') : t('admin.services')} size="lg"
        footer={<><Button variant="ghost" onClick={() => setEdit(null)}>{t('common.cancel')}</Button><Button onClick={save}>{t('common.save')}</Button></>}>
        {edit && (
          <div className="grid gap-3 sm:grid-cols-2">
            {input('name', t('admin.name'), { wide: true })}
            {edit.kind === 'center' ? (
              <>
                {input('city', t('admin.city'))}
                {input('region', t('admin.region'))}
                {input('address', t('common.address'), { wide: true })}
                {input('phone', t('common.phone'))}
                {input('email', t('common.email'))}
                {input('hours', t('common.hours'), { wide: true })}
                {input('latitude', t('admin.latitude'), { num: true })}
                {input('longitude', t('admin.longitude'), { num: true })}
              </>
            ) : (
              <>
                <Field label={t('common.category')}>{(p) => <select {...p} className="input" value={edit.data.category} onChange={setD('category')}>{CATS.map((c) => <option key={c} value={c}>{t(`serviceCategory.${c}`)}</option>)}</select>}</Field>
                <Field label={t('admin.centers')}>{(p) => <select {...p} className="input" value={edit.data.centerId || ''} onChange={setD('centerId')}><option value="">—</option>{centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</Field>
                {input('description', t('admin.description'), { wide: true, area: true })}
                {input('phone', t('common.phone'))}
                {input('availability', t('common.hours'))}
              </>
            )}
            <div className="flex flex-wrap gap-4 sm:col-span-2">
              <Checkbox checked={edit.data.isVerified} onChange={setD('isVerified')} label={t('admin.isVerified')} />
              <Checkbox checked={edit.data.isDemo} onChange={setD('isDemo')} label={t('admin.isDemo')} />
              <Checkbox checked={edit.data.isActive} onChange={setD('isActive')} label={t('admin.isActive')} />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
