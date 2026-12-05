import { NavLink, Outlet } from 'react-router-dom';
import { LayoutDashboard, FolderKanban, Siren, Users, ScrollText, ShieldAlert, Building2, BookOpen, Inbox, Briefcase, FileCheck2 as ReviewIcon } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { cx } from './ui.jsx';

export function AdminLayout({ variant = 'super' }) {
  const { t } = useI18n();
  const { user } = useAuth();
  const items = variant === 'super'
    ? [['/admin', LayoutDashboard, 'overview', true], ['/admin/cases', FolderKanban, 'cases'], ['/admin/emergencies', Siren, 'emergencies'],
       ['/admin/users', Users, 'admins'], ['/admin/audit', ScrollText, 'audit'], ['/admin/privacy', ShieldAlert, 'privacy'],
       ['/admin/directory', Building2, 'directory'], ['/admin/knowledge', BookOpen, 'knowledge'], ['/admin/content', ReviewIcon, 'contentReview'], ['/admin/inbox', Inbox, 'inbox']]
    : [['/department', Briefcase, null, true], ['/department/content', BookOpen, 'contentReview']];
  const title = variant === 'super' ? t('admin.console') : t('dept.console', { department: t(`departments.${user?.department}`) });
  return (
    <div className="container-page py-6">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-bold">{title}</h1>
        <span className="rounded-full bg-lilac px-2.5 py-0.5 text-xs font-semibold text-brand-darker">{t(`admin.roles.${user?.role}`)}</span>
        <span className="text-sm text-muted">· {user?.displayName}</span>
      </div>
      <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
        <nav aria-label={title} className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-2 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0">
          {items.map(([to, Icon, key, end]) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => cx('flex shrink-0 items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium', isActive ? 'bg-brand text-white' : 'text-ink hover:bg-lilac')}>
              <Icon className="h-4 w-4" aria-hidden />{key ? t(`admin.${key}`) : t('dept.myCases')}
            </NavLink>
          ))}
        </nav>
        <div className="min-w-0"><Outlet /></div>
      </div>
    </div>
  );
}
