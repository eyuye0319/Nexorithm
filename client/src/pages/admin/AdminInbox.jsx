import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { useI18n, formatDate } from '../../i18n/I18nProvider.jsx';
import { Badge, Button, Card, EmptyState, Spinner } from '../../components/ui.jsx';

export default function AdminInbox() {
  const { t, lang } = useI18n();
  const [list, setList] = useState(null);
  const load = useCallback(() => api('/admin/contact-messages').then((d) => setList(d.messages)), []);
  useEffect(() => { load(); }, [load]);
  if (!list) return <Spinner />;
  const handle = async (id) => { await api(`/admin/contact-messages/${id}/handled`, { method: 'POST' }); load(); };
  return (
    <div className="space-y-4">
      <h2 className="text-lg font-bold">{t('admin.inbox')}</h2>
      {list.length === 0 ? <EmptyState>{t('common.noResults')}</EmptyState> : list.map((m) => (
        <Card key={m.id} className="space-y-2 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">{m.subject}</p>
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted">{formatDate(m.createdAt, lang, true)}</span>
              {m.handledAt ? <Badge tone="green">✓</Badge> : <Button size="sm" variant="outline" onClick={() => handle(m.id)}>{t('admin.handled')}</Button>}
            </div>
          </div>
          <p className="text-xs text-muted">{m.name || '—'} · {m.email || '—'}</p>
          <p className="whitespace-pre-wrap text-sm">{m.body}</p>
        </Card>
      ))}
    </div>
  );
}
