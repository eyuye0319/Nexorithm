// Legal / Healthcare / Psychological consoles. The API returns only cases assigned to the signed-in
// admin, with department-scoped fields — identity, GPS and other departments' notes never reach here.
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Lock } from 'lucide-react';
import { api } from '../../api/client.js';
import { useI18n, formatDate } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { Alert, Button, Card, EmptyState, Field, Spinner, StatusBadge, useApiErrorMessage, useToast } from '../../components/ui.jsx';
import { MessageThread } from '../../components/MessageThread.jsx';
import { EvidenceList } from '../../components/EvidenceViewer.jsx';
import { ReportPrivacyConcern } from '../admin/AdminPrivacy.jsx';

const catLabel = (t, c) => t(`categories.${c.type === 'ONLINE' ? 'online' : 'physical'}.${c.category}`);

export function DepartmentCases() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const [cases, setCases] = useState(null);
  const [stats, setStats] = useState(null);
  useEffect(() => {
    api('/department/cases').then((d) => setCases(d.cases)).catch(() => setCases([]));
    api('/department/stats').then(setStats).catch(() => {});
  }, []);
  return (
    <div className="space-y-4">
      {stats && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {['ASSIGNED', 'UNDER_REVIEW', 'IN_PROGRESS', 'COMPLETED'].filter((s) => s !== 'UNDER_REVIEW' || user.department === 'LEGAL').map((s) => (
            <Card key={s} className="p-4"><p className="text-sm text-muted">{t(`status.assignment.${s}`)}</p><p className="mt-1 text-2xl font-bold">{stats.byStatus[s] ?? 0}</p></Card>
          ))}
        </div>
      )}
      <h2 className="text-lg font-bold">{t('dept.myCases')}</h2>
      {!cases ? <Spinner /> : cases.length === 0 ? <EmptyState>{t('dept.noCases')}</EmptyState> : cases.map((c) => (
        <Card key={c.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <Link to={`/department/cases/${c.id}`} className="font-mono font-bold text-brand-darker hover:underline">{c.referenceNumber}</Link>
            <p className="text-sm text-muted">{t(`incidentType.${c.type}`)} · {catLabel(t, c)} · {formatDate(c.assignment.createdAt, lang)}</p>
          </div>
          <div className="flex items-center gap-2"><StatusBadge kind="assignment" status={c.assignment.status} /><Button as={Link} size="sm" variant="outline" to={`/department/cases/${c.id}`}>{t('common.view')}</Button></div>
        </Card>
      ))}
      <ReportPrivacyConcern />
    </div>
  );
}

export function DepartmentCaseDetail() {
  const { id } = useParams();
  const { t, lang } = useI18n();
  const toast = useToast();
  const errMsg = useApiErrorMessage();
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const load = useCallback(() => api(`/department/cases/${id}`).then(setD).catch((e) => setError(errMsg(e))), [id]); // eslint-disable-line
  useEffect(() => { load(); }, [load]);
  if (error) return <Alert tone="error">{error}</Alert>;
  if (!d) return <Spinner />;
  const c = d.case;
  const a = c.assignment;
  const dept = t(`departments.${a.department}`);

  const setStatus = async (status) => {
    try { await api(`/department/assignments/${a.id}/status`, { method: 'PATCH', body: { status } }); toast(t('common.save')); load(); }
    catch (e) { toast(errMsg(e), 'error'); }
  };
  const addNote = async () => {
    try { await api(`/department/assignments/${a.id}/notes`, { method: 'POST', body: { content: note } }); setNote(''); load(); }
    catch (e) { toast(errMsg(e), 'error'); }
  };

  return (
    <div className="space-y-5">
      <Link to="/department" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-dark hover:underline"><ArrowLeft className="h-4 w-4" aria-hidden />{t('dept.myCases')}</Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-mono text-2xl font-bold text-brand-darker">{c.referenceNumber}</h2>
          <p className="text-sm text-muted">{t(`incidentType.${c.type}`)} · {catLabel(t, c)} · {t('admin.incidentDate')}: {formatDate(c.incidentDate, lang)}</p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge kind="assignment" status={a.status} />
          <select className="input w-auto py-2 text-sm" value="" aria-label={t('dept.updateStatus')} onChange={(e) => e.target.value && setStatus(e.target.value)}>
            <option value="">{t('dept.updateStatus')}…</option>
            {d.allowedStatuses.filter((s) => s !== a.status).map((s) => <option key={s} value={s}>{t(`status.assignment.${s}`)}</option>)}
          </select>
        </div>
      </div>
      <div className="grid gap-5 xl:grid-cols-[1.3fr_1fr]">
        <div className="space-y-5">
          <Card>
            <h3 className="mb-2 font-bold">{t('dept.summary')}</h3>
            <p className="whitespace-pre-wrap rounded-xl bg-pale p-3 text-sm">{a.sharedSummary}</p>
            <h3 className="mb-2 mt-4 font-bold">{t('dept.survivorNarrative')}</h3>
            {c.survivorConsentedToShare ? (
              <>
                {c.platform && <p className="mb-1 text-sm"><span className="text-muted">{t('admin.platform')}:</span> {c.platform}</p>}
                {c.locationText && <p className="mb-1 text-sm"><span className="text-muted">{t('admin.location')}:</span> {c.locationText}</p>}
                <p className="whitespace-pre-wrap rounded-xl bg-pale p-3 text-sm">{c.description}</p>
              </>
            ) : <Alert tone="info"><Lock className="mr-1 inline h-4 w-4" aria-hidden />{t('dept.narrativeWithheld')}</Alert>}
          </Card>
          <Card>
            <h3 className="mb-2 font-bold">{t('admin.evidence')}</h3>
            {a.evidenceAccess ? (
              <>
                <p className="mb-2 text-xs text-muted">{t('dept.evidencePurpose')}: {a.evidencePurpose}</p>
                <EvidenceList incidentId={c.id} />
              </>
            ) : <EmptyState icon={Lock}>{t('admin.evidenceNotGranted')}</EmptyState>}
          </Card>
          <Card>
            <h3 className="mb-3 font-bold">{t('dept.notes', { department: dept })}</h3>
            <ul className="mb-3 space-y-2">
              {d.notes.map((n) => (
                <li key={n.id} className="rounded-xl bg-pale p-3 text-sm"><p className="whitespace-pre-wrap">{n.content}</p><p className="mt-1 text-xs text-muted">{n.author} · {formatDate(n.createdAt, lang, true)}</p></li>
              ))}
            </ul>
            <Field label={t('dept.addNote')}>{(p) => <textarea {...p} className="input min-h-20" maxLength={5000} placeholder={t('dept.notePlaceholder')} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
            <Button className="mt-2" size="sm" disabled={note.trim().length < 2} onClick={addNote}>{t('dept.addNote')}</Button>
          </Card>
        </div>
        <div className="space-y-5">
          <Card>
            <h3 className="mb-3 font-bold">{t('dept.messagesCoordinator')}</h3>
            <MessageThread
              load={async () => (await api(`/messages/assignment/${a.id}`)).messages}
              send={(body, isInfoRequest) => api(`/messages/assignment/${a.id}`, { method: 'POST', body: { body, isInfoRequest } })}
              roleLabel={(m) => t(`admin.roles.${m.senderRole}`)}
              allowInfoRequest infoRequestLabel={t('dept.requestInfo')}
            />
          </Card>
          <Card>
            <h3 className="mb-2 font-bold">{t('dept.history')}</h3>
            <ol className="space-y-1.5 border-l border-lavender pl-4 text-sm">
              {d.history.map((h) => <li key={h.id}>{t(`status.assignment.${h.toStatus}`)} <span className="text-xs text-muted">{formatDate(h.createdAt, lang, true)}</span></li>)}
            </ol>
          </Card>
        </div>
      </div>
    </div>
  );
}
