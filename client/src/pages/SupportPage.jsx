import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Scale, Stethoscope, Brain, ShieldCheck, Building2, MapPin, Phone, Clock, Search, MessageSquare, Navigation, Loader2, X,
  HeartHandshake, Home, Siren, ArrowRight,
} from 'lucide-react';
import { api } from '../api/client.js';
import { useI18n } from '../i18n/I18nProvider.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useGeolocation } from '../hooks/useGeolocation.js';
import { Spinner, VerificationBadge, cx } from '../components/ui.jsx';
import { EmergencyContacts } from '../components/EmergencyFlow.jsx';

// Major cities, always offered in the city filter (a city appears even before a center there is listed).
const MAJOR_CITIES = ['Addis Ababa', 'Bahir Dar', 'Gondar', 'Dessie', 'Debre Birhan', 'Debre Markos', 'Woldia', 'Kombolcha', 'Mekelle',
  'Axum', 'Adigrat', 'Hawassa', 'Wolaita Sodo', 'Dilla', 'Arba Minch', 'Hosaena', 'Jimma', 'Nekemte', 'Ambo', 'Bishoftu',
  'Shashemene', 'Dire Dawa', 'Harar', 'Jijiga', 'Semera', 'Asosa', 'Gambela'];
const CATEGORIES = ['ONE_STOP', 'LEGAL', 'HEALTHCARE', 'PSYCHOLOGICAL', 'PROTECTION', 'SHELTER'];
const CAT_ICON = { ONE_STOP: HeartHandshake, LEGAL: Scale, HEALTHCARE: Stethoscope, PSYCHOLOGICAL: Brain, PROTECTION: ShieldCheck, SHELTER: Home, EMERGENCY: Siren };

export default function SupportPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const geo = useGeolocation();
  const [centers, setCenters] = useState(null);
  const [cities, setCities] = useState([]);
  const [filters, setFilters] = useState({ city: '', category: '', q: '' });

  const load = useCallback(() => {
    const p = new URLSearchParams();
    if (filters.city) p.set('city', filters.city);
    if (filters.category) p.set('category', filters.category);
    if (filters.q) p.set('q', filters.q);
    if (geo.coords) { p.set('lat', geo.coords.latitude); p.set('lng', geo.coords.longitude); }
    api(`/support/centers?${p}`).then((d) => setCenters(d.centers)).catch(() => setCenters([]));
  }, [filters, geo.coords]);
  useEffect(() => { const id = setTimeout(load, 200); return () => clearTimeout(id); }, [load]);
  useEffect(() => { api('/support/cities').then((d) => setCities(d.cities)).catch(() => {}); }, []);

  const kinds = [
    [Scale, 'legalTitle', 'legalText'], [Stethoscope, 'healthTitle', 'healthText'],
    [Brain, 'psychTitle', 'psychText'], [ShieldCheck, 'protectionTitle', 'protectionText'],
  ];
  const cityOptions = [...new Set([...MAJOR_CITIES, ...cities.map((c) => c.city)])].sort((a, b) => a.localeCompare(b));
  const setF = (k, v) => setFilters((f) => ({ ...f, [k]: v }));

  return (
    <div className="relative">
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[30rem] bg-[radial-gradient(50rem_22rem_at_85%_-10%,#E8D9FD_0%,transparent_65%)]" aria-hidden />
      <div className="container-page max-w-6xl py-10 sm:py-14">
        {/* Header */}
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{t('support.title')}</h1>

        {/* Kinds of support — one light strip */}
        <div className="mt-8 grid overflow-hidden rounded-3xl bg-white shadow-[0_20px_60px_-30px_rgba(78,47,134,0.25)] ring-1 ring-lilac/80 sm:grid-cols-2 lg:grid-cols-4">
          {kinds.map(([Icon, title, text], i) => (
            <div key={title} className={cx('flex gap-3.5 p-5', i > 0 && 'border-t border-lilac/70 sm:border-t-0', i % 2 === 1 && 'sm:border-l sm:border-lilac/70', i >= 2 && 'sm:border-t lg:border-t-0', i === 2 && 'lg:border-l lg:border-lilac/70')}>
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-lilac/70"><Icon className="h-5 w-5 text-brand" aria-hidden /></span>
              <div>
                <h2 className="font-bold leading-tight">{t(`support.${title}`)}</h2>
                <p className="mt-1 text-[13px] leading-snug text-muted">{t(`support.${text}`)}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Directory */}
        <section aria-labelledby="dir-h" className="mt-12">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id="dir-h" className="text-2xl font-bold">{t('support.directoryTitle')}</h2>
            {centers && <p className="text-sm text-muted">{t('support.count', { count: centers.length })}</p>}
          </div>

          {/* Search bar */}
          <div className="soft-form mt-4 grid gap-3 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-lilac/80 md:grid-cols-[1.4fr_1fr_1fr_auto]">
            <label className="relative">
              <span className="sr-only">{t('common.search')}</span>
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
              <input className="input pl-10" placeholder={t('support.searchPlaceholder')} value={filters.q} onChange={(e) => setF('q', e.target.value)} />
            </label>
            <select className="input" aria-label={t('support.city')} value={filters.city} onChange={(e) => setF('city', e.target.value)}>
              <option value="">{t('support.allCities')}</option>
              {cityOptions.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select className="input" aria-label={t('support.filterCategory')} value={filters.category} onChange={(e) => setF('category', e.target.value)}>
              <option value="">{t('support.allServices')}</option>
              {CATEGORIES.map((c) => <option key={c} value={c}>{t(`serviceCategory.${c}`)}</option>)}
            </select>
            {geo.status === 'granted' ? (
              <button type="button" onClick={geo.clear} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-50 px-4 text-sm font-semibold text-success-dark ring-1 ring-emerald-200 hover:bg-emerald-100">
                <Navigation className="h-4 w-4" aria-hidden />{t('support.nearestFirst')}<X className="h-3.5 w-3.5" aria-label={t('location.remove')} />
              </button>
            ) : (
              <button type="button" onClick={geo.request} disabled={geo.status === 'pending'} title={t('support.nearMeHint')}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-semibold text-white shadow-sm shadow-brand/20 hover:bg-brand-dark disabled:opacity-70">
                {geo.status === 'pending' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Navigation className="h-4 w-4" aria-hidden />}{t('support.nearMe')}
              </button>
            )}
          </div>
          {['denied', 'unavailable', 'unsupported'].includes(geo.status) && (
            <p className="mt-2 px-1 text-xs text-warning" role="alert">{t(geo.status === 'denied' ? 'location.denied' : geo.status === 'unsupported' ? 'location.notSupported' : 'location.unavailable')}</p>
          )}

          {/* Results */}
          <div className="mt-6">
            {centers === null ? <Spinner /> : centers.length === 0 ? (
              <div className="rounded-3xl bg-white p-8 text-center ring-1 ring-lilac/80">
                <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-lilac/70"><MapPin className="h-6 w-6 text-brand" aria-hidden /></span>
                <h3 className="mt-4 text-lg font-bold">{filters.city ? t('support.noCenterCity', { city: filters.city }) : t('common.noResults')}</h3>
                <p className="mx-auto mt-1.5 max-w-md text-sm text-muted">{t('support.noCenterHelp')}</p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  <Link to="/report" className="rounded-full bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark">{t('nav.report')}</Link>
                  <Link to="/chat" className="rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-brand-darker ring-1 ring-lavender hover:bg-pale">{t('nav.chat')}</Link>
                </div>
              </div>
            ) : (
              <div className="grid gap-5 md:grid-cols-2">
                {centers.map((c) => <CenterCard key={c.id} c={c} />)}
              </div>
            )}
          </div>
        </section>

        {/* Help now */}
        <div className="mt-12 grid gap-5 md:grid-cols-2">
          <section className="rounded-3xl bg-white p-6 ring-1 ring-lilac/80">
            <h2 className="flex items-center gap-2 text-lg font-bold"><Siren className="h-5 w-5 text-danger" aria-hidden />{t('support.emergencyTitle')}</h2>
            <div className="mt-2"><EmergencyContacts plain /></div>
          </section>
          <section className="flex flex-col rounded-3xl bg-lilac/40 p-6 ring-1 ring-lilac/80">
            <h2 className="flex items-center gap-2 text-lg font-bold"><MessageSquare className="h-5 w-5 text-brand" aria-hidden />{t('support.messageTitle')}</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">{t('support.messageText')}</p>
            <div className="mt-auto flex flex-wrap gap-2 pt-5">
              {user?.role === 'SURVIVOR' && <Link to="/dashboard" className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-semibold text-brand-darker ring-1 ring-lavender hover:bg-pale">{t('nav.dashboard')}</Link>}
              <Link to="/report" className="inline-flex items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark">{t('nav.report')}<ArrowRight className="h-4 w-4" aria-hidden /></Link>
              <Link to="/track" className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-semibold text-brand-darker ring-1 ring-lavender hover:bg-pale">{t('nav.track')}</Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function CenterCard({ c }) {
  const { t } = useI18n();
  // Demo placeholders ("to be verified") are noise for a survivor: show real details only.
  const address = !c.isDemo && c.address;
  const hours = !c.isDemo && c.hours;
  const directions = c.latitude != null && c.longitude != null && !c.isDemo
    ? `https://www.openstreetmap.org/?mlat=${c.latitude}&mlon=${c.longitude}#map=17/${c.latitude}/${c.longitude}` : null;
  return (
    <article className="flex flex-col rounded-3xl bg-white p-6 shadow-[0_16px_40px_-28px_rgba(78,47,134,0.35)] ring-1 ring-lilac/80 transition hover:ring-lavender">
      <div className="flex items-start gap-3.5">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-lilac/70"><Building2 className="h-5 w-5 text-brand" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <h3 className="font-bold leading-snug">{c.name}</h3>
          <p className="mt-0.5 flex items-center gap-1 text-sm text-muted"><MapPin className="h-3.5 w-3.5" aria-hidden />{[c.city, c.region !== c.city && c.region].filter(Boolean).join(', ')}
            {c.distanceKm != null && <span className="ml-1 font-semibold text-brand-dark">· {t('common.km', { km: c.distanceKm })}</span>}</p>
        </div>
        <VerificationBadge isVerified={c.isVerified} isDemo={c.isDemo} />
      </div>

      <div className="mt-4 space-y-2 text-sm">
        {address && <p className="flex gap-2 text-ink/80"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden />{address}</p>}
        <p className="flex gap-2 text-ink/80"><Phone className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden />
          {c.phone && c.isVerified ? <a className="font-semibold text-brand-dark hover:underline" href={`tel:${c.phone}`}>{c.phone}</a> : <span className="text-muted">{t('support.noPhone')}</span>}
        </p>
        {hours && <p className="flex gap-2 text-ink/80"><Clock className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden />{hours}</p>}
      </div>

      {c.services.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-1.5" aria-label={t('support.services')}>
          {c.services.map((s) => {
            const Icon = CAT_ICON[s.category] ?? HeartHandshake;
            return (
              <li key={s.id} title={s.description || s.name} className="inline-flex items-center gap-1.5 rounded-full bg-pale px-3 py-1 text-xs font-medium text-brand-darker ring-1 ring-lilac">
                <Icon className="h-3.5 w-3.5 text-brand" aria-hidden />{t(`serviceCategory.${s.category}`)}
              </li>
            );
          })}
        </ul>
      )}

      {directions && (
        <a href={directions} target="_blank" rel="noopener noreferrer" className="mt-5 inline-flex items-center gap-1.5 self-start text-sm font-semibold text-brand-dark hover:underline">
          <Navigation className="h-4 w-4" aria-hidden />{t('support.directions')}
        </a>
      )}
    </article>
  );
}
