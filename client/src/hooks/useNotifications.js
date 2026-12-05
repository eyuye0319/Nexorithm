// Near-real-time notifications via polling (20 s while the tab is visible).
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client.js';

export function useNotifications(enabled) {
  const [data, setData] = useState({ unread: 0, notifications: [] });
  const refresh = useCallback(async () => {
    if (!enabled) return;
    try { setData(await api('/notifications')); } catch { /* ignore */ }
  }, [enabled]);
  useEffect(() => {
    refresh();
    if (!enabled) return undefined;
    const id = setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 20000);
    return () => clearInterval(id);
  }, [enabled, refresh]);
  const markAll = async () => { await api('/notifications/read-all', { method: 'POST' }); refresh(); };
  const markOne = async (id) => { await api(`/notifications/${id}/read`, { method: 'POST' }); refresh(); };
  return { ...data, refresh, markAll, markOne };
}

/** Render a notification's translated text from its type + params. */
export function notificationText(t, n) {
  const p = { ...(n.params || {}) };
  if (p.department) p.department = t(`departments.${p.department}`);
  if (p.type) p.type = t(`incidentType.${p.type}`);
  if (p.status) {
    const kind = n.type.startsWith('emergency') ? 'emergency' : n.type.startsWith('case_status') ? 'incident' : 'assignment';
    p.status = t(`status.${kind}.${p.status}`);
  }
  if (!p.ref && p.emergencyRef) p.ref = p.emergencyRef;
  return t(`notify.${n.type}`, p);
}
