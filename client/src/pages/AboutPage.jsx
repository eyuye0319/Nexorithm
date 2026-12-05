import { Link } from 'react-router-dom';
import {
  FileText, MessageCircleHeart, HeartHandshake, Search, Lock, UserCheck, BadgeCheck, Languages, ArrowRight, Scale, Stethoscope, Brain,
} from 'lucide-react';
import { Logo } from '../components/Logo.jsx';
import { useI18n } from '../i18n/I18nProvider.jsx';

export default function AboutPage() {
  const { t } = useI18n();
  const what = [[FileText, 'what1', '/report'], [MessageCircleHeart, 'what2', '/chat'], [HeartHandshake, 'what3', '/support'], [Search, 'what4', '/track']];
  const values = [[Lock, 'value1'], [UserCheck, 'value2'], [BadgeCheck, 'value3'], [Languages, 'value4']];

  return (
    <div className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(55rem_28rem_at_80%_-5%,#E8D9FD_0%,transparent_60%),radial-gradient(35rem_22rem_at_0%_40%,#F1E8FE_0%,transparent_60%)]" aria-hidden />

      {/* Hero */}
      <section className="container-page max-w-6xl pb-6 pt-14 sm:pt-20">
        <div className="grid items-center gap-12 lg:grid-cols-[1.2fr_1fr]">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full bg-white/80 px-3.5 py-1.5 text-xs font-semibold text-brand-dark ring-1 ring-lavender">{t('about.badge')}</p>
            <h1 className="mt-6 text-4xl font-extrabold leading-[1.1] tracking-tight sm:text-5xl">
              <span className="bg-gradient-to-br from-ink via-brand-darker to-brand bg-clip-text text-transparent">{t('about.title')}</span>
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted">{t('about.lead')}</p>
          </div>
          {/* Name meaning */}
          <div className="relative mx-auto w-full max-w-sm">
            <div className="absolute -inset-6 rounded-[2.5rem] bg-gradient-to-br from-lavender/70 via-lilac to-white blur-2xl" aria-hidden />
            <div className="relative rounded-[2rem] bg-white p-8 text-center shadow-2xl shadow-brand-darker/15 ring-1 ring-lilac">
              <Logo className="mx-auto h-20 w-20" />
              <p className="mt-6 text-5xl font-extrabold tracking-tight text-brand-darker">ከለላ</p>
              <p className="mt-1 text-sm font-semibold uppercase tracking-[0.25em] text-brand">Kelela</p>
              <p className="mt-4 text-muted">{t('about.meaning')}</p>
            </div>
          </div>
        </div>
      </section>

      {/* Mission */}
      <section className="container-page max-w-6xl py-14">
        <div className="rounded-[2rem] bg-gradient-to-br from-lilac/70 via-pale to-white px-8 py-12 text-center ring-1 ring-lilac/80 sm:px-16">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-brand">{t('about.missionLabel')}</p>
          <p className="mx-auto mt-4 max-w-3xl text-2xl font-bold leading-snug text-ink sm:text-3xl">{t('about.mission')}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3 text-sm">
            {[[Scale, 'departments.LEGAL'], [Stethoscope, 'departments.HEALTHCARE'], [Brain, 'departments.PSYCHOLOGICAL']].map(([Icon, k]) => (
              <span key={k} className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 font-medium text-brand-darker ring-1 ring-lavender/70"><Icon className="h-4 w-4 text-brand" aria-hidden />{t(k)}</span>
            ))}
          </div>
        </div>
      </section>

      {/* What Kelela does */}
      <section className="container-page max-w-6xl py-6">
        <h2 className="text-center text-3xl font-bold">{t('about.whatTitle')}</h2>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {what.map(([Icon, k, to]) => (
            <Link key={k} to={to} className="group rounded-3xl bg-white p-6 ring-1 ring-lilac/80 shadow-[0_16px_40px_-28px_rgba(78,47,134,0.35)] transition hover:-translate-y-1 hover:ring-lavender">
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-lilac to-lavender/60"><Icon className="h-6 w-6 text-brand-darker" aria-hidden /></span>
              <h3 className="mt-5 text-lg font-bold">{t(`about.${k}Title`)}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{t(`about.${k}Text`)}</p>
              <ArrowRight className="mt-4 h-4 w-4 text-brand transition-transform group-hover:translate-x-1" aria-hidden />
            </Link>
          ))}
        </div>
      </section>

      {/* Values */}
      <section className="container-page max-w-6xl py-16">
        <h2 className="text-center text-3xl font-bold">{t('about.valuesTitle')}</h2>
        <div className="mt-10 grid gap-x-10 gap-y-8 md:grid-cols-2">
          {values.map(([Icon, k]) => (
            <div key={k} className="flex gap-4">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white ring-1 ring-lilac"><Icon className="h-5 w-5 text-brand" aria-hidden /></span>
              <div>
                <h3 className="font-bold">{t(`about.${k}Title`)}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted">{t(`about.${k}Text`)}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Closing */}
      <section className="container-page max-w-6xl pb-6">
        <div className="flex flex-col items-center justify-between gap-6 rounded-[2rem] bg-white p-8 ring-1 ring-lilac/80 sm:p-10 md:flex-row">
          <div>
            <p className="text-2xl font-bold">{t('brand.tagline')}</p>
            <p className="mt-1 text-muted">{t('brand.team')}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link to="/report" className="inline-flex items-center gap-2 rounded-full bg-brand px-6 py-3 font-semibold text-white shadow-lg shadow-brand/25 transition hover:-translate-y-0.5 hover:bg-brand-dark"><FileText className="h-5 w-5" aria-hidden />{t('home.ctaReport')}</Link>
            <Link to="/chat" className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3 font-semibold text-brand-dark ring-1 ring-lavender transition hover:-translate-y-0.5"><MessageCircleHeart className="h-5 w-5" aria-hidden />{t('home.ctaChat')}</Link>
          </div>
        </div>
      </section>
    </div>
  );
}
