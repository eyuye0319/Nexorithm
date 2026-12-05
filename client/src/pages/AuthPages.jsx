import { useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { KeyRound, Mail } from 'lucide-react';
import { api, fieldErrors } from '../api/client.js';
import { useI18n, LANGUAGES } from '../i18n/I18nProvider.jsx';
import { useAuth, homePathFor } from '../context/AuthContext.jsx';
import { Alert, Button, Card, Checkbox, Field, useApiErrorMessage } from '../components/ui.jsx';
import { PasswordRules, isStrongPassword } from '../components/PasswordRules.jsx';

function AuthShell({ title, intro, children, icon: Icon = KeyRound }) {
  return (
    <div className="container-page flex max-w-md flex-col py-12">
      <Card className="space-y-5">
        <div>
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-lilac"><Icon className="h-6 w-6 text-brand" aria-hidden /></span>
          <h1 className="mt-4 text-2xl font-bold">{title}</h1>
          {intro && <p className="mt-1 text-sm text-muted">{intro}</p>}
        </div>
        {children}
      </Card>
    </div>
  );
}

export function LoginPage() {
  const { t } = useI18n();
  const errMsg = useApiErrorMessage();
  const { completeLogin } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [step, setStep] = useState('password');
  const [form, setForm] = useState({ email: '', password: '', code: '' });
  const [challenge, setChallenge] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(loc.state?.message || '');

  const submitPassword = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const d = await api('/auth/login', { method: 'POST', body: { email: form.email, password: form.password } });
      if (d.user) { completeLogin(d.user); nav(loc.state?.from || homePathFor(d.user), { replace: true }); return; }
      setChallenge(d); setStep('code'); setForm((f) => ({ ...f, password: '' }));
    } catch (er) { setError(errMsg(er)); } finally { setBusy(false); }
  };
  const submitCode = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const d = await api('/auth/verify', { method: 'POST', body: { challengeId: challenge.challengeId, code: form.code } });
      completeLogin(d.user);
      nav(loc.state?.from || homePathFor(d.user), { replace: true });
    } catch (er) {
      setError(errMsg(er));
      if (er.code === 'code_expired') { setStep('password'); setChallenge(null); }
    } finally { setBusy(false); }
  };

  if (step === 'code') {
    return (
      <AuthShell title={t('auth.codeTitle')} intro={t('auth.codeSent', { minutes: challenge.expiresInMinutes })} icon={Mail}>
        <form onSubmit={submitCode} className="space-y-4">
          <Field label={t('auth.code')}>
            {(p) => <input {...p} className="input text-center font-mono text-2xl tracking-[0.35em] uppercase" required minLength={8} maxLength={12} autoComplete="one-time-code" autoFocus value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))} />}
          </Field>
          {error && <Alert tone="error">{error}</Alert>}
          <Button type="submit" loading={busy} className="w-full">{t('auth.verify')}</Button>
          <button type="button" className="w-full text-sm font-semibold text-brand-dark hover:underline" onClick={() => { setStep('password'); setChallenge(null); setError(''); setForm((f) => ({ ...f, code: '' })); }}>{t('auth.startOver')}</button>
        </form>
      </AuthShell>
    );
  }
  return (
    <AuthShell title={t('auth.loginTitle')} intro={t('auth.loginIntro')}>
      <form onSubmit={submitPassword} className="space-y-4">
        <Field label={t('auth.email')}>{(p) => <input {...p} type="email" className="input" required autoComplete="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />}</Field>
        <Field label={t('auth.password')}>{(p) => <input {...p} type="password" className="input" required autoComplete="current-password" value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} />}</Field>
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" loading={busy} className="w-full">{t('auth.continue')}</Button>
      </form>
      <div className="flex flex-col gap-1 text-sm">
        <Link to="/forgot-password" className="font-semibold text-brand-dark hover:underline">{t('auth.forgot')}</Link>
        <p className="text-muted">{t('auth.noAccount')} <Link to="/register" className="font-semibold text-brand-dark hover:underline">{t('nav.register')}</Link></p>
      </div>
    </AuthShell>
  );
}

export function RegisterPage() {
  const { t, lang } = useI18n();
  const errMsg = useApiErrorMessage();
  const nav = useNavigate();
  const [form, setForm] = useState({ email: '', password: '', confirm: '', displayName: '', phone: '', preferredLanguage: lang, acceptPrivacy: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fields, setFields] = useState({});
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault(); setError(''); setFields({});
    if (!isStrongPassword(form.password)) { setFields({ password: t('auth.pwWeak') }); return; }
    if (form.password !== form.confirm) { setFields({ confirm: t('auth.passwordsDiffer') }); return; }
    setBusy(true);
    try {
      const { confirm, ...body } = form; // eslint-disable-line no-unused-vars
      await api('/auth/register', { method: 'POST', body });
      nav('/login', { state: { message: t('auth.registered') } });
    } catch (er) { setFields(fieldErrors(er)); setError(errMsg(er)); } finally { setBusy(false); }
  };
  return (
    <AuthShell title={t('auth.registerTitle')} intro={t('auth.registerIntro')}>
      <form onSubmit={submit} className="space-y-4">
        <Field label={t('auth.displayName')} optional>{(p) => <input {...p} className="input" maxLength={80} value={form.displayName} onChange={set('displayName')} autoComplete="nickname" />}</Field>
        <Field label={t('auth.email')} error={fields.email}>{(p) => <input {...p} type="email" className="input" required value={form.email} onChange={set('email')} autoComplete="email" />}</Field>
        <Field label={t('auth.phone')} optional>{(p) => <input {...p} type="tel" className="input" maxLength={30} value={form.phone} onChange={set('phone')} />}</Field>
        <Field label={t('auth.password')} error={fields.password}>{(p) => <input {...p} type="password" className="input" required minLength={12} maxLength={128} value={form.password} onChange={set('password')} autoComplete="new-password" />}</Field>
        <PasswordRules value={form.password} />
        <Field label={t('auth.confirmPassword')} error={fields.confirm}>{(p) => <input {...p} type="password" className="input" required value={form.confirm} onChange={set('confirm')} autoComplete="new-password" />}</Field>
        <Field label={t('auth.preferredLanguage')}>
          {(p) => <select {...p} className="input" value={form.preferredLanguage} onChange={set('preferredLanguage')}>{LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}</select>}
        </Field>
        <Checkbox checked={form.acceptPrivacy} onChange={(v) => setForm((f) => ({ ...f, acceptPrivacy: v }))} label={<>{t('auth.acceptPrivacy')} <Link to="/privacy" target="_blank" className="font-semibold text-brand-dark underline">{t('auth.privacyLink')}</Link></>} />
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" loading={busy} disabled={!form.acceptPrivacy} className="w-full">{t('auth.createAccount')}</Button>
      </form>
      <p className="text-sm text-muted">{t('auth.haveAccount')} <Link to="/login" className="font-semibold text-brand-dark hover:underline">{t('nav.login')}</Link></p>
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    try { await api('/auth/password/forgot', { method: 'POST', body: { email } }); } catch { /* same message either way */ }
    setSent(true); setBusy(false);
  };
  return (
    <AuthShell title={t('auth.forgotTitle')} intro={t('auth.forgotIntro')} icon={Mail}>
      {sent ? <Alert tone="success">{t('auth.resetSent')}</Alert> : (
        <form onSubmit={submit} className="space-y-4">
          <Field label={t('auth.email')}>{(p) => <input {...p} type="email" className="input" required value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
          <Button type="submit" loading={busy} className="w-full">{t('auth.sendReset')}</Button>
        </form>
      )}
      <Link to="/login" className="text-sm font-semibold text-brand-dark hover:underline">{t('nav.login')}</Link>
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const { t } = useI18n();
  const errMsg = useApiErrorMessage();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [pw, setPw] = useState({ password: '', confirm: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault(); setError('');
    if (!isStrongPassword(pw.password)) { setError(t('auth.pwWeak')); return; }
    if (pw.password !== pw.confirm) { setError(t('auth.passwordsDiffer')); return; }
    setBusy(true);
    try {
      await api('/auth/password/reset', { method: 'POST', body: { token: params.get('token') || '', password: pw.password } });
      nav('/login', { state: { message: t('auth.resetDone') } });
    } catch (er) { setError(errMsg(er)); } finally { setBusy(false); }
  };
  return (
    <AuthShell title={t('auth.resetTitle')}>
      <form onSubmit={submit} className="space-y-4">
        <Field label={t('auth.newPassword')}>{(p) => <input {...p} type="password" className="input" required minLength={12} maxLength={128} autoComplete="new-password" value={pw.password} onChange={(e) => setPw((x) => ({ ...x, password: e.target.value }))} />}</Field>
        <PasswordRules value={pw.password} />
        <Field label={t('auth.confirmPassword')}>{(p) => <input {...p} type="password" className="input" required autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw((x) => ({ ...x, confirm: e.target.value }))} />}</Field>
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" loading={busy} className="w-full">{t('common.save')}</Button>
      </form>
    </AuthShell>
  );
}
