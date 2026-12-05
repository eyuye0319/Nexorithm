// Review of Kelela's official knowledge. What each role sees (enforced by the API, mirrored here):
//   Legal admin         → legal documents & articles + legal knowledge articles
//   Psychological admin → psychological resources (books/guides) + psychological knowledge articles
//   Healthcare admin    → health knowledge articles
//   Super Admin         → everything, read-only
import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, ExternalLink, Plus, Check, X, Pencil, AlertTriangle } from 'lucide-react';
import { api } from '../../api/client.js';
import { useI18n } from '../../i18n/I18nProvider.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { Alert, Badge, Button, Card, Field, Modal, PageHeader, Spinner, EmptyState, useToast, useApiErrorMessage } from '../../components/ui.jsx';

const STATUS_TONE = { APPROVED: 'green', PENDING_REVIEW: 'amber', REJECTED: 'red', ARCHIVED: 'gray' };

function ReviewBadge({ status }) {
  const { t } = useI18n();
  return <Badge tone={STATUS_TONE[status] ?? 'gray'}>{t(`review.status.${status}`)}</Badge>;
}

function ReviewButtons({ onReview, current }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap gap-1.5">
      {current !== 'APPROVED' && <Button size="sm" onClick={() => onReview('APPROVED')}><Check className="h-3.5 w-3.5" aria-hidden />{t('review.approve')}</Button>}
      {current !== 'REJECTED' && <Button size="sm" variant="outline" onClick={() => onReview('REJECTED')}><X className="h-3.5 w-3.5" aria-hidden />{t('review.reject')}</Button>}
      {current === 'APPROVED' && <Button size="sm" variant="ghost" onClick={() => onReview('ARCHIVED')}>{t('review.archive')}</Button>}
    </div>
  );
}

function useReview() {
  const { t } = useI18n();
  const toast = useToast();
  const errMsg = useApiErrorMessage();
  return async (url, status, after) => {
    const note = status === 'APPROVED' ? '' : window.prompt(t('review.notePrompt'));
    if (note === null) return;
    try { await api(url, { method: 'PATCH', body: { status, note: note || null } }); toast(t(`review.status.${status}`)); after(); }
    catch (e) { toast(errMsg(e), 'error'); }
  };
}

// ───────────────────────────── Legal ─────────────────────────────

function LegalReview({ readOnly }) {
  const { t } = useI18n();
  const toast = useToast();
  const errMsg = useApiErrorMessage();
  const review = useReview();
  const [docs, setDocs] = useState(null);
  const [open, setOpen] = useState(null); // document with articles
  const [edit, setEdit] = useState(null);

  const load = useCallback(() => api('/content/legal/documents').then((d) => setDocs(d.documents)), []);
  const openDoc = useCallback((id) => api(`/content/legal/documents/${id}`).then((d) => setOpen(d.document)), []);
  useEffect(() => { load(); }, [load]);
  const refresh = () => { load(); if (open) openDoc(open.id); };

  const saveEdit = async () => {
    try {
      await api(`/content/legal/articles/${edit.id}`, { method: 'PUT', body: {
        articleTitle: edit.articleTitle || null, originalText: edit.originalText,
        simplifiedExplanation: edit.simplifiedExplanation || null, topics: edit.topics,
      } });
      setEdit(null); refresh(); toast(t('review.savedPending'));
    } catch (e) { toast(errMsg(e), 'error'); }
  };

  if (!docs) return <Spinner />;
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-bold">{t('review.legalTitle')}</h2>
      <Alert tone="info">{t('review.legalIntro')}</Alert>
      {docs.length === 0 && <EmptyState>{t('review.empty')}</EmptyState>}
      {docs.map((d) => {
        const isOpen = open?.id === d.id;
        return (
          <Card key={d.id} className="p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <button className="flex min-w-0 flex-1 items-start gap-2 text-left" onClick={() => (isOpen ? setOpen(null) : openDoc(d.id))} aria-expanded={isOpen}>
                {isOpen ? <ChevronDown className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> : <ChevronRight className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}
                <span className="min-w-0">
                  <span className="block font-semibold">{d.title}</span>
                  <span className="block text-xs text-muted">
                    {t(`review.docType.${d.documentType}`)}{d.proclamationNumber ? ` · ${t('review.proclamation', { n: d.proclamationNumber })}` : ''}
                    {d.publicationDate ? ` · ${new Date(d.publicationDate).toLocaleDateString()}` : ''}
                  </span>
                  <span className="mt-1 flex flex-wrap gap-1.5">
                    {Object.entries(d.articleCounts).map(([s, n]) => <Badge key={s} tone={STATUS_TONE[s]}>{n} · {t(`review.status.${s}`)}</Badge>)}
                  </span>
                </span>
              </button>
              <div className="flex flex-col items-end gap-2">
                <ReviewBadge status={d.reviewStatus} />
                {!readOnly && <ReviewButtons current={d.reviewStatus} onReview={(s) => review(`/content/legal/documents/${d.id}/review`, s, refresh)} />}
              </div>
            </div>
            {isOpen && (
              <div className="mt-4 space-y-3 border-t border-lilac pt-3">
                {open.sourceUrl && <a href={open.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-dark underline">{t('review.openSource')}<ExternalLink className="h-3.5 w-3.5" aria-hidden /></a>}
                {open.sourceNote && <p className="whitespace-pre-line rounded-xl bg-pale p-3 text-xs text-muted"><strong>{t('review.sourceNote')}:</strong> {open.sourceNote}</p>}
                {open.articles.map((a) => (
                  <div key={a.id} className="rounded-xl border border-lilac p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold">{/^\d/.test(a.articleNumber) ? t('review.article', { n: a.articleNumber }) : a.articleNumber}{a.articleTitle ? ` — ${a.articleTitle}` : ''}</p>
                      <ReviewBadge status={a.reviewStatus} />
                    </div>
                    <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-muted">{t('review.originalText')}</p>
                    <p className="whitespace-pre-line text-sm">{a.originalText}</p>
                    {a.simplifiedExplanation && (<>
                      <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-muted">{t('review.simplified')}</p>
                      <p className="text-sm">{a.simplifiedExplanation}</p>
                    </>)}
                    <p className="mt-2 flex flex-wrap gap-1">{a.topics.map((x) => <Badge key={x} tone="violet">{x}</Badge>)}</p>
                    {a.reviewNote && <p className="mt-1 text-xs text-muted">{t('review.note')}: {a.reviewNote}</p>}
                    {!readOnly && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <ReviewButtons current={a.reviewStatus} onReview={(s) => review(`/content/legal/articles/${a.id}/review`, s, refresh)} />
                        <Button size="sm" variant="ghost" onClick={() => setEdit({ ...a })}><Pencil className="h-3.5 w-3.5" aria-hidden />{t('review.edit')}</Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        );
      })}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={t('review.editArticle')} size="lg"
        footer={<><Button variant="ghost" onClick={() => setEdit(null)}>{t('common.cancel')}</Button><Button onClick={saveEdit}>{t('common.save')}</Button></>}>
        {edit && (
          <div className="space-y-3">
            <Alert tone="warning">{t('review.editWarning')}</Alert>
            <Field label={t('review.articleTitle')}>{(p) => <input {...p} className="input" value={edit.articleTitle ?? ''} onChange={(e) => setEdit({ ...edit, articleTitle: e.target.value })} />}</Field>
            <Field label={t('review.originalText')}>{(p) => <textarea {...p} rows={8} className="input" value={edit.originalText} onChange={(e) => setEdit({ ...edit, originalText: e.target.value })} />}</Field>
            <Field label={t('review.simplified')}>{(p) => <textarea {...p} rows={4} className="input" value={edit.simplifiedExplanation ?? ''} onChange={(e) => setEdit({ ...edit, simplifiedExplanation: e.target.value })} />}</Field>
            <Field label={t('review.topics')} hint={t('review.topicsHint')}>{(p) => <input {...p} className="input" value={edit.topics.join(', ')} onChange={(e) => setEdit({ ...edit, topics: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} />}</Field>
          </div>
        )}
      </Modal>
    </section>
  );
}

// ───────────────────────────── Psychological resources ─────────────────────────────

const EMPTY_RESOURCE = { title: '', author: '', description: '', resourceType: 'BOOK', topic: 'trauma_understanding', suitableAudience: 'survivors', language: 'en', publisher: '', publicationYear: '', sourceUrl: '', accessUrl: '', contentWarning: '', officialTranslations: [] };

function ResourceReview({ readOnly }) {
  const { t } = useI18n();
  const toast = useToast();
  const errMsg = useApiErrorMessage();
  const review = useReview();
  const [items, setItems] = useState(null);
  const [edit, setEdit] = useState(null);
  const load = useCallback(() => api('/content/resources').then((d) => setItems(d.resources)), []);
  useEffect(() => { load(); }, [load]);

  const save = async () => {
    const { id, ...data } = edit;
    const body = {
      ...Object.fromEntries(Object.keys(EMPTY_RESOURCE).map((k) => [k, data[k]])),
      publicationYear: data.publicationYear ? Number(data.publicationYear) : null,
      publisher: data.publisher || null, contentWarning: data.contentWarning || null,
    };
    try {
      await api(`/content/resources${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', body });
      setEdit(null); load(); toast(t('review.savedPending'));
    } catch (e) { toast(e.details?.map((d) => `${d.path}: ${d.message}`).join(' · ') || errMsg(e), 'error'); }
  };
  const set = (k) => (e) => setEdit({ ...edit, [k]: e.target.value });

  if (!items) return <Spinner />;
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">{t('review.resourcesTitle')}</h2>
        {!readOnly && <Button size="sm" onClick={() => setEdit({ ...EMPTY_RESOURCE })}><Plus className="h-4 w-4" aria-hidden />{t('review.addResource')}</Button>}
      </div>
      <Alert tone="info">{t('review.resourcesIntro')}</Alert>
      {items.length === 0 && <EmptyState>{t('review.empty')}</EmptyState>}
      {items.map((r) => (
        <Card key={r.id} className="p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{r.title}</p>
              <p className="text-xs text-muted">{r.author}{r.publisher ? ` · ${r.publisher}` : ''}{r.publicationYear ? ` · ${r.publicationYear}` : ''} · {r.resourceType} · {r.suitableAudience}</p>
              <p className="mt-1 text-sm">{r.description}</p>
              {r.contentWarning && <p className="mt-1 flex gap-1 text-xs text-warning"><AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />{r.contentWarning}</p>}
              <p className="mt-1 text-xs text-muted">{t('review.languages')}: {[r.language, ...r.officialTranslations].join(', ')}</p>
              <div className="mt-1 flex flex-wrap gap-3 text-xs">
                {r.sourceUrl && <a className="text-brand-dark underline" href={r.sourceUrl} target="_blank" rel="noopener noreferrer">{t('review.openSource')}</a>}
                {r.accessUrl && <a className="text-brand-dark underline" href={r.accessUrl} target="_blank" rel="noopener noreferrer">{t('review.accessLink')}</a>}
              </div>
            </div>
            <div className="flex flex-col items-end gap-2">
              <ReviewBadge status={r.reviewStatus} />
              {!readOnly && <ReviewButtons current={r.reviewStatus} onReview={(s) => review(`/content/resources/${r.id}/review`, s, load)} />}
              {!readOnly && <Button size="sm" variant="ghost" onClick={() => setEdit({ ...EMPTY_RESOURCE, ...r, publisher: r.publisher ?? '', publicationYear: r.publicationYear ?? '', sourceUrl: r.sourceUrl ?? '', accessUrl: r.accessUrl ?? '', contentWarning: r.contentWarning ?? '' })}><Pencil className="h-3.5 w-3.5" aria-hidden />{t('review.edit')}</Button>}
            </div>
          </div>
        </Card>
      ))}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? t('review.edit') : t('review.addResource')} size="lg"
        footer={<><Button variant="ghost" onClick={() => setEdit(null)}>{t('common.cancel')}</Button><Button onClick={save}>{t('common.save')}</Button></>}>
        {edit && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Alert tone="warning" className="sm:col-span-2">{t('review.noInventing')}</Alert>
            {[['title', true], ['author', true], ['publisher'], ['publicationYear'], ['sourceUrl', true], ['accessUrl', true]].map(([k, wide]) => (
              <Field key={k} label={t(`review.fields.${k}`)} className={wide ? 'sm:col-span-2' : ''}>{(p) => <input {...p} className="input" value={edit[k] ?? ''} onChange={set(k)} />}</Field>
            ))}
            <Field label={t('review.fields.description')} className="sm:col-span-2">{(p) => <textarea {...p} rows={3} className="input" value={edit.description} onChange={set('description')} />}</Field>
            <Field label={t('review.fields.contentWarning')} className="sm:col-span-2">{(p) => <input {...p} className="input" value={edit.contentWarning ?? ''} onChange={set('contentWarning')} />}</Field>
            {[['resourceType', ['BOOK', 'WORKBOOK', 'GUIDE', 'HANDBOOK', 'ARTICLE', 'VIDEO']], ['topic', ['trauma_understanding', 'self_help', 'stress_management', 'clinical_care', 'recovery', 'wellbeing']], ['suitableAudience', ['survivors', 'general', 'health_workers']], ['language', ['en', 'am', 'om', 'ti']]].map(([k, opts]) => (
              <Field key={k} label={t(`review.fields.${k}`)}>{(p) => <select {...p} className="input" value={edit[k]} onChange={set(k)}>{opts.map((o) => <option key={o} value={o}>{o}</option>)}</select>}</Field>
            ))}
          </div>
        )}
      </Modal>
    </section>
  );
}

// ───────────────────────────── Department knowledge (health / psychological / legal) ─────────────────────────────

function KnowledgeReview({ readOnly }) {
  const { t } = useI18n();
  const toast = useToast();
  const errMsg = useApiErrorMessage();
  const review = useReview();
  const [data, setData] = useState(null);
  const [edit, setEdit] = useState(null);
  const load = useCallback(() => api('/content/knowledge').then(setData), []);
  useEffect(() => { load(); }, [load]);

  const save = async () => {
    const { id, language, title, content, keywords, source } = edit;
    try {
      await api(`/content/knowledge${id ? `/${id}` : ''}`, { method: id ? 'PUT' : 'POST', body: {
        language, title, content, source: source || null,
        keywords: (Array.isArray(keywords) ? keywords : keywords.split(',')).map((x) => x.trim()).filter(Boolean),
      } });
      setEdit(null); load(); toast(t('review.savedPending'));
    } catch (e) { toast(e.details?.map((d) => `${d.path}: ${d.message}`).join(' · ') || errMsg(e), 'error'); }
  };

  if (!data) return <Spinner />;
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">{data.topic ? t(`review.knowledgeTitle.${data.topic}`) : t('review.knowledgeAll')}</h2>
        {!readOnly && <Button size="sm" onClick={() => setEdit({ language: 'en', title: '', content: '', keywords: '', source: '' })}><Plus className="h-4 w-4" aria-hidden />{t('review.addKnowledge')}</Button>}
      </div>
      <Alert tone="info">{t('review.knowledgeIntro')}</Alert>
      {data.articles.length === 0 && <EmptyState>{t('review.empty')}</EmptyState>}
      {data.articles.map((a) => (
        <Card key={a.id} className="p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{a.title} <span className="text-xs font-normal text-muted">· {a.language.toUpperCase()} · {a.topic}</span></p>
              <p className="mt-1 whitespace-pre-line text-sm">{a.content}</p>
              {a.source && <p className="mt-1 text-xs text-muted">{t('review.source')}: {a.source}</p>}
            </div>
            <div className="flex flex-col items-end gap-2">
              <ReviewBadge status={a.reviewStatus} />
              {!readOnly && <ReviewButtons current={a.reviewStatus} onReview={(s) => review(`/content/knowledge/${a.id}/review`, s, load)} />}
              {!readOnly && <Button size="sm" variant="ghost" onClick={() => setEdit({ ...a, keywords: a.keywords.join(', '), source: a.source ?? '' })}><Pencil className="h-3.5 w-3.5" aria-hidden />{t('review.edit')}</Button>}
            </div>
          </div>
        </Card>
      ))}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? t('review.edit') : t('review.addKnowledge')} size="lg"
        footer={<><Button variant="ghost" onClick={() => setEdit(null)}>{t('common.cancel')}</Button><Button onClick={save}>{t('common.save')}</Button></>}>
        {edit && (
          <div className="space-y-3">
            {data.topic === 'healthcare' && <Alert tone="warning">{t('review.healthRules')}</Alert>}
            <Field label={t('review.fields.language')}>{(p) => <select {...p} className="input" value={edit.language} onChange={(e) => setEdit({ ...edit, language: e.target.value })}>{['en', 'am', 'om', 'ti'].map((l) => <option key={l}>{l}</option>)}</select>}</Field>
            <Field label={t('review.fields.title')}>{(p) => <input {...p} className="input" value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />}</Field>
            <Field label={t('review.fields.content')}>{(p) => <textarea {...p} rows={8} className="input" value={edit.content} onChange={(e) => setEdit({ ...edit, content: e.target.value })} />}</Field>
            <Field label={t('review.fields.keywords')} hint={t('review.topicsHint')}>{(p) => <input {...p} className="input" value={edit.keywords} onChange={(e) => setEdit({ ...edit, keywords: e.target.value })} />}</Field>
            <Field label={t('review.source')}>{(p) => <input {...p} className="input" value={edit.source} onChange={(e) => setEdit({ ...edit, source: e.target.value })} />}</Field>
          </div>
        )}
      </Modal>
    </section>
  );
}

export default function ContentReview() {
  const { t } = useI18n();
  const { user } = useAuth();
  const role = user?.role;
  const readOnly = role === 'SUPER_ADMIN';
  return (
    <div className="space-y-8">
      <PageHeader title={t('review.title')} intro={readOnly ? t('review.introSuper') : t('review.intro')} />
      {(role === 'LEGAL_ADMIN' || readOnly) && <LegalReview readOnly={readOnly} />}
      {(role === 'PSYCH_ADMIN' || readOnly) && <ResourceReview readOnly={readOnly} />}
      <KnowledgeReview readOnly={readOnly} />
    </div>
  );
}
