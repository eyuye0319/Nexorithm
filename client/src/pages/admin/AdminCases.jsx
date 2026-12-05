import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Paperclip, Siren } from 'lucide-react';
import { api } from '../../api/client.js';
import { useI18n, formatDate } from '../../i18n/I18nProvider.jsx';
import { Badge, Button, Card, EmptyState, Spinner, StatusBadge } from '../../components/ui.jsx';

export default function AdminCases() {
  const { t, lang } = useI18n();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const status = params.get('status') || '';
  const type = params.get('type') || '';
  const q = params.get('q') || '';
  const page = Number(params.get('page') || 1);
  useEffect(() => {
    const p = new URLSearchParams({ page });
    if (status) p.set('status', status);
    if (type) p.set('type', type);
    if (q) p.set('q', q);
    setData(null);
    api(`/admin/cases?${p}`).then(setData).catch(() => setData({ items: [], total: 0, pageSize: 20 }));
  }, [status, type, q, page]);
  const update = (k, v) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); p.delete('page'); setParams(p); };

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold">{t('admin.cases')}</h2>
      <Card className="grid gap-3 p-4 sm:grid-cols-3">
        <select className="input" aria-label={t('admin.filterStatus')} value={status} onChange={(e) => update('status', e.target.value)}>
          <option value="">{t('admin.filterStatus')}: {t('common.all')}</option>
          {['SUBMITTED', 'RECEIVED', 'UNDER_REVIEW', 'IN_PROGRESS', 'CLOSED'].map((s) => <option key={s} value={s}>{t(`status.incident.${s}`)}</option>)}
        </select>
        <select className="input" aria-label={t('admin.filterType')} value={type} onChange={(e) => update('type', e.target.value)}>
          <option value="">{t('admin.filterType')}: {t('common.all')}</option>
          <option value="ONLINE">{t('incidentType.ONLINE')}</option><option value="PHYSICAL">{t('incidentType.PHYSICAL')}</option>
        </select>
        <input className="input" placeholder={t('admin.searchRef')} defaultValue={q} onKeyDown={(e) => e.key === 'Enter' && update('q', e.target.value)} />
      </Card>
      {!data ? <Spinner /> : data.items.length === 0 ? <EmptyState>{t('common.noResults')}</EmptyState> : (
        <Card className="p-0">
          <div className="table-wrap">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="border-b border-lilac text-left text-muted"><tr>
                <th className="px-4 py-3">{t('common.reference')}</th><th>{t('common.type')}</th><th>{t('admin.requested')}</th><th>{t('common.status')}</th><th>{t('common.created')}</th><th />
              </tr></thead>
              <tbody className="divide-y divide-lilac">
                {data.items.map((c) => (
                  <tr key={c.id} className="hover:bg-pale">
                    <td className="px-4 py-3"><Link to={`/admin/cases/${c.id}`} className="font-mono font-bold text-brand-darker hover:underline">{c.referenceNumber}</Link>
                      <div className="mt-0.5 flex gap-2 text-xs text-muted">{c._count.evidence > 0 && <span className="inline-flex items-center gap-0.5"><Paperclip className="h-3 w-3" />{c._count.evidence}</span>}{c._count.emergencies > 0 && <span className="inline-flex items-center gap-0.5 text-danger"><Siren className="h-3 w-3" />{c._count.emergencies}</span>}{c.isAnonymous && <span>{t('admin.anonymous')}</span>}</div></td>
                    <td>{t(`incidentType.${c.type}`)}</td>
                    <td><div className="flex flex-wrap gap-1">
                      {[['needsLegal', 'LEGAL'], ['needsHealthcare', 'HEALTHCARE'], ['needsPsychological', 'PSYCHOLOGICAL'], ['needsProtection', 'PROTECTION']].filter(([k]) => c[k]).map(([, d]) => {
                        const a = c.assignments.find((x) => x.department === d);
                        return <Badge key={d} tone={a ? (a.status === 'COMPLETED' ? 'green' : 'violet') : 'amber'}>{t(`departments.${d}`)}</Badge>;
                      })}
                    </div></td>
                    <td><StatusBadge status={c.status} /></td>
                    <td className="text-muted">{formatDate(c.createdAt, lang, true)}</td>
                    <td className="pr-4 text-right"><Button as={Link} to={`/admin/cases/${c.id}`} size="sm" variant="outline">{t('common.view')}</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-lilac px-4 py-3 text-sm">
            <span className="text-muted">{t('common.page', { page })} · {data.total}</span>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => { const p = new URLSearchParams(params); p.set('page', page - 1); setParams(p); }}>{t('common.previous')}</Button>
              <Button size="sm" variant="outline" disabled={page * data.pageSize >= data.total} onClick={() => { const p = new URLSearchParams(params); p.set('page', page + 1); setParams(p); }}>{t('common.next')}</Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
