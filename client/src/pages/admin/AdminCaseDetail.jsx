import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, MapPin, Scale, Stethoscope, Brain, ShieldCheck, Check, X } from 'lucide-react';
import { api } from '../../api/client.js';
import { useI18n, formatDate } from '../../i18n/I18nProvider.jsx';
import { Alert, Badge, Button, Card, Checkbox, Field, Spinner, StatusBadge, cx, useApiErrorMessage, useToast } from '../../components/ui.jsx';
import { MessageThread } from '../../components/MessageThread.jsx';
import { EvidenceList } from '../../components/EvidenceViewer.jsx';

const DEPTS = [['LEGAL', Scale, 'needsLegal', 'consentShareLegal'], ['HEALTHCARE', Stethoscope, 'needsHealthcare', 'consentShareHealthcare'], ['PSYCHOLOGICAL', Brain, 'needsPsychological', 'consentSharePsych']];

export default function AdminCaseDetail() {
  const { id } = useParams();
  const { t, lang } = useI18n();
  const toast = useToast();
  const errMsg = useApiErrorMessage();
  const [c, setC] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api(`/admin/cases/${id}`).then((d) => setC(d.case)).catch((e) => setError(errMsg(e))), [id]); // eslint-disable-line
  useEffect(() => { load(); }, [load]);

  if (error) return <Alert tone="error">{error}</Alert>;
  if (!c) return <Spinner />;
  const catGroup = c.type === 'ONLINE' ? 'online' : 'physical';

  const setStatus = async (status) => {
    try { await api(`/admin/cases/${id}/status`, { method: 'PATCH', body: { status } }); toast(t('common.save')); load(); }
    catch (e) { toast(errMsg(e), 'error'); }
  };

  return (
    <div className="space-y-5">
      <Link to="/admin/cases" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-dark hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden />{t('admin.cases')}</Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-mono text-2xl font-bold text-brand-darker">{c.referenceNumber}</h2>
          <p className="text-sm text-muted">{t(`incidentType.${c.type}`)} · {t(`categories.${catGroup}.${c.category}`)} · {formatDate(c.createdAt, lang, true)}</p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={c.status} />
          <select className="input w-auto py-2 text-sm" aria-label={t('admin.changeStatus')} value="" onChange={(e) => e.target.value && setStatus(e.target.value)}>
            <option value="">{t('admin.changeStatus')}…</option>
            {['RECEIVED', 'UNDER_REVIEW', 'IN_PROGRESS', 'CLOSED'].filter((s) => s !== c.status).map((s) => <option key={s} value={s}>{t(`status.incident.${s}`)}</option>)}
          </select>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.3fr_1fr]">
        <div className="space-y-5">
          <Card>
            <h3 className="mb-3 font-bold">{t('admin.incident')}</h3>
            <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
              <dt className="text-muted">{t('admin.incidentDate')}</dt><dd>{formatDate(c.incidentDate, lang)}{c.incidentTime && ` · ${c.incidentTime}`}</dd>
              {c.platform && <><dt className="text-muted">{t('admin.platform')}</dt><dd>{c.platform}</dd></>}
              {c.locationText && <><dt className="text-muted">{t('admin.location')}</dt><dd>{c.locationText}</dd></>}
              {c.preferredCenter && <><dt className="text-muted">{t('report.preferredCenter')}</dt><dd>{c.preferredCenter.name}</dd></>}
            </dl>
            <h4 className="mb-1 mt-4 text-sm font-semibold">{t('admin.description')}</h4>
            <p className="whitespace-pre-wrap rounded-xl bg-pale p-3 text-sm">{c.description}</p>
          </Card>

          <Card>
            <h3 className="mb-3 font-bold">{t('admin.assignments')}</h3>
            <div className="space-y-4">
              {DEPTS.map(([d, Icon, needKey, consentKey]) => (
                <AssignmentPanel key={d} dept={d} Icon={Icon} requested={c[needKey]} consented={Boolean(c.consent?.[consentKey])}
                  assignment={c.assignments.find((a) => a.department === d)} incidentId={c.id} onChange={load} />
              ))}
              {c.needsProtection && <Alert tone="info"><ShieldCheck className="mr-1 inline h-4 w-4" aria-hidden />{t('departments.PROTECTION')}: {t('admin.requested')}</Alert>}
            </div>
          </Card>

          <Card>
            <h3 className="mb-3 font-bold">{t('admin.evidence')}</h3>
            <EvidenceList incidentId={c.id} />
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <h3 className="mb-3 font-bold">{t('admin.contact')}</h3>
            <p className="mb-2 text-sm"><Badge tone={c.isAnonymous ? 'gray' : 'violet'}>{c.isAnonymous ? t('admin.anonymous') : t('admin.identified')}</Badge>{c.reporter && <span className="ml-2 text-muted">{c.reporter.email}</span>}</p>
            {c.contact ? (
              <dl className="grid gap-x-3 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
                {c.contact.name && <><dt className="text-muted">{t('report.name')}</dt><dd>{c.contact.name}</dd></>}
                {c.contact.contactMethod && <><dt className="text-muted">{t('report.contactQuestion')}</dt><dd>{c.contact.contactMethod}{c.contact.contactValue && `: ${c.contact.contactValue}`}</dd></>}
                <dt className="text-muted">{t('report.safeToContact')}</dt><dd>{c.contact.safeToContact ? t('common.yes') : <span className="font-semibold text-danger">{t('common.no')}</span>}</dd>
              </dl>
            ) : <p className="text-sm text-muted">{t('admin.noContact')}</p>}
            {c.sharedLocation && (
              <div className="mt-3 rounded-xl bg-pale p-3 text-sm">
                <p className="flex items-center gap-1 font-semibold"><MapPin className="h-4 w-4 text-brand" aria-hidden />{t('admin.sharedLocation')}</p>
                <p className="mt-1 font-mono">{c.sharedLocation.latitude}, {c.sharedLocation.longitude} (±{Math.round(c.sharedLocation.accuracyM ?? 0)} m)</p>
                <a className="text-brand-dark underline" target="_blank" rel="noreferrer noopener" href={`https://www.openstreetmap.org/?mlat=${c.sharedLocation.latitude}&mlon=${c.sharedLocation.longitude}#map=17/${c.sharedLocation.latitude}/${c.sharedLocation.longitude}`}>{t('admin.openMap')}</a>
              </div>
            )}
          </Card>
          <Card>
            <h3 className="mb-3 font-bold">{t('admin.consent')}</h3>
            <ul className="grid grid-cols-2 gap-2 text-sm">
              {[['consentToProcess', 'consentProcess'], ['consentShareLegal', 'consentLegal'], ['consentShareHealthcare', 'consentHealthcare'], ['consentSharePsych', 'consentPsych'], ['consentContact', 'consentContactLbl'], ['consentLocation', 'consentLocationLbl']].map(([k, l]) => (
                <li key={k} className="flex items-center gap-1.5">{c.consent?.[k] ? <Check className="h-4 w-4 text-success" aria-hidden /> : <X className="h-4 w-4 text-muted" aria-hidden />}{t(`admin.${l}`)}</li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted">{c.consent?.policyVersion} · {formatDate(c.consent?.acceptedAt, lang, true)}</p>
          </Card>
          <Card>
            <h3 className="mb-3 font-bold">{t('admin.messagesSurvivor')}</h3>
            <MessageThread
              load={async () => (await api(`/messages/incident/${c.id}`)).messages}
              send={(body, isInfoRequest) => api(`/messages/incident/${c.id}`, { method: 'POST', body: { body, isInfoRequest } })}
              roleLabel={(m) => t(`admin.roles.${m.senderRole}`)}
              allowInfoRequest infoRequestLabel={t('admin.infoRequest')}
            />
          </Card>
          {c.emergencies.length > 0 && (
            <Card>
              <h3 className="mb-2 font-bold">{t('admin.emergencies')}</h3>
              {c.emergencies.map((e) => <Link key={e.id} to={`/admin/emergencies/${e.id}`} className="flex items-center gap-2 text-sm"><code>{e.referenceNumber}</code><StatusBadge kind="emergency" status={e.status} /></Link>)}
            </Card>
          )}
          <Card>
            <h3 className="mb-2 font-bold">{t('admin.timeline')}</h3>
            <ol className="space-y-1.5 border-l border-lavender pl-4 text-sm">
              {c.timeline.map((e) => (
                <li key={e.id}><span className="font-medium">{e.entityType}: {e.toStatus}</span><span className="ml-2 text-xs text-muted">{formatDate(e.createdAt, lang, true)}</span></li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </div>
  );
}

function AssignmentPanel({ dept, Icon, requested, consented, assignment, incidentId, onChange }) {
  const { t } = useI18n();
  const toast = useToast();
  const errMsg = useApiErrorMessage();
  const [admins, setAdmins] = useState([]);
  const [form, setForm] = useState({ assignedAdminId: '', sharedSummary: '', evidenceAccess: false, evidencePurpose: '' });
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [showThread, setShowThread] = useState(false);

  useEffect(() => { if (requested) api(`/admin/departments/${dept}/admins`).then((d) => setAdmins(d.admins)).catch(() => {}); }, [dept, requested]);
  useEffect(() => {
    if (assignment) setForm({ assignedAdminId: assignment.assignedAdminId || '', sharedSummary: assignment.sharedSummary, evidenceAccess: assignment.evidenceAccess, evidencePurpose: assignment.evidencePurpose || '' });
  }, [assignment]);

  if (!requested) {
    return <div className="flex items-center gap-2 rounded-xl border border-dashed border-lavender p-3 text-sm text-muted"><Icon className="h-4 w-4" aria-hidden />{t(`departments.${dept}`)} — {t('admin.notRequestedBySurvivor')}</div>;
  }
  const save = async () => {
    setBusy(true);
    try {
      if (assignment) await api(`/admin/assignments/${assignment.id}`, { method: 'PATCH', body: form });
      else await api(`/admin/cases/${incidentId}/assignments`, { method: 'POST', body: { department: dept, ...form } });
      toast(t('common.save')); setEditing(false); onChange();
    } catch (e) { toast(e.details?.map((d) => d.message).join(' · ') || errMsg(e), 'error'); } finally { setBusy(false); }
  };
  const showForm = !assignment || editing;

  return (
    <div className={cx('rounded-xl border p-4', assignment ? 'border-lilac bg-white' : 'border-amber-200 bg-amber-50/40')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 font-semibold"><Icon className="h-4 w-4 text-brand" aria-hidden />{t(`departments.${dept}`)}</p>
        <div className="flex items-center gap-2">
          {assignment ? <StatusBadge kind="assignment" status={assignment.status} /> : <Badge tone="amber">{t('status.assignment.REQUESTED')}</Badge>}
          {assignment && !editing && <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>{t('admin.edit')}</Button>}
        </div>
      </div>
      {!consented && <p className="mt-2 text-xs font-medium text-warning">{t('admin.noConsentForDetails')}</p>}
      {assignment && !editing && (
        <div className="mt-2 space-y-1 text-sm">
          <p><span className="text-muted">{t('admin.assignTo')}:</span> {assignment.assignedAdminName || '—'}</p>
          <p className="whitespace-pre-wrap text-muted">{assignment.sharedSummary}</p>
          <p className="text-xs">{t('admin.evidence')}: {assignment.evidenceAccess ? <Badge tone="violet">{assignment.evidencePurpose}</Badge> : t('common.none')}</p>
          <button className="text-xs font-semibold text-brand-dark underline" onClick={() => setShowThread((s) => !s)}>{t('admin.messagesDept', { department: t(`departments.${dept}`) })}</button>
          {showThread && (
            <div className="pt-2">
              <MessageThread
                load={async () => (await api(`/messages/assignment/${assignment.id}`)).messages}
                send={(body) => api(`/messages/assignment/${assignment.id}`, { method: 'POST', body: { body } })}
                roleLabel={(m) => t(`admin.roles.${m.senderRole}`)}
              />
            </div>
          )}
        </div>
      )}
      {showForm && (
        <div className="mt-3 space-y-3">
          <Field label={t('admin.assignTo')}>
            {(p) => (
              <select {...p} className="input" value={form.assignedAdminId} onChange={(e) => setForm((f) => ({ ...f, assignedAdminId: e.target.value }))}>
                <option value="">{t('admin.chooseAdmin')}</option>
                {admins.map((a) => <option key={a.id} value={a.id}>{a.fullName} ({a.title || a.email})</option>)}
              </select>
            )}
          </Field>
          <Field label={t('admin.sharedSummary')} hint={t('admin.sharedSummaryHint')}>
            {(p) => <textarea {...p} className="input min-h-24" maxLength={3000} value={form.sharedSummary} onChange={(e) => setForm((f) => ({ ...f, sharedSummary: e.target.value }))} />}
          </Field>
          <Checkbox checked={form.evidenceAccess} disabled={!consented} onChange={(v) => setForm((f) => ({ ...f, evidenceAccess: v }))} label={t('admin.evidenceAccess')} />
          {form.evidenceAccess && (
            <Field label={t('admin.evidencePurpose')}>
              {(p) => <input {...p} className="input" maxLength={500} value={form.evidencePurpose} onChange={(e) => setForm((f) => ({ ...f, evidencePurpose: e.target.value }))} />}
            </Field>
          )}
          <div className="flex gap-2">
            <Button size="sm" loading={busy} disabled={!form.assignedAdminId || form.sharedSummary.trim().length < 10} onClick={save}>{assignment ? t('common.save') : t('admin.assign')}</Button>
            {editing && <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>{t('common.cancel')}</Button>}
          </div>
        </div>
      )}
    </div>
  );
}
