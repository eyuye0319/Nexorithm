import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldCheck, MessageCircleHeart, FileText, HeartHandshake, Search, Lock, EyeOff, UserCheck, MapPinOff, Keyboard, ArrowRight,
} from 'lucide-react';
import { Logo } from '../components/Logo.jsx';
import { useI18n } from '../i18n/I18nProvider.jsx';
import { LanguageSelect } from '../components/Layout.jsx';

export default function HomePage() {
  const { t } = useI18n();
  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60rem_30rem_at_85%_-10%,#E8D9FD_0%,transparent_60%),radial-gradient(40rem_25rem_at_0%_100%,#F1E8FE_0%,transparent_60%)]" aria-hidden="true" />
        <div className="container-page grid items-center gap-12 py-14 md:py-20 lg:grid-cols-[1fr_1.15fr]">
          <div>
            <h1 className="text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl lg:text-[3.6rem]">
              <span className="bg-gradient-to-br from-ink via-brand-darker to-brand bg-clip-text text-transparent">{t('home.heroTitle')}</span>
            </h1>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-muted">{t('home.heroShort')}</p>
            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <Link to="/report" className="inline-flex items-center justify-center gap-2 rounded-full bg-brand px-7 py-3.5 font-semibold text-white shadow-lg shadow-brand/25 transition hover:-translate-y-0.5 hover:bg-brand-dark">
                <FileText className="h-5 w-5" aria-hidden />{t('home.ctaReport')}
              </Link>
              <Link to="/chat" className="inline-flex items-center justify-center gap-2 rounded-full border border-lavender bg-white px-7 py-3.5 font-semibold text-brand-dark transition hover:-translate-y-0.5 hover:border-brand/50">
                <MessageCircleHeart className="h-5 w-5" aria-hidden />{t('home.ctaChat')}
              </Link>
            </div>
            <div className="mt-6 md:hidden"><LanguageSelect /></div>
          </div>
          <HeroImage />
        </div>
      </section>

      {/* Services */}
      <section className="container-page py-16" aria-labelledby="services-h">
        <h2 id="services-h" className="text-center text-3xl font-bold">{t('home.servicesTitle')}</h2>
        <p className="mx-auto mt-2 max-w-2xl text-center text-muted">{t('home.servicesIntro')}</p>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            [FileText, 'svcReport', '/report'], [MessageCircleHeart, 'svcAi', '/chat'],
            [HeartHandshake, 'svcSupport', '/support'], [Search, 'svcTrack', '/track'],
          ].map(([Icon, k, to]) => (
            <Link key={k} to={to} className="card group p-6 transition-shadow hover:shadow-md">
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-lilac"><Icon className="h-6 w-6 text-brand" aria-hidden /></span>
              <h3 className="mt-4 text-lg font-bold">{t(`home.${k}Title`)}</h3>
              <p className="mt-1.5 text-sm text-muted">{t(`home.${k}Text`)}</p>
              <ArrowRight className="mt-4 h-4 w-4 text-brand transition-transform group-hover:translate-x-1" aria-hidden />
            </Link>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="bg-white py-16" aria-labelledby="how-h">
        <div className="container-page">
          <h2 id="how-h" className="text-center text-3xl font-bold">{t('home.howTitle')}</h2>
          <ol className="mt-10 grid gap-6 md:grid-cols-4">
            {[1, 2, 3, 4].map((n) => (
              <li key={n} className="relative rounded-2xl bg-pale p-6">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-brand text-lg font-bold text-white">{n}</span>
                <h3 className="mt-4 font-bold">{t(`home.how${n}Title`)}</h3>
                <p className="mt-1.5 text-sm text-muted">{t(`home.how${n}Text`)}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Privacy */}
      <section className="container-page py-16" aria-labelledby="privacy-h">
        <div className="grid gap-8 rounded-[2rem] bg-gradient-to-br from-lilac/70 via-pale to-white p-8 text-ink ring-1 ring-lilac/80 md:grid-cols-[1fr_1.3fr] md:p-12">
          <div>
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-white ring-1 ring-lavender/70"><Lock className="h-6 w-6 text-brand" aria-hidden /></span>
            <h2 id="privacy-h" className="mt-5 text-3xl font-bold text-ink">{t('home.privacyTitle')}</h2>
            <p className="mt-4 text-sm leading-relaxed text-muted">{t('home.privacyHonest')}</p>
            <Link to="/privacy" className="mt-5 inline-flex items-center gap-1 text-sm font-semibold text-brand-dark hover:underline">{t('nav.privacy')}<ArrowRight className="h-4 w-4" aria-hidden /></Link>
          </div>
          <ul className="space-y-3">
            {[[EyeOff, 'privacy1'], [UserCheck, 'privacy2'], [Lock, 'privacy3'], [MapPinOff, 'privacy4'], [Keyboard, 'privacy5']].map(([Icon, k]) => (
              <li key={k} className="flex gap-3 rounded-2xl bg-white/80 p-3.5 ring-1 ring-lilac/70"><Icon className="mt-0.5 h-5 w-5 shrink-0 text-brand" aria-hidden /><span className="text-ink/90">{t(`home.${k}`)}</span></li>
            ))}
          </ul>
        </div>
      </section>

    </>
  );
}

/** Hero photo: /images/hero.jpg (licensed photo placed in client/public/images). Falls back to a branded panel. */
function HeroImage() {
  const { t } = useI18n();
  const [failed, setFailed] = useState(false);
  return (
    <div className="relative mx-auto w-full max-w-md lg:max-w-none">
      <div className="absolute -inset-4 rounded-[2.75rem] bg-gradient-to-br from-lavender/40 via-lilac/40 to-transparent blur-2xl" aria-hidden />
      <div className="relative aspect-[3/2] overflow-hidden rounded-[2.25rem] shadow-xl shadow-brand-darker/10 ring-1 ring-lilac/80">
        {!failed ? (
          <img src="/images/hero.jpg" alt={t('home.heroImageAlt')} onError={() => setFailed(true)} className="h-full w-full object-cover object-[50%_40%] saturate-[.7] brightness-[1.02] contrast-[.95]" loading="eager" />
        ) : (
          <div className="grid h-full w-full place-items-center bg-gradient-to-br from-lilac via-pale to-white">
            <Logo className="h-28 w-28 opacity-90" />
          </div>
        )}
        {!failed && <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-pale/35 via-lilac/15 to-lavender/30" aria-hidden />}
      </div>
      <div className="absolute -bottom-5 left-6 flex items-center gap-2.5 rounded-2xl bg-white/95 px-4 py-3 shadow-xl shadow-brand-darker/10 ring-1 ring-lilac backdrop-blur sm:left-8">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-50"><ShieldCheck className="h-5 w-5 text-success-dark" aria-hidden /></span>
        <span className="text-sm font-semibold">{t('home.mockSecure')}</span>
      </div>
    </div>
  );
}
