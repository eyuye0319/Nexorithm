// Survivor-facing case progress: overall status + separate tracker per requested department.
import { Scale, Stethoscope, Brain } from 'lucide-react';
import { useI18n, formatDate } from '../i18n/I18nProvider.jsx';
import { Card, StatusBadge, StepTracker, DEPT_STEPS } from './ui.jsx';

const ICONS = { LEGAL: Scale, HEALTHCARE: Stethoscope, PSYCHOLOGICAL: Brain };

export function CaseProgress({ report, compact = false }) {
  const { t, lang } = useI18n();
  const depts = ['LEGAL', 'HEALTHCARE', 'PSYCHOLOGICAL'].filter((d) => report.needs[d]);
  return (
    <Card className={compact ? 'p-4' : ''}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold">{t('track.reportStatus')}</h2>
        <StatusBadge status={report.status} />
      </div>
      <h3 className="mb-3 mt-5 text-sm font-semibold text-muted">{t('track.departmentProgress')}</h3>
      {depts.length === 0 && <p className="text-sm text-muted">{t('track.noDepartments')}</p>}
      <div className="space-y-4">
        {depts.map((d) => {
          const a = report.departments.find((x) => x.department === d);
          const Icon = ICONS[d];
          return (
            <div key={d}>
              <p className="mb-2 flex items-center gap-2 text-sm font-semibold"><Icon className="h-4 w-4 text-brand" aria-hidden />{t(`departments.${d}`)}</p>
              <StepTracker steps={DEPT_STEPS[d]} current={a?.status || 'REQUESTED'} labelFor={(s) => t(`status.assignment.${s}`)} />
            </div>
          );
        })}
      </div>
      {!compact && report.timeline?.length > 0 && (
        <>
          <h3 className="mb-2 mt-6 text-sm font-semibold text-muted">{t('track.timeline')}</h3>
          <ol className="space-y-2 border-l border-lavender pl-4 text-sm">
            {report.timeline.map((e, i) => (
              <li key={i}>
                <span className="font-medium">{e.department ? `${t(`departments.${e.department}`)}: ${t(`status.assignment.${e.toStatus}`)}` : t(`status.incident.${e.toStatus}`)}</span>
                <span className="ml-2 text-xs text-muted">{formatDate(e.createdAt, lang, true)}</span>
              </li>
            ))}
          </ol>
        </>
      )}
    </Card>
  );
}
