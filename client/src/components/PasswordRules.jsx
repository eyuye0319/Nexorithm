// Live checklist for the strong-password policy. The server enforces the same rules
// (server/src/routes/auth.js); this only helps the user see what is missing.
import { Check, Circle } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider.jsx';

export const PASSWORD_RULES = [
  ['pwLength', (v) => v.length >= 12],
  ['pwLower', (v) => /[a-z]/.test(v)],
  ['pwUpper', (v) => /[A-Z]/.test(v)],
  ['pwNumber', (v) => /[0-9]/.test(v)],
  ['pwSpecial', (v) => /[^A-Za-z0-9\s]/.test(v)],
  ['pwNoSpace', (v) => v.length > 0 && !/\s/.test(v)],
];

export const isStrongPassword = (v = '') => v.length <= 128 && PASSWORD_RULES.every(([, ok]) => ok(v));

export function PasswordRules({ value = '' }) {
  const { t } = useI18n();
  return (
    <ul className="grid gap-1.5 text-xs sm:grid-cols-2" aria-live="polite">
      {PASSWORD_RULES.map(([k, ok]) => {
        const met = ok(value);
        return (
          <li key={k} className={`flex items-center gap-1.5 ${met ? 'text-success' : 'text-muted'}`}>
            {met ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Circle className="h-3 w-3" aria-hidden />}
            <span>{t(`auth.${k}`)}</span>
            <span className="sr-only">{met ? '✓' : '✗'}</span>
          </li>
        );
      })}
    </ul>
  );
}
