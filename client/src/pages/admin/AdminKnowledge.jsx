import { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { api } from '../../api/client.js';
import { useI18n, LANGUAGES } from '../../i18n/I18nProvider.jsx';
import { Badge, Button, Card, Checkbox, Field, Modal, Spinner, useApiErrorMessage, useToast } from '../../components/ui.jsx';

const TOPICS = ['gbv_basics', 'reporting', 'legal', 'healthcare', 'psychological', 'safety', 'online_safety', 'emergency', 'app_help'];
const blank = { topic: 'gbv_basics', language: 'en', title: '', content: '', keywords: '', isVerified: true };

export default function AdminKnowledge() {
  const { t } = useI18n();
  const toast = useToast();
  const errMsg = useApiErrorMessage();
  const [list, setList] = useState(null);
  const [filter, setFilter] = useState('');
  const [edit, setEdit] = useState(null);
  const load = useCallback(() => api('/admin/knowledge').then((d) => setList(d.articles)), []);
  useEffect(() => { load(); }, [load]);
  const save = async () => {
    const body = { ...edit.data, keywords: edit.data.keywords.split(',').map((k) => k.trim()).filter(Boolean) };
    try { await api(`/admin/knowledge${edit.id ? `/${edit.id}` : ''}`, { method: edit.id ? 'PUT' : 'POST', body }); setEdit(null); load(); toast(t('common.save')); }
    catch (e) { toast(errMsg(e), 'error'); }
  };
  const remove = async (id) => { if (window.confirm(`${t('common.delete')}?`)) { await api(`/admin/knowledge/${id}`, { method: 'DELETE' }); load(); } };
  const setD = (k) => (v) => setEdit((e) => ({ ...e, data: { ...e.data, [k]: v?.target ? v.target.value : v } }));
  if (!list) return <Spinner />;
  const shown = list.filter((a) => !filter || a.language === filter);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">{t('admin.knowledge')}</h2>
        <div className="flex gap-2">
          <select className="input w-auto py-2" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label={t('admin.language')}>
            <option value="">{t('common.all')}</option>{LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
          </select>
          <Button size="sm" onClick={() => setEdit({ data: blank })}><Plus className="h-4 w-4" aria-hidden />{t('admin.addArticle')}</Button>
        </div>
      </div>
      {shown.map((a) => (
        <Card key={a.id} className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">{a.title} <Badge>{a.topic}</Badge> <Badge tone="gray">{a.language}</Badge> {a.isVerified ? <Badge tone="green">{t('common.verified')}</Badge> : <Badge tone="amber">{t('common.pendingVerification')}</Badge>}</p>
            <div className="flex gap-1">
              <Button size="sm" variant="outline" onClick={() => setEdit({ id: a.id, data: { topic: a.topic, language: a.language, title: a.title, content: a.content, keywords: a.keywords.join(', '), isVerified: a.isVerified } })}>{t('admin.edit')}</Button>
              <Button size="sm" variant="ghost" onClick={() => remove(a.id)}>{t('common.delete')}</Button>
            </div>
          </div>
          <p className="mt-2 line-clamp-2 text-sm text-muted">{a.content}</p>
        </Card>
      ))}
      <Modal open={Boolean(edit)} onClose={() => setEdit(null)} title={t('admin.knowledge')} size="lg"
        footer={<><Button variant="ghost" onClick={() => setEdit(null)}>{t('common.cancel')}</Button><Button onClick={save}>{t('common.save')}</Button></>}>
        {edit && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('admin.topic')}>{(p) => <select {...p} className="input" value={edit.data.topic} onChange={setD('topic')}>{TOPICS.map((x) => <option key={x}>{x}</option>)}</select>}</Field>
            <Field label={t('admin.language')}>{(p) => <select {...p} className="input" value={edit.data.language} onChange={setD('language')}>{LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}</select>}</Field>
            <Field label={t('admin.name')} className="sm:col-span-2">{(p) => <input {...p} className="input" value={edit.data.title} onChange={setD('title')} />}</Field>
            <Field label={t('admin.content')} className="sm:col-span-2">{(p) => <textarea {...p} className="input min-h-48" value={edit.data.content} onChange={setD('content')} />}</Field>
            <Field label={t('admin.keywords')} className="sm:col-span-2">{(p) => <input {...p} className="input" value={edit.data.keywords} onChange={setD('keywords')} />}</Field>
            <Checkbox checked={edit.data.isVerified} onChange={setD('isVerified')} label={t('admin.isVerified')} />
          </div>
        )}
      </Modal>
    </div>
  );
}
