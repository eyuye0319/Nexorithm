import { MapPin, Loader2, X } from 'lucide-react';
import { Alert, Button } from './ui.jsx';
import { useI18n } from '../i18n/I18nProvider.jsx';

/** Controlled by a useGeolocation() instance passed in as `geo`. */
export function LocationCapture({ geo, hint }) {
  const { t } = useI18n();
  return (
    <div className="space-y-2">
      {hint && <p className="text-sm text-muted">{hint}</p>}
      {geo.status === 'granted' ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-sm text-success-dark">
          <MapPin className="h-4 w-4" aria-hidden />
          <span>{t('location.shared', { m: geo.coords.accuracy })}</span>
          <button type="button" onClick={geo.clear} className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold hover:bg-emerald-100">
            <X className="h-3.5 w-3.5" aria-hidden />{t('location.remove')}
          </button>
        </div>
      ) : (
        <Button type="button" variant="outline" onClick={geo.request} disabled={geo.status === 'pending'}>
          {geo.status === 'pending' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <MapPin className="h-4 w-4" aria-hidden />}
          {geo.status === 'pending' ? t('location.sharing') : t('location.share')}
        </Button>
      )}
      {geo.status === 'denied' && <Alert tone="warning">{t('location.denied')}</Alert>}
      {geo.status === 'unavailable' && <Alert tone="warning">{t('location.unavailable')}</Alert>}
      {geo.status === 'unsupported' && <Alert tone="warning">{t('location.notSupported')}</Alert>}
    </div>
  );
}
