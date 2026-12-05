// Generic secure message thread (polls every 15 s while visible).
import { useCallback, useEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { useI18n, formatDate } from '../i18n/I18nProvider.jsx';
import { Button, EmptyState, Alert, Checkbox, cx, useApiErrorMessage } from './ui.jsx';

export function MessageThread({ load, send, placeholder, roleLabel, allowInfoRequest = false, infoRequestLabel, pollMs = 15000 }) {
  const { t, lang } = useI18n();
  const errMsg = useApiErrorMessage();
  const [messages, setMessages] = useState(null);
  const [body, setBody] = useState('');
  const [infoReq, setInfoReq] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef(null);

  const refresh = useCallback(async () => {
    try { setMessages(await load()); } catch (e) { setError(errMsg(e)); }
  }, [load]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    refresh();
    const id = setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, pollMs);
    return () => clearInterval(id);
  }, [refresh, pollMs]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'nearest' }); }, [messages?.length]);

  const submit = async (e) => {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true); setError('');
    try {
      await send(body.trim(), infoReq);
      setBody(''); setInfoReq(false);
      await refresh();
    } catch (er) { setError(errMsg(er)); } finally { setBusy(false); }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="max-h-96 space-y-2 overflow-y-auto rounded-xl bg-pale p-3" aria-live="polite">
        {messages === null ? <p className="text-sm text-muted">{t('common.loading')}</p> :
          messages.length === 0 ? <EmptyState>{t('track.noMessages')}</EmptyState> :
          messages.map((m) => (
            <div key={m.id} className={cx('flex', m.mine ? 'justify-end' : 'justify-start')}>
              <div className={cx('max-w-[85%] rounded-2xl px-3.5 py-2 text-sm', m.mine ? 'bg-brand text-white' : 'bg-white ring-1 ring-lilac')}>
                {m.isInfoRequest && <p className={cx('mb-1 text-xs font-semibold', m.mine ? 'text-lavender' : 'text-warning')}>{t('track.infoRequest')}</p>}
                <p className="whitespace-pre-wrap break-words">{m.body}</p>
                <p className={cx('mt-1 text-[11px]', m.mine ? 'text-lavender' : 'text-muted')}>
                  {roleLabel ? roleLabel(m) : ''} · {formatDate(m.createdAt, lang, true)}
                </p>
              </div>
            </div>
          ))}
        <div ref={endRef} />
      </div>
      {error && <Alert tone="error">{error}</Alert>}
      <form onSubmit={submit} className="space-y-2">
        <div className="flex gap-2">
          <textarea className="input min-h-12 flex-1" rows={2} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} placeholder={placeholder || t('track.messagePlaceholder')} aria-label={placeholder || t('track.messagePlaceholder')} />
          <Button type="submit" loading={busy} className="self-end" aria-label={t('common.send')}><Send className="h-4 w-4" aria-hidden /><span className="hidden sm:inline">{t('common.send')}</span></Button>
        </div>
        {allowInfoRequest && <Checkbox checked={infoReq} onChange={setInfoReq} label={infoRequestLabel} />}
      </form>
    </div>
  );
}
