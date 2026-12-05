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
  const nearest = geo.status === 'granted' && centers?.[0]?.distanceKm != null ? centers[0] : null;
  // The full list is not shown by default: near-me shows the nearest one or two, a search or city filter shows matches.
  const filtering = Boolean(filters.city || filters.category || filters.q);
  const shown = !centers ? [] : nearest
    ? centers.filter((c) => c !== nearest && c.distanceKm != null).slice(0, 1)
    : filtering ? centers : [];
  const idle = !nearest && !filtering;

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
            {centers && filtering && <p className="text-sm text-muted">{t('support.count', { count: centers.length })}</p>}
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
            {idle ? (
              <p className="flex items-center justify-center gap-2 rounded-3xl bg-white/70 px-6 py-6 text-center text-sm text-muted ring-1 ring-lilac/70">
                <Navigation className="h-4 w-4 text-brand" aria-hidden />{t('support.pressNearMe')}
              </p>
            ) : centers === null ? <Spinner /> : centers.length === 0 ? (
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
              <div className="space-y-4">
                {nearest && <NearestCard c={nearest} />}
                {shown.length > 0 && (
                  <ul className="divide-y divide-lilac/70 overflow-hidden rounded-3xl bg-white ring-1 ring-lilac/80">
                    {shown.map((c) => <CenterRow key={c.id} c={c} />)}
                  </ul>
                )}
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

const directionsUrl = (c) => (c.latitude != null && c.longitude != null && !c.isDemo
  ? `https://www.openstreetmap.org/?mlat=${c.latitude}&mlon=${c.longitude}#map=17/${c.latitude}/${c.longitude}` : null);
const placeOf = (c) => [c.city, c.region !== c.city && c.region].filter(Boolean).join(', ');

/** Highlighted card shown after "Show centers near me". */
function NearestCard({ c }) {
  const { t } = useI18n();
  const directions = directionsUrl(c);
  return (
    <article className="flex flex-col gap-4 rounded-3xl bg-gradient-to-br from-lilac/70 via-pale to-white p-6 ring-1 ring-lavender sm:flex-row sm:items-center">
      <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white ring-1 ring-lavender/70"><Navigation className="h-6 w-6 text-brand" aria-hidden /></span>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold uppercase tracking-[0.15em] text-brand">{t('support.nearestToYou')}</p>
        <h3 className="mt-1 text-xl font-bold leading-snug">{c.name}</h3>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-muted"><MapPin className="h-3.5 w-3.5" aria-hidden />{placeOf(c)}
          {c.distanceKm != null && <span className="font-semibold text-brand-dark">· {t('common.km', { km: c.distanceKm })}</span>}</p>
        {c.phone && c.isVerified && <a className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-dark hover:underline" href={`tel:${c.phone}`}><Phone className="h-4 w-4" aria-hidden />{c.phone}</a>}
      </div>
      <div className="flex items-center gap-3">
        <VerificationBadge isVerified={c.isVerified} isDemo={c.isDemo} />
        {directions && (
          <a href={directions} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-full bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark">
            <Navigation className="h-4 w-4" aria-hidden />{t('support.directions')}
          </a>
        )}
      </div>
    </article>
  );
}

/** One compact row per center. */
function CenterRow({ c }) {
  const { t } = useI18n();
  const directions = directionsUrl(c);
  return (
    <li className="flex items-center gap-4 px-5 py-4">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-lilac/70"><Building2 className="h-5 w-5 text-brand" aria-hidden /></span>
      <div className="min-w-0 flex-1">
        <h3 className="font-semibold leading-snug">{c.name}</h3>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-sm text-muted"><MapPin className="h-3.5 w-3.5" aria-hidden />{placeOf(c)}
          {c.distanceKm != null && <span className="font-semibold text-brand-dark">· {t('common.km', { km: c.distanceKm })}</span>}
          {c.phone && c.isVerified && <a className="ml-2 font-semibold text-brand-dark hover:underline" href={`tel:${c.phone}`}>{c.phone}</a>}</p>
      </div>
      <span className="hidden sm:block"><VerificationBadge isVerified={c.isVerified} isDemo={c.isDemo} /></span>
      {directions ? (
        <a href={directions} target="_blank" rel="noopener noreferrer" aria-label={`${t('support.directions')}: ${c.name}`} title={t('support.directions')}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-brand-dark ring-1 ring-lavender hover:bg-pale"><Navigation className="h-4 w-4" aria-hidden /></a>
      ) : <span className="h-10 w-10 shrink-0" aria-hidden />}
    </li>
  );
}
