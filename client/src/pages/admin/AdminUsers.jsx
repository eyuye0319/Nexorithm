import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { UserPlus } from 'lucide-react';
import { api, fieldErrors } from '../../api/client.js';
import { useI18n, formatDate } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { Alert, Button, Card, Field, Modal, Spinner, StatusBadge, useApiErrorMessage, useToast } from '../../components/ui.jsx';

export default function AdminUsers() {
  const { t, lang } = useI18n();
  const { user: me } = useAuth();
  const toast = useToast();
  const errMsg = useApiErrorMessage();
  const [users, setUsers] = useState(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ email: '', fullName: '', role: 'LEGAL_ADMIN', title: '' });
  const [errors, setErrors] = useState({});
  const [change, setChange] = useState(null);
  const load = useCallback(() => api('/admin/users').then((d) => setUsers(d.users)), []);
  useEffect(() => { load(); }, [load]);

  const create = async () => {
    setErrors({});
    try {
      await api('/admin/users', { method: 'POST', body: form });
      toast(t('admin.setupEmail')); setCreating(false); setForm({ email: '', fullName: '', role: 'LEGAL_ADMIN', title: '' }); load();
    } catch (e) { setErrors({ ...fieldErrors(e), _: errMsg(e) }); }
  };
  const changeStatus = async () => {
    try { await api(`/admin/users/${change.user.id}/status`, { method: 'PATCH', body: { status: change.status, reason: change.reason } }); setChange(null); load(); }
    catch (e) { toast(errMsg(e), 'error'); }
  };
  const setF = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">{t('admin.admins')}</h2>
        <Button onClick={() => setCreating(true)}><UserPlus className="h-4 w-4" aria-hidden />{t('admin.createAdmin')}</Button>
      </div>
      {!users ? <Spinner /> : (
        <Card className="p-0"><div className="table-wrap"><table className="w-full min-w-[760px] text-sm">
          <thead className="border-b border-lilac text-left text-muted"><tr><th className="px-4 py-3">{t('admin.fullName')}</th><th>{t('admin.role')}</th><th>{t('common.status')}</th><th>{t('admin.openAssignments')}</th><th>{t('admin.lastLogin')}</th><th>{t('common.actions')}</th></tr></thead>
          <tbody className="divide-y divide-lilac">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-3"><p className="font-medium">{u.adminProfile?.fullName}</p><p className="text-xs text-muted">{u.email}</p></td>
                <td>{t(`admin.roles.${u.role}`)}</td>
                <td><StatusBadge kind="account" status={u.status} /></td>
                <td>{u.openAssignments}</td>
                <td className="text-muted">{u.lastLoginAt ? formatDate(u.lastLoginAt, lang, true) : '—'}</td>
                <td className="space-x-1 whitespace-nowrap pr-4">
                  <Button as={Link} size="sm" variant="ghost" to={`/admin/audit?actorId=${u.id}`}>{t('admin.activity')}</Button>
                  {u.id !== me.id && (u.status === 'ACTIVE' ? (
                    <>
                      <Button size="sm" variant="outline" onClick={() => setChange({ user: u, status: 'SUSPENDED', reason: '' })}>{t('admin.suspend')}</Button>
                      <Button size="sm" variant="ghost" onClick={() => setChange({ user: u, status: 'DEACTIVATED', reason: '' })}>{t('admin.deactivate')}</Button>
                    </>
                  ) : <Button size="sm" variant="success" onClick={() => setChange({ user: u, status: 'ACTIVE', reason: '' })}>{t('admin.activate')}</Button>)}
                </td>
              </tr>
            ))}
          </tbody>
        </table></div></Card>
      )}
      <Modal open={creating} onClose={() => setCreating(false)} title={t('admin.createAdmin')}
        footer={<><Button variant="ghost" onClick={() => setCreating(false)}>{t('common.cancel')}</Button><Button onClick={create}>{t('admin.createAdmin')}</Button></>}>
        <div className="space-y-3">
          <Field label={t('admin.fullName')} error={errors.fullName}>{(p) => <input {...p} className="input" value={form.fullName} onChange={setF('fullName')} />}</Field>
          <Field label={t('auth.email')} error={errors.email}>{(p) => <input {...p} type="email" className="input" value={form.email} onChange={setF('email')} />}</Field>
          <Field label={t('admin.role')}>{(p) => <select {...p} className="input" value={form.role} onChange={setF('role')}>{['LEGAL_ADMIN', 'MEDICAL_ADMIN', 'PSYCH_ADMIN'].map((r) => <option key={r} value={r}>{t(`admin.roles.${r}`)}</option>)}</select>}</Field>
          <Field label={t('admin.title')} optional>{(p) => <input {...p} className="input" value={form.title} onChange={setF('title')} />}</Field>
          <Alert>{t('admin.setupEmail')}</Alert>
          {errors._ && <Alert tone="error">{errors._}</Alert>}
        </div>
      </Modal>
      <Modal open={Boolean(change)} onClose={() => setChange(null)} title={change ? `${change.user.adminProfile?.fullName} → ${t(`status.account.${change.status}`)}` : ''}
        footer={<><Button variant="ghost" onClick={() => setChange(null)}>{t('common.cancel')}</Button><Button disabled={(change?.reason || '').length < 3} onClick={changeStatus}>{t('common.confirm')}</Button></>}>
        <Field label={t('admin.reason')}>{(p) => <textarea {...p} className="input" value={change?.reason || ''} onChange={(e) => setChange((s) => ({ ...s, reason: e.target.value }))} />}</Field>
      </Modal>
    </div>
  );
}
