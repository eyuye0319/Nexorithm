// Kelela AI chat — one component used by the /chat page and the floating chat widget.
// Privacy: the conversation token lives in sessionStorage only (cleared by Quick exit / closing the
// tab); location is requested only after an explicit click and sent once, never stored.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Send, Mic, MicOff, Volume2, VolumeX, Trash2, Plus, ShieldAlert, BookCheck, Info, Scale, BookOpen,
  MapPin, Phone, Navigation, AlertTriangle, ExternalLink, X, Languages, LocateFixed,
} from 'lucide-react';
import { api } from '../api/client.js';
import { useI18n, LANGUAGES } from '../i18n/I18nProvider.jsx';
import { useGeolocation } from '../hooks/useGeolocation.js';
import { Alert, Button, VerificationBadge, Badge, cx } from './ui.jsx';
import { Logo } from './Logo.jsx';

export const CHAT_TOKEN_KEY = 'safeher.chat';
const SpeechRecognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
// Internal links Kelela may mention; turned into in-app links in replies.
const ROUTE_SPLIT = /(\/(?:report|track|support|dashboard|chat|contact|privacy|register|login))\b/;
const ROUTE_ONLY = /^\/(?:report|track|support|dashboard|chat|contact|privacy|register|login)$/;

/** Minimal, safe markdown: **bold**, line breaks and internal route links — rendered as React nodes, never HTML. */
function RichText({ text, onNavigate }) {
  return text.split('\n').map((line, i) => (
    <p key={i} className={line.trim() ? '' : 'h-2'}>
      {line.split(/(\*\*[^*]+\*\*)/g).map((part, j) => {
        if (part.startsWith('**') && part.endsWith('**')) return <strong key={j}>{part.slice(2, -2)}</strong>;
        return part.split(ROUTE_SPLIT).map((seg, k) => (ROUTE_ONLY.test(seg)
          ? <Link key={`${j}-${k}`} to={seg} onClick={onNavigate} className="font-semibold text-brand-dark underline">{seg}</Link>
          : seg));
      })}
    </p>
  ));
}

function TypingDots({ label }) {
  return (
    <span className="inline-flex items-center gap-1" role="status" aria-label={label}>
      {[0, 150, 300].map((d) => <span key={d} className="h-2 w-2 animate-bounce rounded-full bg-brand/60" style={{ animationDelay: `${d}ms` }} />)}
    </span>
  );
}

export function KelelaAvatar({ className = 'h-10 w-10' }) {
  return (
    <span className={cx('shrink-0', className)} aria-hidden><Logo className="h-full w-full" /></span>
  );
}

/**
 * @param {{ variant?: 'page' | 'widget', onClose?: () => void, openEmergency?: () => void }} props
 */
export function KelelaChat({ variant = 'page', onClose, openEmergency }) {
  const { t, lang, setLang } = useI18n();
  const [token, setToken] = useState(() => sessionStorage.getItem(CHAT_TOKEN_KEY));
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [listening, setListening] = useState(false);
  const [speakingId, setSpeakingId] = useState(null);
  const [notice, setNotice] = useState('');
  const [city, setCity] = useState('');
  const geo = useGeolocation();
  const pendingLocationQ = useRef(null);
  const recRef = useRef(null);
  const endRef = useRef(null);
  const speechLang = t('meta.speechLang');
  const widget = variant === 'widget';

  useEffect(() => {
    if (!token) return;
    api('/chat/history', { method: 'POST', body: { conversationToken: token } })
      .then((d) => setMessages(d.messages.map((m, i) => ({ id: `h${i}`, role: m.role, content: m.content }))))
      .catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages, busy]);
  useEffect(() => () => { window.speechSynthesis?.cancel(); recRef.current?.abort?.(); }, []);

  // When the user grants location after Kelela asked for it, re-ask the same question with coordinates.
  useEffect(() => {
    if (geo.status === 'granted' && pendingLocationQ.current) {
      const q = pendingLocationQ.current;
      pendingLocationQ.current = null;
      send(q, { location: { latitude: geo.coords.latitude, longitude: geo.coords.longitude }, echo: t('kelela.usingLocation') });
      geo.clear();
    } else if (geo.status === 'denied' || geo.status === 'unavailable' || geo.status === 'unsupported') {
      setNotice(t('kelela.locationDenied'));
    }
  }, [geo.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = async (text, extra = {}) => {
    const msg = (text ?? input).trim();
    if (!msg || busy) return;
    if (msg.length > 2000) { setError(t('chat.tooLong')); return; }
    setError(''); setNotice('');
    if (text === undefined) setInput('');
    setMessages((m) => [...m, { id: `u${Date.now()}`, role: 'user', content: extra.echo ?? msg }]);
    setBusy(true);
    try {
      const d = await api('/chat', {
        method: 'POST',
        body: { message: msg, conversationToken: token, language: lang, location: extra.location ?? null, city: extra.city ?? null },
      });
      if (d.conversationToken !== token) { setToken(d.conversationToken); sessionStorage.setItem(CHAT_TOKEN_KEY, d.conversationToken); }
      setMessages((m) => [...m, { id: `a${Date.now()}`, role: 'assistant', content: d.reply, question: msg, ...d }]);
      // Follow the user's language if they switched mid-conversation.
      if (d.languageSwitched && d.language && d.language !== lang) {
        setLang(d.language);
        setNotice(t('kelela.languageSwitched', { language: LANGUAGES.find((l) => l.code === d.language)?.label ?? d.language }));
      }
    } catch {
      setError(t('chat.error'));
    } finally { setBusy(false); }
  };

  const toggleMic = () => {
    setNotice('');
    if (!SpeechRecognition) { setNotice(t('chat.micNotSupported')); return; }
    if (listening) { recRef.current?.stop(); return; }
    const rec = new SpeechRecognition();
    rec.lang = speechLang;
    rec.interimResults = true;
    rec.continuous = false;
    let finalText = '';
    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) finalText += e.results[i][0].transcript;
        else interim += e.results[i][0].transcript;
      }
      setInput((finalText + interim).trim());
    };
    rec.onerror = (e) => {
      setNotice(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? t('chat.micDenied')
        : e.error === 'language-not-supported' ? t('chat.micNotSupported') : '');
    };
    rec.onend = () => setListening(false);
    try { rec.start(); recRef.current = rec; setListening(true); } catch { setNotice(t('chat.micNotSupported')); }
  };

  const speak = (m) => {
    const synth = window.speechSynthesis;
    if (!synth) { setNotice(t('chat.ttsNotSupported')); return; }
    if (speakingId === m.id) { synth.cancel(); setSpeakingId(null); return; }
    synth.cancel();
    const prefix = speechLang.slice(0, 2);
    const voice = synth.getVoices().find((v) => v.lang?.toLowerCase().startsWith(prefix));
    if (!voice && lang !== 'en') { setNotice(t('chat.ttsNotSupported')); return; }
    const u = new SpeechSynthesisUtterance(m.content.replace(/\*\*/g, ''));
    u.lang = speechLang;
    if (voice) u.voice = voice;
    u.onend = () => setSpeakingId(null);
    setSpeakingId(m.id);
    synth.speak(u);
  };

  const newChat = () => { sessionStorage.removeItem(CHAT_TOKEN_KEY); setToken(null); setMessages([]); setError(''); setNotice(''); };
  const deleteChat = async () => {
    if (token) { try { await api('/chat/delete', { method: 'POST', body: { conversationToken: token } }); } catch { /* ignore */ } }
    newChat();
    setNotice(t('chat.deleted'));
  };

  const [showPrivacy, setShowPrivacy] = useState(false);

  const askWithLocation = (question) => {
    if (!window.confirm(t('kelela.locationConsent'))) return;
    pendingLocationQ.current = question;
    geo.request();
  };
  const askWithCity = (question) => {
    if (!city.trim()) return;
    send(question, { city: city.trim(), echo: `${question} — ${city.trim()}` });
  };

  return (
    <div className={cx('flex flex-col overflow-hidden bg-white', widget ? 'h-full' : 'card h-[calc(100vh-9rem)] min-h-[560px]')}>
      {/* Header: identity, language, actions */}
      <div className="flex items-center gap-3 border-b border-lilac px-4 py-3">
        <KelelaAvatar />
        <div className="min-w-0 flex-1">
          <h1 className={cx('font-bold leading-tight', widget ? 'text-base' : 'text-lg')}>{t('kelela.name')}</h1>
          <p className="flex items-center gap-1 text-xs text-success-dark"><span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden />{t('home.mockOnline')}</p>
        </div>
        <label className="relative inline-flex items-center" title={t('nav.language')}>
          <span className="sr-only">{t('kelela.chatLanguage')}</span>
          <Languages className="pointer-events-none absolute left-2 h-4 w-4 text-brand" aria-hidden />
          <select value={lang} onChange={(e) => setLang(e.target.value)} className="appearance-none rounded-lg border border-lavender bg-white py-1.5 pl-7 pr-2 text-xs font-medium focus:border-brand focus:outline-none">
            {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
          </select>
        </label>
        <button onClick={() => setShowPrivacy((v) => !v)} aria-pressed={showPrivacy} className={cx('rounded-lg p-2 hover:bg-lilac', showPrivacy ? 'bg-lilac text-brand-darker' : 'text-brand-darker')} title={t('kelela.privacyInfo')} aria-label={t('kelela.privacyInfo')}><Info className="h-4 w-4" /></button>
        <button onClick={newChat} className="rounded-lg p-2 text-brand-darker hover:bg-lilac" title={t('chat.newChat')} aria-label={t('chat.newChat')}><Plus className="h-4 w-4" /></button>
        {token && <button onClick={deleteChat} className="rounded-lg p-2 text-brand-darker hover:bg-lilac" title={t('chat.deleteChat')} aria-label={t('chat.deleteChat')}><Trash2 className="h-4 w-4" /></button>}
        {onClose && <button onClick={onClose} className="rounded-lg p-2 text-muted hover:bg-pale" aria-label={t('common.close')}><X className="h-5 w-5" /></button>}
      </div>

      {/* Conversation */}
      <div className="flex-1 space-y-4 overflow-y-auto bg-pale/60 px-3 py-4 sm:px-4" aria-live="polite">
        {showPrivacy && <Alert tone="info">{t('kelela.privacyNotice')}</Alert>}
        <Bubble role="assistant">
          <p>{t('kelela.welcomeShort')}</p>
        </Bubble>
        {messages.map((m) => (
          <div key={m.id} className="space-y-2">
            {m.emergency && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-danger">
                <ShieldAlert className="h-5 w-5" aria-hidden /><span className="flex-1 font-semibold">{t('chat.emergencyBanner')}</span>
                {openEmergency && <Button size="sm" variant="danger" onClick={openEmergency}>{t('chat.emergencyAction')}</Button>}
              </div>
            )}
            <Bubble role={m.role}>
              {m.fallback && <p className="mb-2 text-xs font-semibold text-warning">{t('chat.fallbackNotice')}</p>}
              <div className="space-y-1"><RichText text={m.content} onNavigate={widget ? onClose : undefined} /></div>
              {m.role === 'assistant' && <AssistantExtras m={m} t={t} />}
              {m.role === 'assistant' && m.needsLocation && (
                <div className="mt-3 space-y-2 rounded-xl bg-pale p-3">
                  <p className="text-xs font-semibold text-brand-darker">{t('kelela.findCentersTitle')}</p>
                  <Button size="sm" variant="secondary" onClick={() => askWithLocation(m.question)} loading={geo.status === 'pending'}>
                    <LocateFixed className="h-4 w-4" aria-hidden />{t('kelela.useMyLocation')}
                  </Button>
                  <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); askWithCity(m.question); }}>
                    <input className="input h-9 flex-1 text-sm" value={city} onChange={(e) => setCity(e.target.value)} placeholder={t('kelela.cityPlaceholder')} aria-label={t('kelela.cityPlaceholder')} maxLength={80} />
                    <Button size="sm" type="submit" disabled={!city.trim()}>{t('common.search')}</Button>
                  </form>
                  <p className="text-[11px] text-muted">{t('kelela.locationPrivacy')}</p>
                </div>
              )}
              {m.role === 'assistant' && (
                <button onClick={() => speak(m)} className="mt-2 inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-xs font-semibold text-brand-dark hover:bg-lilac">
                  {speakingId === m.id ? <VolumeX className="h-3.5 w-3.5" aria-hidden /> : <Volume2 className="h-3.5 w-3.5" aria-hidden />}
                  {speakingId === m.id ? t('chat.stopSpeaking') : t('chat.speak')}
                </button>
              )}
            </Bubble>
          </div>
        ))}
        {busy && <Bubble role="assistant"><TypingDots label={t('kelela.typing')} /></Bubble>}
        <div ref={endRef} />
      </div>

      {/* Composer */}
      <div className="border-t border-lilac bg-white px-3 py-3">
        {error && <Alert tone="error" className="mb-2">{error}</Alert>}
        {notice && <Alert tone="info" className="mb-2">{notice}</Alert>}
        <form onSubmit={(e) => { e.preventDefault(); send(); }} className="flex items-end gap-2">
          <button type="button" onClick={toggleMic} aria-pressed={listening} aria-label={listening ? t('chat.micStop') : t('chat.micStart')} title={listening ? t('chat.micStop') : t('chat.micStart')}
            className={cx('grid h-11 w-11 shrink-0 place-items-center rounded-xl', listening ? 'animate-pulse bg-danger text-white' : 'bg-lilac text-brand-darker hover:bg-lavender')}>
            {listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
          </button>
          <textarea
            className="input max-h-36 min-h-11 flex-1 resize-none" rows={1} maxLength={2000} value={input}
            placeholder={listening ? t('chat.listening') : t('kelela.placeholder')} aria-label={t('kelela.placeholder')}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
          />
          <Button type="submit" className="h-11" disabled={busy || !input.trim()} aria-label={t('chat.send')}><Send className="h-4 w-4" aria-hidden /></Button>
        </form>
        {listening && <p className="mt-1 text-xs font-semibold text-danger">● {t('kelela.recording')}</p>}
      </div>
    </div>
  );
}

function AssistantExtras({ m, t }) {
  return (
    <>
      {m.legalSources?.length > 0 && (
        <div className="mt-3 space-y-1.5 border-t border-lilac pt-2">
          <p className="flex items-center gap-1 text-xs font-semibold text-muted"><Scale className="h-3.5 w-3.5" aria-hidden />{t('kelela.legalSources')}</p>
          {m.legalSources.map((s) => (
            <div key={s.id} className="rounded-lg bg-pale px-2.5 py-1.5 text-xs">
              <p className="font-semibold text-brand-darker">{s.label}</p>
              {s.articleTitle && <p className="text-muted">{s.articleTitle}</p>}
              {s.sourceUrl && <a href={s.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-dark underline">{t('kelela.officialSource')}<ExternalLink className="h-3 w-3" aria-hidden /></a>}
            </div>
          ))}
          <p className="text-[11px] text-muted">{t('kelela.legalDisclaimer')}</p>
        </div>
      )}
      {m.legalPending?.length > 0 && (
        <p className="mt-2 text-xs text-warning">{t('kelela.legalPending', { articles: m.legalPending.join(', ') })}</p>
      )}
      {m.resources?.length > 0 && (
        <div className="mt-3 space-y-2 border-t border-lilac pt-2">
          <p className="flex items-center gap-1 text-xs font-semibold text-muted"><BookOpen className="h-3.5 w-3.5" aria-hidden />{t('kelela.resourcesTitle')}</p>
          {m.resources.map((r) => (
            <div key={r.id} className="rounded-xl border border-lilac bg-white p-3 text-xs">
              <p className="font-semibold text-ink">{r.title}</p>
              <p className="text-muted">{r.author}{r.publicationYear ? ` · ${r.publicationYear}` : ''}</p>
              <p className="mt-1">{r.description}</p>
              {r.contentWarning && <p className="mt-1.5 flex gap-1 text-warning"><AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden /><span><strong>{t('kelela.contentWarning')}:</strong> {r.contentWarning}</span></p>}
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <Badge tone="gray">{r.languages.map((l) => l.toUpperCase()).join(' · ')}</Badge>
                {r.accessUrl && <a href={r.accessUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand-dark underline">{t('kelela.freeAccess')}<ExternalLink className="h-3 w-3" aria-hidden /></a>}
              </div>
            </div>
          ))}
          <p className="text-[11px] text-muted">{t('kelela.readingOptional')}</p>
        </div>
      )}
      {m.centers?.length > 0 && (
        <div className="mt-3 space-y-2 border-t border-lilac pt-2">
          <p className="flex items-center gap-1 text-xs font-semibold text-muted"><MapPin className="h-3.5 w-3.5" aria-hidden />{t('kelela.centersTitle')}</p>
          {m.centers.map((c) => (
            <div key={c.id} className="rounded-xl border border-lilac bg-white p-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-semibold text-ink">{c.name}</p>
                <VerificationBadge isVerified={c.isVerified} isDemo={c.isDemo} />
              </div>
              <p className="text-muted">{[c.address, c.city, c.region].filter(Boolean).join(', ')}</p>
              {c.distanceKm != null && <p className="mt-0.5 font-semibold text-brand-darker">{t('common.km', { km: c.distanceKm })}</p>}
              {c.hours && <p className="mt-0.5">{t('common.hours')}: {c.hours}</p>}
              {c.services?.length > 0 && <p className="mt-0.5">{c.services.map((s) => t(`serviceCategory.${s}`)).join(' · ')}</p>}
              <div className="mt-1.5 flex flex-wrap gap-3">
                {c.phone && <a href={`tel:${c.phone}`} className="inline-flex items-center gap-1 font-semibold text-brand-dark underline"><Phone className="h-3 w-3" aria-hidden />{c.phone}</a>}
                {c.directionsUrl && <a href={c.directionsUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand-dark underline"><Navigation className="h-3 w-3" aria-hidden />{t('kelela.directions')}</a>}
              </div>
              {c.lastVerifiedAt && <p className="mt-1 text-[11px] text-muted">{t('kelela.lastVerified', { date: new Date(c.lastVerifiedAt).toLocaleDateString() })}</p>}
            </div>
          ))}
        </div>
      )}
      {m.sources?.length > 0 && (
        <div className="mt-3 border-t border-lilac pt-2 text-xs text-muted">
          <p className="flex items-center gap-1 font-semibold"><BookCheck className="h-3.5 w-3.5" aria-hidden />{t('chat.sources')}</p>
          <ul className="mt-1 list-inside list-disc">{m.sources.map((s) => <li key={s.id}>{s.title}</li>)}</ul>
        </div>
      )}
      {m.services?.length > 0 && !m.centers?.length && (
        <div className="mt-2 text-xs">
          <p className="font-semibold text-muted">{t('chat.services')}</p>
          <ul className="mt-1 space-y-1">
            {m.services.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-1.5">
                <span>{s.name}</span>{s.phone && <a href={`tel:${s.phone}`} className="font-semibold text-brand-dark underline">{s.phone}</a>}
                <VerificationBadge isVerified={s.isVerified} isDemo={s.isDemo} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

function Bubble({ role, children }) {
  const mine = role === 'user';
  return (
    <div className={cx('flex', mine ? 'justify-end' : 'justify-start')}>
      <div className={cx('max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-relaxed', mine ? 'rounded-br-md bg-brand text-white' : 'rounded-bl-md bg-white shadow-sm ring-1 ring-lilac')}>
        {children}
      </div>
    </div>
  );
}
