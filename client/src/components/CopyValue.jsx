import { useState } from 'react';
import { Copy, Check } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider.jsx';

export function CopyValue({ label, value }) {
  const { t } = useI18n();
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setDone(true); setTimeout(() => setDone(false), 2000); } catch { /* ignore */ }
  };
  return (
    <div className="rounded-xl border border-lavender bg-pale p-3">
      <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
      <div className="mt-1 flex items-center justify-between gap-2">
        <code className="break-all font-mono text-lg font-bold text-brand-darker">{value}</code>
        <button type="button" onClick={copy} className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-brand-dark hover:bg-lilac">
          {done ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
          {done ? t('common.copied') : t('common.copy')}
        </button>
      </div>
    </div>
  );
}
