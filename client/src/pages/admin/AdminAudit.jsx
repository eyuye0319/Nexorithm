import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useI18n, formatDate } from '../../i18n/I18nProvider.jsx';
import { Badge, Button, Card, Spinner } from '../../components/ui.jsx';

export default function AdminAudit() {
  const { t, lang } = useI18n();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const qs = params.toString();
  useEffect(() => {
    setData(null);
    api(`/admin/audit?${qs}`).then(setData).catch(() => setData({ items: [], total: 0, page: 1, pageSize: 50 }));
  }, [qs]);
  const set = (k, v) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); p.delete('page'); setParams(p); };
  const page = Number(params.get('page') || 1);
  const go = (n) => { const p = new URLSearchParams(params); p.set('page', n); setParams(p); };
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold">{t('admin.audit')}</h2>
      <Card className="grid gap-3 p-4 sm:grid-cols-3">
        <input className="input" placeholder={t('admin.auditAction')} defaultValue={params.get('action') || ''} onKeyDown={(e) => e.key === 'Enter' && set('action', e.target.value)} />
        <select className="input" value={params.get('success') || ''} onChange={(e) => set('success', e.target.value)} aria-label={t('admin.auditResult')}>
          <option value="">{t('admin.auditResult')}: {t('common.all')}</option>
          <option value="true">{t('admin.success')}</option>
          <option value="false">{t('admin.failure')}</option>
        </select>
        {params.get('actorId') && <Button variant="outline" onClick={() => set('actorId', '')}>{t('admin.auditActor')} ✕</Button>}
      </Card>
      {!data ? <Spinner /> : (
        <Card className="p-0">
          <div className="table-wrap"><table className="w-full min-w-[820px] text-sm">
            <thead className="border-b border-lilac text-left text-muted"><tr><th className="px-4 py-3">{t('common.date')}</th><th>{t('admin.auditActor')}</th><th>{t('admin.auditAction')}</th><th>{t('admin.auditEntity')}</th><th>{t('admin.auditResult')}</th><th>IP</th></tr></thead>
            <tbody className="divide-y divide-lilac font-mono text-xs">
              {data.items.map((i) => (
                <tr key={i.id} className={i.success ? '' : 'bg-red-50/60'}>
                  <td className="whitespace-nowrap px-4 py-2.5 font-sans">{formatDate(i.createdAt, lang, true)}</td>
                  <td className="font-sans">{i.actorEmail || (i.actorRole && i.actorRole !== 'ANONYMOUS_REPORTER' ? t(`admin.roles.${i.actorRole}`) : i.actorRole || '—')}</td>
                  <td>{i.action}</td>
                  <td title={JSON.stringify(i.context)}>{i.entityType ? `${i.entityType}:${String(i.entityId).slice(0, 8)}` : '—'}</td>
                  <td>{i.success ? <Badge tone="green">{t('admin.success')}</Badge> : <Badge tone="red">{t('admin.failure')}</Badge>}</td>
                  <td>{i.ip}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
          <div className="flex items-center justify-between border-t border-lilac px-4 py-3 text-sm">
            <span className="text-muted">{t('common.page', { page })} · {data.total}</span>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => go(page - 1)}>{t('common.previous')}</Button>
              <Button size="sm" variant="outline" disabled={page * data.pageSize >= data.total} onClick={() => go(page + 1)}>{t('common.next')}</Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
