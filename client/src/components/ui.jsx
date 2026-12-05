import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Info, Loader2, X, Check } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider.jsx';

const cx = (...c) => c.filter(Boolean).join(' ');
export { cx };

const VARIANTS = {
  primary: 'bg-brand text-white hover:bg-brand-dark shadow-sm',
  secondary: 'bg-lilac text-brand-darker hover:bg-lavender',
  outline: 'border border-brand/40 text-brand-dark bg-white hover:bg-pale',
  ghost: 'text-brand-dark hover:bg-lilac/60',
  danger: 'bg-danger text-white hover:bg-red-800',
  success: 'bg-success-dark text-white hover:bg-emerald-800',
};
const SIZES = { sm: 'px-3 py-1.5 text-sm', md: 'px-4 py-2.5 text-sm', lg: 'px-6 py-3 text-base' };

export function Button({ variant = 'primary', size = 'md', loading, className, children, disabled, as: As = 'button', ...rest }) {
  return (
    <As
      className={cx('inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60', VARIANTS[variant], SIZES[size], className)}
      disabled={As === 'button' ? disabled || loading : undefined}
      {...rest}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </As>
  );
}

export function Card({ className, children, ...rest }) {
  return <div className={cx('card p-5 sm:p-6', className)} {...rest}>{children}</div>;
}

export function Field({ label, hint, error, optional, children, className }) {
  const id = useId();
  const { t } = useI18n();
  const child = typeof children === 'function' ? children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': `${id}-desc` }) : children;
  return (
    <div className={className}>
      {label && (
        <label htmlFor={id} className="label">
          {label}{optional && <span className="ml-1 font-normal text-muted">({t('common.optional')})</span>}
        </label>
      )}
      {child}
      <div id={`${id}-desc`}>
        {hint && !error && <p className="mt-1 text-xs text-muted">{hint}</p>}
        {error && <p className="mt-1 text-xs font-medium text-danger" role="alert">{error}</p>}
      </div>
    </div>
  );
}

export function Checkbox({ checked, onChange, label, hint, disabled, id: idProp }) {
  const gen = useId();
  const id = idProp || gen;
  return (
    <div className="flex items-start gap-3">
      <input id={id} type="checkbox" className="mt-1 h-4.5 w-4.5 shrink-0 accent-brand" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <label htmlFor={id} className="text-sm leading-relaxed">
        {label}
        {hint && <span className="mt-0.5 block text-xs text-muted">{hint}</span>}
      </label>
    </div>
  );
}

export function Badge({ tone = 'violet', children, className }) {
  const tones = {
    violet: 'bg-lilac text-brand-darker',
    green: 'bg-emerald-50 text-success-dark ring-1 ring-emerald-200',
    amber: 'bg-amber-50 text-warning ring-1 ring-amber-200',
    red: 'bg-red-50 text-danger ring-1 ring-red-200',
    gray: 'bg-gray-100 text-gray-700',
  };
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold', tones[tone], className)}>{children}</span>;
}

const STATUS_TONE = {
  COMPLETED: 'green', CLOSED: 'green', RESOLVED: 'green', ACTIVE: 'green',
  CANCELLED: 'gray', DISMISSED: 'gray', DEACTIVATED: 'gray',
  SUBMITTED: 'amber', REQUESTED: 'amber', OPEN: 'amber', SUSPENDED: 'red',
};
export function StatusBadge({ kind = 'incident', status }) {
  const { t } = useI18n();
  return <Badge tone={STATUS_TONE[status] || 'violet'}>{t(`status.${kind}.${status}`)}</Badge>;
}

export function VerificationBadge({ isVerified, isDemo }) {
  const { t } = useI18n();
  if (isDemo) return <Badge tone="amber">{t('common.demoData')}</Badge>;
  if (isVerified) return <Badge tone="green"><Check className="h-3 w-3" aria-hidden />{t('common.verified')}</Badge>;
  return <Badge tone="gray">{t('common.pendingVerification')}</Badge>;
}

export function Spinner({ label }) {
  const { t } = useI18n();
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-muted" role="status">
      <Loader2 className="h-5 w-5 animate-spin text-brand" aria-hidden />
      <span>{label || t('common.loading')}</span>
    </div>
  );
}

export function EmptyState({ icon: Icon = Info, children }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-lavender bg-pale/60 px-4 py-8 text-center text-sm text-muted">
      <Icon className="h-6 w-6 text-brand/70" aria-hidden />
      <div>{children}</div>
    </div>
  );
}

export function Alert({ tone = 'info', title, children, className }) {
  const map = {
    info: ['bg-lilac/60 border-lavender text-brand-darker', Info],
    success: ['bg-emerald-50 border-emerald-200 text-success-dark', CheckCircle2],
    warning: ['bg-amber-50 border-amber-200 text-warning', AlertTriangle],
    error: ['bg-red-50 border-red-200 text-danger', AlertTriangle],
  };
  const [cls, Icon] = map[tone];
  return (
    <div className={cx('flex gap-3 rounded-xl border p-3.5 text-sm', cls, className)} role={tone === 'error' ? 'alert' : 'status'}>
      <Icon className="mt-0.5 h-4.5 w-4.5 shrink-0" aria-hidden />
      <div className="min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        <div className={title ? 'mt-0.5' : ''}>{children}</div>
      </div>
    </div>
  );
}

/** Accessible modal dialog: focus moves in, Escape closes, focus returns on close. */
export function Modal({ open, onClose, title, children, footer, size = 'md', dismissible = true }) {
  const ref = useRef(null);
  const titleId = useId();
  const { t } = useI18n();
  useEffect(() => {
    if (!open) return undefined;
    const prev = document.activeElement;
    const el = ref.current;
    const first = el?.querySelector('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
    (first || el)?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape' && dismissible) onClose?.();
      if (e.key === 'Tab' && el) {
        const items = [...el.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])')];
        if (!items.length) return;
        const [f, l] = [items[0], items[items.length - 1]];
        if (e.shiftKey && document.activeElement === f) { e.preventDefault(); l.focus(); }
        else if (!e.shiftKey && document.activeElement === l) { e.preventDefault(); f.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; prev?.focus?.(); };
  }, [open, onClose, dismissible]);
  if (!open) return null;
  const widths = { sm: 'max-w-md', md: 'max-w-lg', lg: 'max-w-3xl', xl: 'max-w-5xl' };
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 p-0 sm:items-center sm:p-4" onMouseDown={(e) => { if (e.target === e.currentTarget && dismissible) onClose?.(); }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
        className={cx('max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white shadow-xl sm:rounded-2xl', widths[size])}>
        <div className="flex items-start justify-between gap-4 border-b border-lilac px-5 py-4">
          <h2 id={titleId} className="text-lg font-bold">{title}</h2>
          {dismissible && (
            <button onClick={onClose} className="rounded-lg p-1 text-muted hover:bg-pale" aria-label={t('common.close')}><X className="h-5 w-5" /></button>
          )}
        </div>
        <div className="px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-lilac px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

// ─── Toasts ───
const ToastContext = createContext(() => {});
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((message, tone = 'success') => {
    const id = Math.random().toString(36).slice(2);
    setItems((x) => [...x, { id, message, tone }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 4500);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-4 left-1/2 z-[60] flex w-[min(92vw,420px)] -translate-x-1/2 flex-col gap-2" aria-live="polite">
        {items.map((i) => (
          <div key={i.id} className={cx('pointer-events-auto rounded-xl px-4 py-3 text-sm font-medium text-white shadow-lg', i.tone === 'error' ? 'bg-danger' : i.tone === 'info' ? 'bg-brand-darker' : 'bg-success-dark')}>
            {i.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
export const useToast = () => useContext(ToastContext);

/** Horizontal step tracker used for department progress. */
export function StepTracker({ steps, current, labelFor }) {
  const idx = steps.indexOf(current);
  return (
    <ol className="flex w-full items-center gap-1.5" aria-label="progress">
      {steps.map((s, i) => {
        const done = i < idx || (i === idx && s === 'COMPLETED');
        const active = i === idx && s !== 'COMPLETED';
        return (
          <li key={s} className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center" aria-current={active ? 'step' : undefined}>
            <span className={cx('h-2 w-full rounded-full', done ? 'bg-success' : active ? 'bg-brand' : 'bg-lilac')} />
            <span className={cx('truncate text-[11px] leading-tight', active ? 'font-semibold text-brand-darker' : done ? 'text-success-dark' : 'text-muted')}>{labelFor(s)}</span>
          </li>
        );
      })}
    </ol>
  );
}

export const DEPT_STEPS = {
  LEGAL: ['REQUESTED', 'UNDER_REVIEW', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED'],
  HEALTHCARE: ['REQUESTED', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED'],
  PSYCHOLOGICAL: ['REQUESTED', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED'],
};

export function PageHeader({ title, intro, actions }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
        {intro && <p className="mt-1.5 max-w-2xl text-muted">{intro}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function useApiErrorMessage() {
  const { t } = useI18n();
  return (err) => {
    if (!err) return '';
    if (err.code === 'network_error') return t('common.networkError');
    const specific = t(`auth.${err.code}`);
    if (specific !== `auth.${err.code}`) return specific;
    return err.message || t('common.error');
  };
}
