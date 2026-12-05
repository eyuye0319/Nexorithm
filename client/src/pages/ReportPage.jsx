import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Globe2, Footprints, ArrowRight, Lock, Mic, Square, Paperclip, MapPin, Loader2, X, Scale, Stethoscope, Brain, ShieldCheck,
  ChevronDown, Check,
} from 'lucide-react';
import { api, fieldErrors } from '../api/client.js';
import { useI18n } from '../i18n/I18nProvider.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useGeolocation } from '../hooks/useGeolocation.js';
import { Alert, Button, Checkbox, Field, cx, useApiErrorMessage } from '../components/ui.jsx';
import { useEvidence, EvidenceList, MAX_FILES, MAX_MB } from '../components/EvidencePicker.jsx';
import { CopyValue } from '../components/CopyValue.jsx';

const ONLINE = ['cyberbullying', 'online_sexual_harassment', 'threats', 'blackmail', 'image_abuse', 'stalking', 'impersonation', 'digital_intimidation', 'other'];
const PHYSICAL = ['sexual_harassment', 'sexual_assault', 'physical_assault', 'domestic_violence', 'stalking', 'threats', 'forced_marriage', 'fgm', 'other'];
const isoDay = (offset = 0) => { const d = new Date(); d.setDate(d.getDate() - offset); return d.toISOString().slice(0, 10); };
const NEEDS = [['legal', Scale, 'needLegal'], ['healthcare', Stethoscope, 'needHealthcare'], ['psychological', Brain, 'needPsychological'], ['protection', ShieldCheck, 'needProtection']];

const initial = (user) => ({
  category: '', platform: '', when: 'today', incidentDate: isoDay(), incidentTime: '', locationText: '', description: '',
  preferredCenterId: '', anonymous: !user, linkToAccount: Boolean(user && user.role === 'SURVIVOR'), name: '',
  contactMethod: 'none', contactValue: '', safeToContact: true,
  needs: { legal: false, healthcare: false, psychological: false, protection: false },
  shareFull: false, consentProcess: false,
});

/**
 * One-page report: everything on a single, calm screen. Same API payload and the same choices as before
 * (anonymity, per-team sharing, contact, consent-gated location, encrypted evidence); optional details are folded away.
 */
export default function ReportPage() {
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const errMsg = useApiErrorMessage();
  const geo = useGeolocation();
  const [type, setType] = useState('PHYSICAL');
  const [form, setForm] = useState(() => initial(user));
  const [files, setFiles] = useState([]);
  const ev = useEvidence(files, setFiles);
  const [centers, setCenters] = useState([]);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [more, setMore] = useState(false);

  useEffect(() => { api('/support/centers').then((d) => setCenters(d.centers)).catch(() => {}); }, []);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const setNeed = (k) => setForm((f) => ({ ...f, needs: { ...f.needs, [k]: !f.needs[k] } }));
  const catGroup = type === 'ONLINE' ? 'online' : 'physical';
  const categories = type === 'ONLINE' ? ONLINE : PHYSICAL;
  const anyNeed = Object.values(form.needs).some(Boolean);
  const locationShared = geo.status === 'granted';

  const setWhen = (when) => setForm((f) => ({ ...f, when, incidentDate: when === 'today' ? isoDay() : when === 'yesterday' ? isoDay(1) : f.incidentDate }));

  const validate = () => {
    const e = {};
    if (form.description.trim().length < 10) e.description = t('report.descriptionHint');
    if (!form.category) e.category = t('report.chooseCategory');
    if (type === 'ONLINE' && !form.platform.trim()) e.platform = t('common.required');
    if (!form.incidentDate || form.incidentDate > isoDay()) e.incidentDate = t('common.required');
    if (['phone', 'email'].includes(form.contactMethod) && !form.contactValue.trim()) { e['contact.value'] = t('common.required'); setMore(true); }
    if (!form.consentProcess) e['consent.process'] = t('common.required');
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const payload = useMemo(() => {
    const share = anyNeed && form.shareFull;
    const contactChosen = form.contactMethod !== 'none';
    return {
      type, category: form.category,
      ...(type === 'ONLINE' ? { platform: form.platform } : { incidentTime: form.incidentTime, locationText: form.locationText }),
      incidentDate: form.incidentDate, description: form.description,
      preferredCenterId: form.preferredCenterId || null,
      anonymous: form.anonymous, linkToAccount: Boolean(user && form.linkToAccount),
      contact: { name: form.anonymous ? '' : form.name, method: form.contactMethod, value: form.contactValue, safeToContact: form.safeToContact },
      needs: form.needs,
      // Location is only ever sent after the survivor pressed "Share my location" and the browser granted it.
      location: locationShared ? geo.coords : null,
      consent: {
        process: form.consentProcess,
        shareLegal: share && form.needs.legal, shareHealthcare: share && form.needs.healthcare, sharePsych: share && form.needs.psychological,
        contact: contactChosen, location: locationShared,
      },
      language: lang,
    };
  }, [type, form, geo, user, lang, anyNeed, locationShared]);

  const submit = async (e) => {
    e?.preventDefault();
    if (!validate()) { setSubmitError(t('report.fixErrors')); return; }
    setBusy(true); setSubmitError('');
    try {
      const fd = new FormData();
      fd.append('data', JSON.stringify(payload));
      files.forEach((f) => fd.append('evidence', f, f.name));
      setResult(await api('/reports', { method: 'POST', form: fd }));
      setTimeout(() => document.getElementById('case-code')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
    } catch (err) {
      const fe = fieldErrors(err);
      setErrors(fe);
      setSubmitError(Object.keys(fe).length ? `${t('report.fixErrors')} ${Object.values(fe).join(' · ')}` : errMsg(err));
    } finally { setBusy(false); }
  };

  const reset = () => { setResult(null); setForm(initial(user)); setFiles([]); geo.clear(); setErrors({}); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  return (
    <div className="relative">
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[32rem] bg-[radial-gradient(50rem_24rem_at_80%_-10%,#E8D9FD_0%,transparent_65%)]" aria-hidden />
      <div className="container-page max-w-4xl py-10 sm:py-14">
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{t('report.oneTitle')}</h1>

        {result ? (
          <CaseCode result={result} user={user} onNew={reset} />
        ) : (
          <form onSubmit={submit} noValidate className="soft-form mt-8 space-y-5">
            {/* Kind of harassment */}
            <div className="grid gap-4 sm:grid-cols-2" role="radiogroup" aria-label={t('report.chooseType')}>
              {[['PHYSICAL', Footprints, 'physical', 'bg-lilac text-brand'], ['ONLINE', Globe2, 'online', 'bg-sky-50 text-sky-700']].map(([k, Icon, p, tone]) => (
                <button key={k} type="button" role="radio" aria-checked={type === k}
                  onClick={() => { setType(k); set('category', ''); }}
                  className={cx('flex min-w-0 items-center gap-4 rounded-2xl border-2 bg-white p-4 text-left transition', type === k ? 'border-brand shadow-md shadow-brand/10' : 'border-transparent shadow-sm ring-1 ring-lilac hover:ring-lavender')}>
                  <span className={cx('grid h-12 w-12 shrink-0 place-items-center rounded-xl', tone)}><Icon className="h-6 w-6" aria-hidden /></span>
                  <span className="min-w-0">
                    <span className="block font-bold">{t(`report.${p}Title`)}</span>
                    <span className="block truncate text-sm text-muted">{t(`report.${p}Short`)}</span>
                  </span>
                  {type === k && <Check className="ml-auto h-5 w-5 shrink-0 text-brand" aria-hidden />}
                </button>
              ))}
            </div>

            {/* Main card */}
            <div className="rounded-[1.75rem] bg-white p-5 shadow-[0_20px_60px_-25px_rgba(78,47,134,0.25)] ring-1 ring-lilac/80 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label htmlFor="story" className="text-lg font-bold">{t('report.whatHappened')}</label>
                <div className="flex gap-2">
                  {!ev.recording ? (
                    <button type="button" onClick={ev.startRecording} disabled={ev.full} className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-3.5 py-1.5 text-sm font-semibold text-danger hover:bg-red-100 disabled:opacity-50">
                      <Mic className="h-4 w-4" aria-hidden />{t('report.record')}
                    </button>
                  ) : (
                    <button type="button" onClick={ev.stopRecording} className="inline-flex items-center gap-1.5 rounded-full bg-danger px-3.5 py-1.5 text-sm font-semibold text-white">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-white" /><Square className="h-3.5 w-3.5" aria-hidden />{t('report.stopRecording')}
                    </button>
                  )}
                  <button type="button" onClick={ev.openPicker} disabled={ev.full} title={t('report.allowedShort', { mb: MAX_MB, count: MAX_FILES })} className="inline-flex items-center gap-1.5 rounded-full border border-lavender bg-pale px-3.5 py-1.5 text-sm font-semibold text-brand-darker hover:border-brand/50 disabled:opacity-50">
                    <Paperclip className="h-4 w-4" aria-hidden />{t('report.addProof', { count: files.length })}
                  </button>
                  {ev.fileInput}
                </div>
              </div>

              <textarea id="story" value={form.description} maxLength={8000} onChange={(e) => set('description', e.target.value)}
                aria-invalid={Boolean(errors.description)} aria-describedby="story-hint"
                placeholder={t('report.storyPlaceholder')}
                className={cx('input mt-4 min-h-40 resize-y rounded-2xl px-4 py-3.5 leading-relaxed', errors.description && 'border-danger')} />
              {errors.description && <p id="story-hint" className="mt-1.5 text-xs font-medium text-danger">{t('report.descriptionHint')}</p>}

              {ev.recording && <p className="mt-2 text-sm font-medium text-danger" role="status">{t('report.recording')}</p>}
              {ev.error && <Alert tone="warning" className="mt-3">{ev.error}</Alert>}
              {files.length > 0 && <div className="mt-3"><EvidenceList files={files} setFiles={setFiles} /></div>}

              {/* Details row */}
              <div className="mt-7 grid gap-x-5 gap-y-5 sm:grid-cols-2">
                <Field label={t('report.category')} error={errors.category}>
                  {(p) => (
                    <select {...p} className="input" value={form.category} onChange={(e) => set('category', e.target.value)}>
                      <option value="">{t('report.chooseCategory')}</option>
                      {categories.map((c) => <option key={c} value={c}>{t(`categories.${catGroup}.${c}`)}</option>)}
                    </select>
                  )}
                </Field>
                <Field label={t('report.when')} error={errors.incidentDate}>
                  {(p) => (
                    <div className="flex gap-2">
                      <select {...p} className="input" value={form.when} onChange={(e) => setWhen(e.target.value)}>
                        <option value="today">{t('report.today')}</option>
                        <option value="yesterday">{t('report.yesterday')}</option>
                        <option value="earlier">{t('report.earlier')}</option>
                      </select>
                      {form.when === 'earlier' && (
                        <input type="date" className="input" max={isoDay()} min="1990-01-01" value={form.incidentDate} aria-label={t('report.incidentDate')} onChange={(e) => set('incidentDate', e.target.value)} />
                      )}
                    </div>
                  )}
                </Field>
                {type === 'ONLINE' ? (
                  <Field label={t('report.platform')} error={errors.platform} className="sm:col-span-2">
                    {(p) => <input {...p} className="input" maxLength={80} value={form.platform} placeholder={t('report.platformPlaceholder')} onChange={(e) => set('platform', e.target.value)} />}
                  </Field>
                ) : (
                  <>
                    <Field label={t('report.locationText')} optional>
                      {(p) => <input {...p} className="input" maxLength={300} value={form.locationText} placeholder={t('report.areaPlaceholder')} onChange={(e) => set('locationText', e.target.value)} />}
                    </Field>
                    <Field label={t('report.incidentTime')} optional>
                      {(p) => <input {...p} className="input" maxLength={40} value={form.incidentTime} placeholder={t('report.incidentTimePlaceholder')} onChange={(e) => set('incidentTime', e.target.value)} />}
                    </Field>
                  </>
                )}
              </div>

              {/* Optional live location — only on request, never automatic */}
              <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                {locationShared ? (
                  <span className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3.5 py-1.5 text-sm font-medium text-success-dark">
                    <MapPin className="h-4 w-4" aria-hidden />{t('location.shared', { m: geo.coords.accuracy })}
                    <button type="button" onClick={geo.clear} className="rounded-full p-0.5 hover:bg-emerald-100" aria-label={t('location.remove')}><X className="h-3.5 w-3.5" /></button>
                  </span>
                ) : (
                  <button type="button" onClick={geo.request} disabled={geo.status === 'pending'} className="inline-flex items-center gap-1.5 rounded-full border border-lavender px-3.5 py-1.5 text-sm font-semibold text-brand-dark hover:bg-pale">
                    {geo.status === 'pending' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <MapPin className="h-4 w-4" aria-hidden />}
                    {t('report.shareLocation')}
                  </button>
                )}
                <span className="text-xs text-muted">{t('report.shareLocationHint')}</span>
                {['denied', 'unavailable', 'unsupported'].includes(geo.status) && (
                  <p className="w-full text-xs text-warning">{t(geo.status === 'denied' ? 'location.denied' : geo.status === 'unsupported' ? 'location.notSupported' : 'location.unavailable')}</p>
                )}
              </div>

              {/* Support */}
              <fieldset className="mt-7 border-t border-lilac/70 pt-6">
                <legend className="sr-only">{t('report.supportQuestion')}</legend>
                <p className="mb-2 text-[13px] font-semibold tracking-wide text-ink/70">{t('report.supportQuestion')} <span className="font-normal text-muted">({t('common.optional')})</span></p>
                <SupportDropdown needs={form.needs} onToggle={setNeed} />
                {anyNeed && (
                  <div className="mt-3"><Checkbox checked={form.shareFull} onChange={(v) => set('shareFull', v)} label={t('report.shareFull')} /></div>
                )}
              </fieldset>

              {/* More options */}
              <div className="mt-4 rounded-xl border border-lilac bg-pale/50 transition-colors hover:border-lavender">
                <button type="button" onClick={() => setMore((m) => !m)} aria-expanded={more} className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm font-semibold text-brand-darker">
                  <span>{t('report.moreOptions')} <span className="font-normal text-muted">— {form.anonymous ? t('report.anonymous') : form.name || t('report.identityTitle')} · {t(`report.contactShort_${form.contactMethod}`)}</span></span>
                  <ChevronDown className={cx('h-4 w-4 shrink-0 text-brand transition-transform', more && 'rotate-180')} aria-hidden />
                </button>
                {more && (
                  <div className="space-y-4 rounded-b-xl border-t border-lilac bg-white px-4 py-5">
                    <Checkbox checked={form.anonymous} onChange={(v) => set('anonymous', v)} label={t('report.anonymous')} hint={t('report.anonymousHint')} />
                    {!form.anonymous && (
                      <Field label={t('report.name')} optional>
                        {(p) => <input {...p} className="input" maxLength={100} value={form.name} onChange={(e) => set('name', e.target.value)} autoComplete="off" />}
                      </Field>
                    )}
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label={t('report.contactQuestion')}>
                        {(p) => (
                          <select {...p} className="input" value={form.contactMethod} onChange={(e) => set('contactMethod', e.target.value)}>
                            <option value="none">{t('report.contactNone')}</option>
                            <option value="in_app">{t('report.contactInApp')}</option>
                            <option value="phone">{t('report.contactPhone')}</option>
                            <option value="email">{t('report.contactEmail')}</option>
                          </select>
                        )}
                      </Field>
                      <Field label={t('report.preferredCenter')}>
                        {(p) => (
                          <select {...p} className="input" value={form.preferredCenterId} onChange={(e) => set('preferredCenterId', e.target.value)}>
                            <option value="">{t('report.noPreference')}</option>
                            {centers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                          </select>
                        )}
                      </Field>
                    </div>
                    {['phone', 'email'].includes(form.contactMethod) && (
                      <>
                        <Field label={t('report.contactValue')} error={errors['contact.value']}>
                          {(p) => <input {...p} className="input" maxLength={200} value={form.contactValue} inputMode={form.contactMethod === 'phone' ? 'tel' : 'email'} onChange={(e) => set('contactValue', e.target.value)} autoComplete="off" />}
                        </Field>
                        <Checkbox checked={form.safeToContact} onChange={(v) => set('safeToContact', v)} label={t('report.safeToContact')} />
                      </>
                    )}
                    {form.contactMethod !== 'none' && <p className="text-xs text-muted">{t('report.contactConsentNote')}</p>}
                    {user?.role === 'SURVIVOR'
                      ? <Checkbox checked={form.linkToAccount} onChange={(v) => set('linkToAccount', v)} label={t('report.linkToAccount')} />
                      : <p className="text-xs text-muted"><Link to="/login" className="font-semibold text-brand-dark underline">{t('nav.login')}</Link> — {t('report.loginToLink')}</p>}
                  </div>
                )}
              </div>

              {/* Consent + submit */}
              <div className="mt-7 space-y-5 border-t border-lilac/70 pt-6">
                <div className={cx('rounded-xl p-4 ring-1', errors['consent.process'] ? 'bg-red-50/60 ring-red-200' : 'bg-lilac/40 ring-lilac')}>
                <Checkbox checked={form.consentProcess} onChange={(v) => set('consentProcess', v)} label={<>{t('report.consentProcess')} <span className="text-danger">*</span></>} />
                {errors['consent.process'] && <p className="mt-2 pl-7 text-xs font-medium text-danger">{t('report.consentRequired')}</p>}
                </div>
                {submitError && <Alert tone="error">{submitError}</Alert>}
                <div className="flex flex-col-reverse items-stretch justify-between gap-3 sm:flex-row sm:items-center">
                  <p className="inline-flex items-center gap-1.5 text-xs text-muted"><Lock className="h-3.5 w-3.5" aria-hidden />{t('report.trustLine')}</p>
                  <Button type="submit" loading={busy} className="h-12 rounded-full bg-gradient-to-r from-brand to-brand-darker px-8 text-base shadow-lg shadow-brand/30 transition hover:-translate-y-0.5 hover:shadow-xl">
                    {busy ? t('common.submitting') : <>{t('report.getCode')}<ArrowRight className="h-4 w-4" aria-hidden /></>}
                  </Button>
                </div>
              </div>
            </div>

          </form>
        )}
      </div>
    </div>
  );
}

function CaseCode({ result, user, onNew }) {
  const { t } = useI18n();
  return (
    <div id="case-code" className="mt-8 space-y-5 rounded-3xl border-2 border-brand bg-white p-6 shadow-xl shadow-brand/10 sm:p-8">
      <div className="flex items-center gap-3">
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-50"><ShieldCheck className="h-7 w-7 text-success" aria-hidden /></span>
        <div>
          <h2 className="text-2xl font-bold">{t('report.successTitle')}</h2>
          <p className="text-sm text-muted">{t('report.successText')}</p>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <CopyValue label={t('report.yourReference')} value={result.referenceNumber} />
        <CopyValue label={t('report.yourTrackingCode')} value={result.trackingCode} />
      </div>
      <Alert tone="warning">{t('report.keepSafe')}</Alert>
      {result.evidenceCount > 0 && <p className="text-sm text-muted">{t('report.evidenceCount', { count: result.evidenceCount })}</p>}
      <div className="flex flex-wrap gap-2">
        <Button as={Link} to={`/track?ref=${encodeURIComponent(result.referenceNumber)}`} className="rounded-full px-6">{t('report.openCase')}<ArrowRight className="h-4 w-4" aria-hidden /></Button>
        {user?.role === 'SURVIVOR' && <Button as={Link} to="/dashboard" variant="outline" className="rounded-full">{t('report.goDashboard')}</Button>}
        <Button variant="ghost" onClick={onNew} className="rounded-full">{t('report.newReport')}</Button>
      </div>
    </div>
  );
}

/** Multi-select dropdown for the support teams (a native <select> can only pick one). */
function SupportDropdown({ needs, onToggle }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (e.type === 'keydown' ? e.key === 'Escape' : !ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);
  const chosen = NEEDS.filter(([k]) => needs[k]).map(([, , label]) => t(`report.${label}`));
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open}
        className="input flex items-center justify-between gap-2 text-left">
        <span className={cx('truncate', !chosen.length && 'text-muted')}>{chosen.length ? chosen.join(', ') : t('report.chooseSupport')}</span>
        <ChevronDown className={cx('h-4 w-4 shrink-0 text-brand transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open && (
        <ul role="listbox" aria-multiselectable="true" className="absolute z-20 mt-2 w-full overflow-hidden rounded-2xl bg-white py-1.5 shadow-xl shadow-brand-darker/10 ring-1 ring-lilac">
          {NEEDS.map(([k, Icon, label]) => (
            <li key={k} role="option" aria-selected={needs[k]}>
              <label className="flex cursor-pointer items-center gap-3 px-4 py-2.5 text-sm hover:bg-pale">
                <input type="checkbox" className="h-4 w-4 accent-brand" checked={needs[k]} onChange={() => onToggle(k)} />
                <Icon className="h-4 w-4 text-brand" aria-hidden />{t(`report.${label}`)}
              </label>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
