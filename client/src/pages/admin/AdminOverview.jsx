import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, Clock, Activity, CheckCircle2, Siren, AlertTriangle } from 'lucide-react';
import { api } from '../../api/client.js';
import { useI18n, formatDate } from '../../i18n/I18nProvider.jsx';
import { Card, Spinner, EmptyState } from '../../components/ui.jsx';

export default function AdminOverview() {
  const { t, lang } = useI18n();
  const [s, setS] = useState(null);
  useEffect(() => { api('/admin/stats').then(setS).catch(() => {}); }, []);
  if (!s) return <Spinner />;
  const tiles = [
    [FileText, 'totalReports', s.totals.total, '/admin/cases'], [Clock, 'pending', s.totals.pending, '/admin/cases?status=SUBMITTED'],
    [Activity, 'active', s.totals.active, '/admin/cases?status=IN_PROGRESS'], [CheckCircle2, 'completed', s.totals.completed, '/admin/cases?status=CLOSED'],
    [Siren, 'emergencyRequests', s.totals.emergencies, '/admin/emergencies'], [AlertTriangle, 'openEmergencies', s.totals.openEmergencies, '/admin/emergencies'],
  ];
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {tiles.map(([Icon, k, v, to]) => (
          <Link key={k} to={to} className="card p-4 hover:shadow-md">
            <div className="flex items-center justify-between"><p className="text-sm text-muted">{t(`admin.${k}`)}</p><Icon className={`h-5 w-5 ${k === 'openEmergencies' && v > 0 ? 'text-danger' : 'text-brand'}`} aria-hidden /></div>
            <p className="mt-2 text-3xl font-bold">{v}</p>
          </Link>
        ))}
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <h2 className="mb-4 font-bold">{t('admin.deptPerformance')}</h2>
          <div className="table-wrap">
            <table className="w-full text-sm">
              <thead className="text-left text-xs font-semibold uppercase tracking-wide text-muted"><tr className="border-b border-lilac/70"><th className="py-2 pr-4">{t('admin.byDepartment')}</th><th className="px-3 py-2 text-center">{t('admin.assigned')}</th><th className="px-3 py-2 text-center">{t('admin.active')}</th><th className="px-3 py-2 text-center">{t('admin.completed')}</th><th className="px-3 py-2 text-center">{t('admin.avgDays')}</th></tr></thead>
              <tbody className="divide-y divide-lilac">
                {['LEGAL', 'HEALTHCARE', 'PSYCHOLOGICAL'].map((d) => {
                  const x = s.departments[d] || {};
                  const pct = x.total ? Math.round((x.completed / x.total) * 100) : 0;
                  return (
                    <tr key={d}>
                      <td className="py-2.5 pr-4 font-medium">{t(`departments.${d}`)}<div className="mt-1 h-1.5 w-28 rounded-full bg-lilac"><div className="h-1.5 rounded-full bg-success" style={{ width: `${pct}%` }} /></div></td>
                      <td className="px-3 text-center tabular-nums">{x.total ?? 0}</td><td className="px-3 text-center tabular-nums">{x.active ?? 0}</td><td className="px-3 text-center tabular-nums">{x.completed ?? 0}</td><td className="px-3 text-center tabular-nums">{x.avgDaysToComplete ?? '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
        <Card>
          <h2 className="mb-4 font-bold">{t('admin.recentActivity')}</h2>
          {s.recent.length === 0 ? <EmptyState>{t('admin.noActivity')}</EmptyState> : (
            <ul className="space-y-2.5 text-sm">
              {s.recent.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center gap-2">
                  <code className="rounded bg-pale px-1.5 py-0.5 text-xs">{r.action}</code>
                  {r.entityType === 'incident' && <Link className="text-brand-dark underline" to={`/admin/cases/${r.entityId}`}>{t('common.view')}</Link>}
                  {r.context?.department && <span className="text-muted">{t(`departments.${r.context.department}`)}</span>}
                  <span className="ml-auto text-xs text-muted">{formatDate(r.createdAt, lang, true)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
