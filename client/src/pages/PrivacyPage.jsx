import { useI18n } from '../i18n/I18nProvider.jsx';
import { Card, PageHeader } from '../components/ui.jsx';

export default function PrivacyPage() {
  const { t } = useI18n();
  return (
    <div className="container-page max-w-3xl py-10">
      <PageHeader title={t('privacyPage.title')} />
      <Card className="space-y-4 leading-relaxed">
        {[1, 2, 3, 4, 5, 6, 7].map((n) => <p key={n} className={n === 1 ? 'font-semibold' : ''}>{t(`privacyPage.p${n}`)}</p>)}
      </Card>
    </div>
  );
}
