// Survivor dashboard: own reports only (enforced by the API), per-department progress, messages, notifications.
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FilePlus2, MessageSquare, User, Bell, Siren } from 'lucide-react';
import { api } from '../api/client.js';
import { useI18n, formatDate, LANGUAGES } from '../i18n/I18nProvider.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useNotifications, notificationText } from '../hooks/useNotifications.js';
import { Alert, Button, Card, EmptyState, Field, Modal, PageHeader, Spinner, StatusBadge, useApiErrorMessage, useToast } from '../components/ui.jsx';
import { CaseProgress } from '../components/CaseProgress.jsx';
import { PasswordRules, isStrongPassword } from '../components/PasswordRules.jsx';
import { MessageThread } from '../components/MessageThread.jsx';

export default function DashboardPage() {
  const { t, lang, setLang } = useI18n();
  const { user, setUser } = useAuth();
  const toast = useToast();
  const errMsg = useApiErrorMessage();
  const { notifications } = useNotifications(true);
  const [reports, setReports] = useState(null);
  const [emergencies, setEmergencies] = useState([]);
  const [openId, setOpenId] = useState(null);
  const [profile, setProfile] = useState({ displayName: user.displayName || '', preferredLanguage: user.preferredLanguage });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [pwError, setPwError] = useState('');

  const load = useCallback(() => {
    api('/reports/mine').then((d) => setReports(d.reports)).catch(() => setReports([]));
    api('/emergency/mine').then((d) => setEmergencies(d.emergencies)).catch(() => {});
  }, []);
  useEffect(() => { load(); }, [load]);

  const saveProfile = async (e) => {
    e.preventDefault();
    const d = await api('/auth/me', { method: 'PATCH', body: profile });
    setUser(d.user); setLang(d.user.preferredLanguage); toast(t('common.save'));
  };
  const changePassword = async (e) => {
    e.preventDefault(); setPwError('');
    if (!isStrongPassword(pw.newPassword)) { setPwError(t('auth.pwWeak')); return; }
    try { await api('/auth/password/change', { method: 'POST', body: pw }); setPw({ currentPassword: '', newPassword: '' }); toast(t('dashboard.passwordChanged')); }
    catch (er) { setPwError(errMsg(er)); }
  };
  const open = reports?.find((r) => r.id === openId);

  return (
    <div className="container-page py-10">
      <PageHeader
        title={user.displayName ? t('dashboard.welcome', { name: user.displayName }) : t('dashboard.welcomeAnon')}
        actions={<Button as={Link} to="/report"><FilePlus2 className="h-4 w-4" aria-hidden />{t('dashboard.newReport')}</Button>}
      />
      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <section className="space-y-4" aria-labelledby="reports-h">
          <h2 id="reports-h" className="text-lg font-bold">{t('dashboard.myReports')}</h2>
          {reports === null ? <Spinner /> : reports.length === 0 ? <EmptyState>{t('dashboard.noReports')}</EmptyState> : reports.map((r) => (
            <Card key={r.id} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-mono text-sm font-bold text-brand-darker">{r.referenceNumber}</p>
                  <p className="text-sm text-muted">{t(`incidentType.${r.type}`)} · {t(`categories.${r.type === 'ONLINE' ? 'online' : 'physical'}.${r.category}`)} · {formatDate(r.createdAt, lang)}</p>
                </div>
                <div className="flex items-center gap-2"><StatusBadge status={r.status} /><Button size="sm" variant="outline" onClick={() => setOpenId(r.id)}><MessageSquare className="h-4 w-4" aria-hidden />{t('dashboard.viewCase')}</Button></div>
              </div>
              <CaseProgress report={r} compact />
            </Card>
          ))}

          <h2 className="pt-4 text-lg font-bold"><Siren className="mr-1 inline h-5 w-5 text-danger" aria-hidden />{t('dashboard.emergencies')}</h2>
          {emergencies.length === 0 ? <EmptyState>{t('dashboard.noEmergencies')}</EmptyState> : (
            <Card className="divide-y divide-lilac p-0">
              {emergencies.map((e) => (
                <div key={e.referenceNumber} className="flex flex-wrap items-center gap-2 px-5 py-3 text-sm">
                  <code className="font-bold">{e.referenceNumber}</code><StatusBadge kind="emergency" status={e.status} />
                  <span className="text-muted">{formatDate(e.createdAt, lang, true)}</span>
                  {e.survivorUpdate && <p className="w-full text-muted">{t('emergency.coordinatorUpdate')}: {e.survivorUpdate}</p>}
                </div>
              ))}
            </Card>
          )}
        </section>

        <aside className="space-y-4">
          <Card>
            <h2 className="mb-3 flex items-center gap-2 font-bold"><Bell className="h-5 w-5 text-brand" aria-hidden />{t('dashboard.notifications')}</h2>
            {notifications.length === 0 ? <p className="text-sm text-muted">{t('notify.empty')}</p> : (
              <ul className="max-h-80 space-y-3 overflow-y-auto">
                {notifications.slice(0, 15).map((n) => (
                  <li key={n.id} className="border-l-2 border-brand pl-3 text-sm"><p className={n.readAt ? '' : 'font-semibold'}>{notificationText(t, n)}</p><p className="text-xs text-muted">{formatDate(n.createdAt, lang, true)}</p></li>
                ))}
              </ul>
            )}
          </Card>
          <Card>
            <h2 className="mb-3 flex items-center gap-2 font-bold"><User className="h-5 w-5 text-brand" aria-hidden />{t('dashboard.profile')}</h2>
            <p className="mb-3 text-sm text-muted">{user.email}</p>
            <form onSubmit={saveProfile} className="space-y-3">
              <Field label={t('dashboard.displayName')}>{(p) => <input {...p} className="input" maxLength={80} value={profile.displayName} onChange={(e) => setProfile((x) => ({ ...x, displayName: e.target.value }))} />}</Field>
              <Field label={t('dashboard.preferredLanguage')}>
                {(p) => <select {...p} className="input" value={profile.preferredLanguage} onChange={(e) => setProfile((x) => ({ ...x, preferredLanguage: e.target.value }))}>{LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}</select>}
              </Field>
              <Button type="submit" size="sm">{t('dashboard.saveProfile')}</Button>
            </form>
            <form onSubmit={changePassword} className="mt-5 space-y-3 border-t border-lilac pt-4">
              <p className="text-sm font-semibold">{t('dashboard.changePassword')}</p>
              <Field label={t('dashboard.currentPassword')}>{(p) => <input {...p} type="password" className="input" required autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw((x) => ({ ...x, currentPassword: e.target.value }))} />}</Field>
              <Field label={t('dashboard.newPassword')}>{(p) => <input {...p} type="password" className="input" required minLength={12} maxLength={128} autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw((x) => ({ ...x, newPassword: e.target.value }))} />}</Field>
              <PasswordRules value={pw.newPassword} />
              {pwError && <Alert tone="error">{pwError}</Alert>}
              <Button type="submit" size="sm" variant="outline">{t('common.save')}</Button>
            </form>
          </Card>
        </aside>
      </div>

      <Modal open={Boolean(open)} onClose={() => { setOpenId(null); load(); }} title={open ? `${t('common.reference')}: ${open.referenceNumber}` : ''} size="lg">
        {open && (
          <div className="grid gap-5 md:grid-cols-2">
            <CaseProgress report={open} />
            <div>
              <h3 className="mb-2 font-bold">{t('track.messages')}</h3>
              <MessageThread
                load={async () => (await api(`/messages/incident/${open.id}`)).messages}
                send={(body) => api(`/messages/incident/${open.id}`, { method: 'POST', body: { body } })}
                roleLabel={(m) => (m.mine ? t('chat.you') : t('admin.roles.SUPER_ADMIN'))}
              />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
