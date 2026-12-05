import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, setUnauthenticatedHandler } from '../api/client.js';
import { useI18n } from '../i18n/I18nProvider.jsx';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const { setLang } = useI18n();

  useEffect(() => {
    setUnauthenticatedHandler(() => setUser(null));
    api('/auth/me')
      .then((d) => { setUser(d.user); if (d.user?.preferredLanguage && !localStorage.getItem('safeher.lang')) setLang(d.user.preferredLanguage); })
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, [setLang]);

  const completeLogin = useCallback((u) => {
    setUser(u);
    if (u?.preferredLanguage) setLang(u.preferredLanguage);
  }, [setLang]);

  const logout = useCallback(async () => {
    try { await api('/auth/logout', { method: 'POST' }); } catch { /* ignore */ }
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, setUser, loading, completeLogin, logout }), [user, loading, completeLogin, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

export function homePathFor(user) {
  if (!user) return '/';
  if (user.role === 'SUPER_ADMIN') return '/admin';
  if (['LEGAL_ADMIN', 'MEDICAL_ADMIN', 'PSYCH_ADMIN'].includes(user.role)) return '/department';
  return '/dashboard';
}
