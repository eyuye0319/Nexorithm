import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes, Navigate } from 'react-router-dom';
import '@fontsource-variable/inter';
import '@fontsource/noto-sans-ethiopic/400.css';
import '@fontsource/noto-sans-ethiopic/600.css';
import '@fontsource/noto-sans-ethiopic/700.css';
import './index.css';
import { I18nProvider } from './i18n/I18nProvider.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { ToastProvider, Spinner } from './components/ui.jsx';
import { Layout } from './components/Layout.jsx';
import { AdminLayout } from './components/AdminLayout.jsx';
import { RequireRole } from './components/Guards.jsx';
import HomePage from './pages/HomePage.jsx';

const ReportPage = lazy(() => import('./pages/ReportPage.jsx'));
const ChatPage = lazy(() => import('./pages/ChatPage.jsx'));
const SupportPage = lazy(() => import('./pages/SupportPage.jsx'));
const AboutPage = lazy(() => import('./pages/AboutPage.jsx'));
const TrackPage = lazy(() => import('./pages/TrackPage.jsx'));
const ContactPage = lazy(() => import('./pages/ContactPage.jsx'));
const PrivacyPage = lazy(() => import('./pages/PrivacyPage.jsx'));
const DashboardPage = lazy(() => import('./pages/DashboardPage.jsx'));
const auth = () => import('./pages/AuthPages.jsx');
const LoginPage = lazy(() => auth().then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => auth().then((m) => ({ default: m.RegisterPage })));
const ForgotPasswordPage = lazy(() => auth().then((m) => ({ default: m.ForgotPasswordPage })));
const ResetPasswordPage = lazy(() => auth().then((m) => ({ default: m.ResetPasswordPage })));
const AdminOverview = lazy(() => import('./pages/admin/AdminOverview.jsx'));
const AdminCases = lazy(() => import('./pages/admin/AdminCases.jsx'));
const AdminCaseDetail = lazy(() => import('./pages/admin/AdminCaseDetail.jsx'));
const em = () => import('./pages/admin/AdminEmergencies.jsx');
const AdminEmergencies = lazy(() => em().then((m) => ({ default: m.AdminEmergencies })));
const AdminEmergencyDetail = lazy(() => em().then((m) => ({ default: m.AdminEmergencyDetail })));
const AdminUsers = lazy(() => import('./pages/admin/AdminUsers.jsx'));
const AdminAudit = lazy(() => import('./pages/admin/AdminAudit.jsx'));
const AdminPrivacy = lazy(() => import('./pages/admin/AdminPrivacy.jsx'));
const AdminDirectory = lazy(() => import('./pages/admin/AdminDirectory.jsx'));
const AdminKnowledge = lazy(() => import('./pages/admin/AdminKnowledge.jsx'));
const AdminInbox = lazy(() => import('./pages/admin/AdminInbox.jsx'));
const dp = () => import('./pages/department/DepartmentPages.jsx');
const ContentReview = lazy(() => import('./pages/department/ContentReview.jsx'));
const DepartmentCases = lazy(() => dp().then((m) => ({ default: m.DepartmentCases })));
const DepartmentCaseDetail = lazy(() => dp().then((m) => ({ default: m.DepartmentCaseDetail })));

const DEPT_ROLES = ['LEGAL_ADMIN', 'MEDICAL_ADMIN', 'PSYCH_ADMIN'];

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <I18nProvider>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>
            <Suspense fallback={<Spinner />}>
              <Routes>
                <Route element={<Layout />}>
                  <Route index element={<HomePage />} />
                  <Route path="report" element={<ReportPage />} />
                  <Route path="chat" element={<ChatPage />} />
                  <Route path="support" element={<SupportPage />} />
                  <Route path="track" element={<TrackPage />} />
                  <Route path="about" element={<AboutPage />} />
                  <Route path="contact" element={<ContactPage />} />
                  <Route path="privacy" element={<PrivacyPage />} />
                  <Route path="login" element={<LoginPage />} />
                  <Route path="register" element={<RegisterPage />} />
                  <Route path="forgot-password" element={<ForgotPasswordPage />} />
                  <Route path="reset-password" element={<ResetPasswordPage />} />
                  <Route path="dashboard" element={<RequireRole roles={['SURVIVOR']}><DashboardPage /></RequireRole>} />
                  <Route path="admin" element={<RequireRole roles={['SUPER_ADMIN']}><AdminLayout variant="super" /></RequireRole>}>
                    <Route index element={<AdminOverview />} />
                    <Route path="cases" element={<AdminCases />} />
                    <Route path="cases/:id" element={<AdminCaseDetail />} />
                    <Route path="emergencies" element={<AdminEmergencies />} />
                    <Route path="emergencies/:id" element={<AdminEmergencyDetail />} />
                    <Route path="users" element={<AdminUsers />} />
                    <Route path="audit" element={<AdminAudit />} />
                    <Route path="privacy" element={<AdminPrivacy />} />
                    <Route path="directory" element={<AdminDirectory />} />
                    <Route path="knowledge" element={<AdminKnowledge />} />
                    <Route path="inbox" element={<AdminInbox />} />
                    <Route path="content" element={<ContentReview />} />
                  </Route>
                  <Route path="department" element={<RequireRole roles={DEPT_ROLES}><AdminLayout variant="department" /></RequireRole>}>
                    <Route index element={<DepartmentCases />} />
                    <Route path="cases/:id" element={<DepartmentCaseDetail />} />
                    <Route path="content" element={<ContentReview />} />
                  </Route>
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Route>
              </Routes>
            </Suspense>
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </I18nProvider>
  </StrictMode>,
);
