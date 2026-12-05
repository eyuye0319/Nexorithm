// Emergency assistance (one-tap SOS): a short cancellable countdown → the alert is sent with no questions →
// location follows automatically if the browser allows it → optional details afterwards.
import { useEffect, useRef, useState } from 'react';
import { Phone, Siren, RefreshCw, MapPin, MapPinOff, Loader2, CheckCircle2, ChevronDown, Copy, Check } from 'lucide-react';
import { api } from '../api/client.js';
import { useI18n } from '../i18n/I18nProvider.jsx';
import { useGeolocation } from '../hooks/useGeolocation.js';
import { Alert, Button, Field, Modal, StatusBadge, VerificationBadge, cx, useApiErrorMessage } from './ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export function EmergencyContacts({ plain = false, buttons = false }) {
  const { t } = useI18n();
  const [list, setList] = useState([]);
  useEffect(() => {
    api('/support/services').then((d) => setList(d.services.filter((s) => s.category === 'EMERGENCY' && s.phone))).catch(() => {});
  }, []);
  if (!list.length) return null;
  if (buttons) {
    return (
      <div className="grid grid-cols-2 gap-3">
        {list.map((s) => (
          <a key={s.id} href={`tel:${s.phone}`} className="flex flex-col items-center gap-1 rounded-2xl bg-red-50 px-3 py-4 text-center ring-1 ring-red-100 transition hover:bg-red-100">
            <span className="flex items-center gap-1.5 text-2xl font-extrabold text-danger"><Phone className="h-5 w-5" aria-hidden />{s.phone}</span>
            <span className="text-xs font-medium text-ink/70">{s.name}</span>
          </a>
        ))}
      </div>
    );
  }
  if (plain) {
    return (
      <div>
        <ul className="divide-y divide-lilac/70">
          {list.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 py-3 text-sm">
              <span className="flex items-center gap-2.5"><span className="grid h-8 w-8 place-items-center rounded-full bg-red-50"><Phone className="h-4 w-4 text-danger" aria-hidden /></span>{s.name}</span>
              <span className="flex items-center gap-2">
                <a className="text-lg font-bold text-ink hover:text-danger" href={`tel:${s.phone}`}>{s.phone}</a>
                {!s.isVerified && <span className="h-2 w-2 rounded-full bg-amber-400" title={t('common.pendingVerification')} aria-label={t('common.pendingVerification')} />}
              </span>
            </li>
          ))}
        </ul>
        {list.some((s) => !s.isVerified) && <p className="mt-2 flex items-start gap-1.5 text-xs text-muted"><span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-amber-400" aria-hidden />{t('emergency.contactsPending')}</p>}
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-lilac bg-pale p-3">
      <p className="mb-2 text-sm font-semibold">{t('emergency.verifiedContacts')}</p>
      <ul className="space-y-1.5">
        {list.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-2 text-sm">
            <Phone className="h-4 w-4 text-brand" aria-hidden />
            <span>{s.name}:</span>
            <a className="font-bold text-brand-darker underline" href={`tel:${s.phone}`}>{s.phone}</a>
            <VerificationBadge isVerified={s.isVerified} isDemo={s.isDemo} />
          </li>
        ))}
      </ul>
      {list.some((s) => !s.isVerified) && <p className="mt-2 text-xs text-muted">{t('emergency.contactsPending')}</p>}
    </div>
  );
}

const COUNTDOWN = 3;

export function EmergencyFlow({ open, onClose }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const errMsg = useApiErrorMessage();
  const geo = useGeolocation();
  const [step, setStep] = useState('countdown'); // countdown → sending → done
  const [count, setCount] = useState(COUNTDOWN);
  const [shareLoc, setShareLoc] = useState(true);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [more, setMore] = useState(false);
  const [details, setDetails] = useState({ assistanceType: 'safety', message: '' });
  const [detailsState, setDetailsState] = useState('idle'); // idle | saving | saved
  const sentLocation = useRef(false);

  // Every time the button is pressed: start the countdown and ask for location straight away.
  useEffect(() => {
    if (!open) return;
    setStep('countdown'); setCount(COUNTDOWN); setShareLoc(true); setResult(null); setError('');
    setMore(false); setDetails({ assistanceType: 'safety', message: '' }); setDetailsState('idle');
    sentLocation.current = false;
    geo.clear(); geo.request();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const send = async () => {
    if (step !== 'countdown') return;
    setStep('sending'); setError('');
    const share = shareLoc && geo.status === 'granted';
    try {
      const d = await api('/emergency', {
        method: 'POST',
        body: { assistanceType: 'safety', contactMethod: user ? 'in_app' : 'none', shareLocation: share, location: share ? geo.coords : null },
      });
      if (share) sentLocation.current = true;
      setResult(d); setStep('done');
    } catch (e) { setError(errMsg(e)); setStep('countdown'); setCount(0); }
  };

  // Countdown tick; sends automatically at zero.
  useEffect(() => {
    if (!open || step !== 'countdown' || error) return undefined;
    if (count <= 0) { send(); return undefined; }
    const id = setTimeout(() => setCount((c) => c - 1), 1000);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, step, count, error]);

  // Location arrived after the alert was sent → attach it.
  useEffect(() => {
    if (step !== 'done' || !result || !shareLoc || sentLocation.current || geo.status !== 'granted') return;
    sentLocation.current = true;
    api('/emergency/track/update', { method: 'POST', body: { referenceNumber: result.emergency.referenceNumber, trackingCode: result.trackingCode, location: geo.coords } })
      .then((d) => setResult((r) => ({ ...r, emergency: d.emergency })))
      .catch(() => { sentLocation.current = false; });
  }, [step, result, shareLoc, geo.status, geo.coords]);

  const creds = () => ({ referenceNumber: result.emergency.referenceNumber, trackingCode: result.trackingCode });
  const refresh = async () => {
    try { const d = await api('/emergency/track', { method: 'POST', body: creds() }); setResult((r) => ({ ...r, emergency: d.emergency })); } catch { /* ignore */ }
  };
  const cancelRequest = async () => {
    if (!window.confirm(t('emergency.cancelConfirm'))) return;
    const d = await api('/emergency/track/cancel', { method: 'POST', body: creds() });
    setResult((r) => ({ ...r, emergency: d.emergency }));
  };
  const sendDetails = async () => {
    if (!details.message.trim() && details.assistanceType === 'safety') return;
    setDetailsState('saving');
    try {
      await api('/emergency/track/update', { method: 'POST', body: { ...creds(), assistanceType: details.assistanceType, ...(details.message.trim() ? { message: details.message.trim() } : {}) } });
      setDetailsState('saved');
    } catch (e) { setError(errMsg(e)); setDetailsState('idle'); }
  };

  const locationLine = () => {
    if (!shareLoc) return [MapPinOff, 'text-muted', t('emergency.sosLocationOff')];
    if (result?.emergency.locationShared) return [MapPin, 'text-success-dark', t('emergency.locationSharedYes')];
    if (geo.status === 'pending' || geo.status === 'idle') return [Loader2, 'text-muted', t('emergency.locating')];
    if (geo.status === 'granted') return [MapPin, 'text-success-dark', step === 'done' ? t('emergency.locating') : t('emergency.sosLocationOn')];
    return [MapPinOff, 'text-warning', t(geo.status === 'denied' ? 'location.denied' : 'location.unavailable')];
  };
  const [LocIcon, locTone, locText] = locationLine();

  return (
    <Modal open={open} onClose={onClose} title={step === 'done' ? t('emergency.sentTitle') : t('emergency.sosTitle')} size="md">
      {step !== 'done' && (
        <div className="flex flex-col items-center text-center">
          <div className="relative my-2 grid h-36 w-36 place-items-center">
            <span className="absolute inset-0 animate-ping rounded-full bg-danger/20" aria-hidden />
            <span className="absolute inset-3 rounded-full bg-danger/15" aria-hidden />
            <span className="relative grid h-24 w-24 place-items-center rounded-full bg-danger text-4xl font-extrabold text-white shadow-xl shadow-red-900/30" aria-live="assertive">
              {step === 'sending' ? <Loader2 className="h-10 w-10 animate-spin" aria-label={t('emergency.sosSending')} /> : count > 0 ? count : <Siren className="h-10 w-10" aria-hidden />}
            </span>
          </div>
          <p className="text-lg font-bold">{step === 'sending' ? t('emergency.sosSending') : error ? t('emergency.sosRetry') : t('emergency.sosCountdown', { n: count })}</p>
          <p className="mt-1 text-sm text-muted">{t('emergency.sosText')}</p>

          <div className="mt-4 flex items-center gap-2 rounded-full bg-pale px-4 py-2 text-sm">
            <LocIcon className={cx('h-4 w-4', locTone, LocIcon === Loader2 && 'animate-spin')} aria-hidden />
            <span className={locTone}>{locText}</span>
            <button type="button" onClick={() => setShareLoc((v) => !v)} className="ml-1 font-semibold text-brand-dark underline-offset-2 hover:underline">
              {shareLoc ? t('emergency.dontShare') : t('emergency.shareIt')}
            </button>
          </div>

          {error && <Alert tone="error" className="mt-4 w-full text-left">{error}</Alert>}

          <div className="mt-6 grid w-full grid-cols-2 gap-3">
            <Button variant="outline" size="lg" onClick={onClose} disabled={step === 'sending'}>{t('emergency.cancel')}</Button>
            <Button variant="danger" size="lg" onClick={send} loading={step === 'sending'}><Siren className="h-4 w-4" aria-hidden />{t('emergency.sendNow')}</Button>
          </div>
          <p className="mt-4 text-xs leading-relaxed text-muted">{t('emergency.disclaimer')}</p>
        </div>
      )}

      {step === 'done' && result && (
        <div className="space-y-5">
          <div className="flex flex-col items-center text-center">
            <span className="grid h-16 w-16 place-items-center rounded-full bg-emerald-50 ring-8 ring-emerald-50/60"><CheckCircle2 className="h-9 w-9 text-success" aria-hidden /></span>
            <p className="mt-3 text-lg font-bold">{t('emergency.sosSentText')}</p>
            <p className={cx('mt-2 inline-flex items-center gap-1.5 rounded-full bg-pale px-3 py-1 text-sm', locTone)}><LocIcon className={cx('h-4 w-4', LocIcon === Loader2 && 'animate-spin')} aria-hidden />{locText}</p>
          </div>

          <EmergencyContacts buttons />

          {result.emergency.survivorUpdate && <Alert title={t('emergency.coordinatorUpdate')}>{result.emergency.survivorUpdate}</Alert>}

          <div className="rounded-2xl ring-1 ring-lilac">
            <button type="button" onClick={() => setMore((m) => !m)} aria-expanded={more} className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-semibold text-brand-darker">
              {t('emergency.addDetails')}<ChevronDown className={cx('h-4 w-4 text-brand transition-transform', more && 'rotate-180')} aria-hidden />
            </button>
            {more && (
              <div className="soft-form space-y-4 border-t border-lilac px-4 py-4">
                {detailsState === 'saved' ? <Alert tone="success">{t('emergency.detailsSaved')}</Alert> : (
                  <>
                    <Field label={t('emergency.assistanceType')}>
                      {(p) => (
                        <select {...p} className="input" value={details.assistanceType} onChange={(e) => setDetails((d) => ({ ...d, assistanceType: e.target.value }))}>
                          {['safety', 'medical', 'legal', 'psychological', 'other'].map((k) => <option key={k} value={k}>{t(`emergency.type${k[0].toUpperCase()}${k.slice(1)}`)}</option>)}
                        </select>
                      )}
                    </Field>
                    <Field label={t('emergency.message')} optional>
                      {(p) => <textarea {...p} className="input min-h-20 py-3" maxLength={1000} value={details.message} onChange={(e) => setDetails((d) => ({ ...d, message: e.target.value }))} />}
                    </Field>
                    <Button onClick={sendDetails} loading={detailsState === 'saving'} className="rounded-full">{t('emergency.sendDetails')}</Button>
                  </>
                )}
              </div>
            )}
          </div>

          <CodeLine reference={result.emergency.referenceNumber} code={result.trackingCode} />

          <div className="flex items-center justify-between border-t border-lilac pt-4">
            {!['COMPLETED', 'CANCELLED'].includes(result.emergency.status)
              ? <button type="button" onClick={cancelRequest} className="text-sm font-semibold text-danger hover:underline">{t('emergency.cancelRequest')}</button>
              : <StatusBadge kind="emergency" status={result.emergency.status} />}
            <div className="flex items-center gap-2">
              <button type="button" onClick={refresh} className="rounded-full p-2 text-muted hover:bg-pale" title={t('emergency.refresh')} aria-label={t('emergency.refresh')}><RefreshCw className="h-4 w-4" /></button>
              <Button onClick={onClose} className="rounded-full px-6">{t('common.close')}</Button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

/** Reference + private code on one line, with a single copy button. */
function CodeLine({ reference, code }) {
  const { t } = useI18n();
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(`${reference} ${code}`); setDone(true); setTimeout(() => setDone(false), 2000); } catch { /* ignore */ }
  };
  return (
    <div className="rounded-2xl bg-pale px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 text-sm">
          <p className="text-xs text-muted">{t('emergency.yourCode')}</p>
          <p className="mt-0.5 font-mono font-bold tracking-wide text-brand-darker">{reference} · {code}</p>
        </div>
        <button type="button" onClick={copy} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-brand-dark ring-1 ring-lavender hover:bg-lilac">
          {done ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}{done ? t('common.copied') : t('common.copy')}
        </button>
      </div>
      <p className="mt-1.5 text-xs text-muted">{t('emergency.keepCode')}</p>
    </div>
  );
}
