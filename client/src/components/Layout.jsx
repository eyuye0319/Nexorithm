import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Menu, X, LogOut, Siren, Globe, LayoutDashboard, EyeOff } from 'lucide-react';
import { useI18n, LANGUAGES } from '../i18n/I18nProvider.jsx';
import { useAuth, homePathFor } from '../context/AuthContext.jsx';
import { api } from '../api/client.js';
import { BrandMark } from './Logo.jsx';
import { NotificationBell } from './NotificationBell.jsx';
import { EmergencyFlow } from './EmergencyFlow.jsx';
import { KelelaWidget } from './KelelaWidget.jsx';
import { cx } from './ui.jsx';

/** Leaves immediately and replaces history entry so "Back" does not return here. */
export function quickExit() {
  try { sessionStorage.clear(); } catch { /* ignore */ }
  window.location.replace('https://www.google.com/search?q=weather');
}

export function LanguageSelect({ className }) {
  const { lang, setLang, t } = useI18n();
  const { user, setUser } = useAuth();
  const change = async (code) => {
    setLang(code);
    if (user) { try { const d = await api('/auth/me', { method: 'PATCH', body: { preferredLanguage: code } }); setUser(d.user); } catch { /* ignore */ } }
  };
  return (
    <span className={className ?? 'inline-flex'}>
      {/* The visible pill is sized to the current language; the real <select> sits invisibly on top of it. */}
      <label className="relative inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-lilac bg-white py-2 pl-3 pr-3.5 text-sm font-medium text-ink transition-colors focus-within:border-brand hover:border-lavender">
        <span className="sr-only">{t('nav.language')}</span>
        <Globe className="h-4 w-4 text-brand" aria-hidden />
        <span aria-hidden>{LANGUAGES.find((l) => l.code === lang)?.label}</span>
        <select value={lang} onChange={(e) => change(e.target.value)} className="absolute inset-0 cursor-pointer appearance-none opacity-0">
          {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
        </select>
      </label>
    </span>
  );
}

/** Safety shortcut: pressing Esc twice within a second leaves the site immediately. */
function useDoubleEscapeExit() {
  useEffect(() => {
    let last = 0;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      const now = Date.now();
      if (now - last < 1000) quickExit();
      last = now;
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

export function Layout() {
  const { t } = useI18n();
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [emergencyOpen, setEmergencyOpen] = useState(false);
  useDoubleEscapeExit();

  const links = [
    ['/report', t('nav.report')], ['/chat', t('nav.chat')], ['/support', t('nav.support')],
    ['/track', t('nav.track')], ['/about', t('nav.about')], ['/contact', t('nav.contact')],
  ];
  const linkCls = ({ isActive }) => cx('whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-medium transition-colors', isActive ? 'bg-lilac text-brand-darker' : 'text-ink/80 hover:bg-pale hover:text-brand-dark');
  const consoleLabel = user && (user.role === 'SURVIVOR' ? t('nav.dashboard') : user.role === 'SUPER_ADMIN' ? t('nav.admin') : t('nav.department'));

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[70] focus:rounded-lg focus:bg-white focus:px-3 focus:py-2">{t('nav.skipToContent')}</a>
      <header className="sticky top-0 z-30 border-b border-lilac/70 bg-white/85 backdrop-blur-md">
        <div className="container-page flex h-[72px] items-center gap-4">
          <Link to="/" className="shrink-0 rounded-xl focus-visible:outline-offset-4" aria-label="Kelela — home">
            <BrandMark />
          </Link>
          <nav className="mx-auto hidden items-center gap-1 lg:flex" aria-label="Main">
            {links.map(([to, label]) => <NavLink key={to} to={to} className={linkCls}>{label}</NavLink>)}
          </nav>
          <div className="ml-auto flex items-center gap-2 lg:ml-0">
            <LanguageSelect className="hidden md:inline-flex" />
            <button onClick={() => setEmergencyOpen(true)} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-danger px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-red-900/20 transition-colors hover:bg-red-800">
              <Siren className="h-4 w-4" aria-hidden /><span className="hidden sm:inline">{t('nav.emergency')}</span><span className="sm:hidden">SOS</span>
            </button>
            <button onClick={quickExit} title={`${t('nav.quickExitHint')} (Esc ×2)`} aria-label={t('nav.quickExitHint')}
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-ink/15 bg-white px-3 py-2 text-sm font-semibold text-ink/80 transition-colors hover:border-ink/40 hover:bg-pale">
              <EyeOff className="h-4 w-4" aria-hidden /><span className={user ? 'hidden 2xl:inline' : 'hidden xl:inline'}>{t('nav.quickExit')}</span>
            </button>
            {user && <NotificationBell />}
            {user ? (
              <div className="hidden items-center gap-1 md:flex">
                <Link to={homePathFor(user)} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-2 text-sm font-semibold text-brand-darker hover:bg-lilac">
                  <LayoutDashboard className="h-4 w-4" aria-hidden />{consoleLabel}
                </Link>
                <button onClick={async () => { await logout(); nav('/'); }} className="rounded-full p-2 text-muted hover:bg-pale" aria-label={t('nav.logout')} title={t('nav.logout')}><LogOut className="h-5 w-5" /></button>
              </div>
            ) : (
              <Link to="/login" className="hidden whitespace-nowrap rounded-full border border-brand/30 px-4 py-2 text-sm font-semibold text-brand-dark transition-colors hover:border-brand hover:bg-pale md:inline-flex">{t('nav.login')}</Link>
            )}
            <button className="rounded-full p-2 text-brand-darker hover:bg-lilac lg:hidden" onClick={() => setMenuOpen((o) => !o)} aria-expanded={menuOpen} aria-label={t('nav.menu')}>
              {menuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <div className="border-t border-lilac bg-white lg:hidden">
            <nav className="container-page flex flex-col gap-1 py-3" aria-label="Mobile">
              {links.map(([to, label]) => <NavLink key={to} to={to} className={linkCls} onClick={() => setMenuOpen(false)}>{label}</NavLink>)}
              <div className="my-2 border-t border-lilac" />
              {user ? (
                <>
                  <NavLink to={homePathFor(user)} className={linkCls} onClick={() => setMenuOpen(false)}>{consoleLabel}</NavLink>
                  <button className="rounded-full px-3.5 py-2 text-left text-sm font-medium hover:bg-pale" onClick={async () => { setMenuOpen(false); await logout(); nav('/'); }}>{t('nav.logout')}</button>
                </>
              ) : (
                <>
                  <NavLink to="/login" className={linkCls} onClick={() => setMenuOpen(false)}>{t('nav.login')}</NavLink>
                  <NavLink to="/register" className={linkCls} onClick={() => setMenuOpen(false)}>{t('nav.register')}</NavLink>
                </>
              )}
              <LanguageSelect className="mt-2 md:hidden" />
            </nav>
          </div>
        )}
      </header>
      <main id="main" className="flex-1"><Outlet context={{ openEmergency: () => setEmergencyOpen(true) }} /></main>
      <Footer />
      <KelelaWidget openEmergency={() => setEmergencyOpen(true)} />
      <EmergencyFlow open={emergencyOpen} onClose={() => setEmergencyOpen(false)} />
    </div>
  );
}

function Footer() {
  const { t } = useI18n();
  const links = [['/report', t('nav.report')], ['/chat', t('nav.chat')], ['/support', t('nav.support')], ['/track', t('nav.track')], ['/about', t('nav.about')], ['/contact', t('nav.contact')], ['/privacy', t('nav.privacy')]];
  return (
    <footer className="mt-20 border-t border-lilac bg-white">
      <div className="container-page grid gap-10 py-12 md:grid-cols-[1.4fr_1fr_1fr]">
        <div className="max-w-sm">
          <BrandMark size="sm" />
          <p className="mt-4 text-sm leading-relaxed text-muted">{t('home.footerAbout')}</p>
          <p className="mt-3 text-sm font-medium text-danger">{t('home.footerNotEmergency')}</p>
        </div>
        <nav className="grid grid-cols-2 content-start gap-x-6 gap-y-2.5 text-sm" aria-label="Footer">
          {links.map(([to, l]) => <Link key={to} to={to} className="text-muted transition-colors hover:text-brand-dark">{l}</Link>)}
        </nav>
        <div className="text-sm text-muted md:text-right">
          <p className="font-semibold text-brand-darker">{t('brand.tagline')}</p>
          <p className="mt-1">{t('brand.team')}</p>
        </div>
      </div>
      <div className="border-t border-lilac/70">
        <p className="container-page py-5 text-xs text-muted">{t('home.footerRights')}</p>
      </div>
    </footer>
  );
}
