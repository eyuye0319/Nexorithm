// Lightweight i18n: JSON resource files per language, lazy-loaded, English fallback, {{param}} interpolation.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import en from './locales/en.json';

export const LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'am', label: 'አማርኛ' },
  { code: 'om', label: 'Afaan Oromoo' },
  { code: 'ti', label: 'ትግርኛ' },
];
const loaders = import.meta.glob('./locales/*.json');
const STORAGE_KEY = 'safeher.lang';

const I18nContext = createContext(null);

function lookup(obj, key) {
  return key.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), obj);
}

function initialLanguage() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (LANGUAGES.some((l) => l.code === saved)) return saved;
  const nav = (navigator.language || 'en').slice(0, 2);
  return LANGUAGES.some((l) => l.code === nav) ? nav : 'en';
}

export function I18nProvider({ children }) {
  const [lang, setLangState] = useState(initialLanguage);
  const [dict, setDict] = useState(lang === 'en' ? en : null);

  useEffect(() => {
    let cancelled = false;
    document.documentElement.lang = lang;
    if (lang === 'en') { setDict(en); return; }
    const load = loaders[`./locales/${lang}.json`];
    if (!load) { setDict(en); return; }
    load().then((m) => { if (!cancelled) setDict(m.default); }).catch(() => setDict(en));
    return () => { cancelled = true; };
  }, [lang]);

  const setLang = useCallback((code) => {
    localStorage.setItem(STORAGE_KEY, code);
    setLangState(code);
  }, []);

  const t = useCallback((key, params) => {
    let s = lookup(dict || en, key);
    if (typeof s !== 'string') s = lookup(en, key);
    if (typeof s !== 'string') return key;
    if (params) s = s.replace(/\{\{(\w+)\}\}/g, (_, p) => (params[p] ?? ''));
    return s;
  }, [dict]);

  const value = useMemo(() => ({ lang, setLang, t, ready: Boolean(dict) }), [lang, setLang, t, dict]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}

export function formatDate(value, lang, withTime = false) {
  if (!value) return '';
  const locale = { en: 'en-GB', am: 'am-ET', om: 'om-ET', ti: 'ti-ET' }[lang] || 'en-GB';
  const opts = withTime ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' };
  try { return new Intl.DateTimeFormat(locale, opts).format(new Date(value)); }
  catch { return new Intl.DateTimeFormat('en-GB', opts).format(new Date(value)); }
}
