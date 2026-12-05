import { useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { Send, MessageCircleHeart, FileText, Siren, ArrowRight, Lock, CheckCircle2 } from 'lucide-react';
import { api, fieldErrors } from '../api/client.js';
import { useI18n } from '../i18n/I18nProvider.jsx';
import { Alert, Button, Field, useApiErrorMessage } from '../components/ui.jsx';

export default function ContactPage() {
  const { t } = useI18n();
  const errMsg = useApiErrorMessage();
  const outlet = useOutletContext();
  const [form, setForm] = useState({ name: '', email: '', subject: '', body: '' });
  const [state, setState] = useState({ busy: false, sent: false, error: '', fields: {} });
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    setState({ busy: true, sent: false, error: '', fields: {} });
    try { await api('/support/contact', { method: 'POST', body: form }); setForm({ name: '', email: '', subject: '', body: '' }); setState({ busy: false, sent: true, error: '', fields: {} }); }
    catch (er) { setState({ busy: false, sent: false, error: errMsg(er), fields: fieldErrors(er) }); }
  };

  const tile = 'group flex items-start gap-4 rounded-3xl bg-white p-5 text-left ring-1 ring-lilac/80 shadow-[0_16px_40px_-28px_rgba(78,47,134,0.35)] transition hover:-translate-y-0.5 hover:ring-lavender';

  return (
    <div className="relative">
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[30rem] bg-[radial-gradient(50rem_22rem_at_85%_-10%,#E8D9FD_0%,transparent_65%)]" aria-hidden />
      <div className="container-page max-w-6xl py-10 sm:py-14">
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{t('contact.title')}</h1>

        {/* Ways to get help */}
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          <Link to="/chat" className={tile}>
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-lilac/70"><MessageCircleHeart className="h-6 w-6 text-brand" aria-hidden /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold">{t('contact.chatTitle')}</span>
              <span className="mt-0.5 block text-sm text-muted">{t('contact.chatText')}</span>
            </span>
            <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-brand transition group-hover:translate-x-1" aria-hidden />
          </Link>
          <Link to="/report" className={tile}>
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-lilac/70"><FileText className="h-6 w-6 text-brand" aria-hidden /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold">{t('contact.reportTitle')}</span>
              <span className="mt-0.5 block text-sm text-muted">{t('contact.reportText')}</span>
            </span>
            <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-brand transition group-hover:translate-x-1" aria-hidden />
          </Link>
          <button type="button" onClick={() => outlet?.openEmergency?.()} className={tile}>
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-red-50"><Siren className="h-6 w-6 text-danger" aria-hidden /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold">{t('contact.dangerTitle')}</span>
              <span className="mt-0.5 block text-sm text-muted">{t('contact.dangerText')}</span>
            </span>
            <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-danger transition group-hover:translate-x-1" aria-hidden />
          </button>
        </div>

        {/* Message form + details */}
        <div className="mt-10">
          <section className="rounded-[1.75rem] bg-white p-6 shadow-[0_20px_60px_-25px_rgba(78,47,134,0.25)] ring-1 ring-lilac/80 sm:p-8">
            <h2 className="text-xl font-bold">{t('contact.formTitle')}</h2>
            <p className="mt-1 text-sm text-muted">{t('contact.formIntro')}</p>
            {state.sent ? (
              <div className="mt-6 flex flex-col items-center rounded-2xl bg-emerald-50/70 p-8 text-center ring-1 ring-emerald-100">
                <CheckCircle2 className="h-10 w-10 text-success" aria-hidden />
                <p className="mt-3 font-semibold text-success-dark">{t('contact.sent')}</p>
                <button type="button" onClick={() => setState((s) => ({ ...s, sent: false }))} className="mt-4 text-sm font-semibold text-brand-dark hover:underline">{t('contact.another')}</button>
              </div>
            ) : (
              <form onSubmit={submit} className="soft-form mt-6 space-y-5">
                <div className="grid gap-5 sm:grid-cols-2">
                  <Field label={t('contact.name')} error={state.fields.name}>{(p) => <input {...p} className="input" maxLength={100} value={form.name} onChange={set('name')} autoComplete="off" />}</Field>
                  <Field label={t('contact.email')} error={state.fields.email}>{(p) => <input {...p} type="email" className="input" maxLength={254} value={form.email} onChange={set('email')} />}</Field>
                </div>
                <Field label={t('contact.subject')} error={state.fields.subject}>{(p) => <input {...p} className="input" required minLength={2} maxLength={200} value={form.subject} onChange={set('subject')} />}</Field>
                <Field label={t('contact.message')} error={state.fields.body}>{(p) => <textarea {...p} className="input min-h-36 resize-y py-3 leading-relaxed" required minLength={5} maxLength={4000} value={form.body} onChange={set('body')} />}</Field>
                {state.error && <Alert tone="error">{state.error}</Alert>}
                <div className="flex flex-col-reverse items-stretch justify-between gap-3 sm:flex-row sm:items-center">
                  <p className="inline-flex items-center gap-1.5 text-xs text-muted"><Lock className="h-3.5 w-3.5" aria-hidden />{t('contact.readBy')}</p>
                  <Button type="submit" loading={state.busy} className="h-12 rounded-full bg-gradient-to-r from-brand to-brand-darker px-7 shadow-lg shadow-brand/25">
                    <Send className="h-4 w-4" aria-hidden />{t('contact.send')}
                  </Button>
                </div>
              </form>
            )}
          </section>

        </div>
      </div>
    </div>
  );
}
