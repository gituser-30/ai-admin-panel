import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuthStore, useSiteStore } from '@/store/authStore';
import { useConfigStore } from '@/store/configStore';
import { NAV_ITEMS, canSeeNavItem } from '@/config/navigation';
import { Login } from '@/pages/Login';
import { ForgotPassword } from '@/pages/ForgotPassword';
import { ResetPassword } from '@/pages/ResetPassword';
import { ToastContainer } from '@/components/ui/Toast';
import { ConfirmProvider } from '@/components/common/confirm';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { ErrorState } from '@/components/common/ErrorState';
import { LoadingState } from '@/components/common/LoadingState';
import { BRAND } from '@/config/brand';

const Layout = lazy(() => import('@/components/Layout').then((m) => ({ default: m.Layout })));
const Dashboard = lazy(() => import('./pages/Dashboard').then((m) => ({ default: m.Dashboard })));
const CloneWizard = lazy(() => import('./pages/CloneWizard').then((m) => ({ default: m.CloneWizard })));
const PagesList = lazy(() => import('./pages/PagesList').then((m) => ({ default: m.PagesList })));
const PageEditor = lazy(() => import('./pages/PageEditor').then((m) => ({ default: m.PageEditor })));
const Collections = lazy(() => import('./pages/Collections').then((m) => ({ default: m.Collections })));
const MediaLibrary = lazy(() => import('./pages/MediaLibrary').then((m) => ({ default: m.MediaLibrary })));
const Menus = lazy(() => import('./pages/Menus').then((m) => ({ default: m.Menus })));
const Forms = lazy(() => import('./pages/Forms').then((m) => ({ default: m.Forms })));
const Seo = lazy(() => import('./pages/Seo').then((m) => ({ default: m.Seo })));
const Theme = lazy(() => import('./pages/Theme').then((m) => ({ default: m.Theme })));
const History = lazy(() => import('./pages/History').then((m) => ({ default: m.History })));
const Users = lazy(() => import('./pages/Users').then((m) => ({ default: m.Users })));
const Settings = lazy(() => import('./pages/Settings').then((m) => ({ default: m.Settings })));
const Trash = lazy(() => import('./pages/Trash').then((m) => ({ default: m.Trash })));
const Approvals = lazy(() => import('./pages/Approvals').then((m) => ({ default: m.Approvals })));
const AuditLogs = lazy(() => import('./pages/AuditLogs').then((m) => ({ default: m.AuditLogs })));
const Programs = lazy(() => import('./pages/Programs').then((m) => ({ default: m.Programs })));

function PageLoader() {
  return (
    <div className="p-8" role="status">
      <LoadingState label="Loading" rows={3} />
    </div>
  );
}

function ProtectedRoute({ children }) {
  const { user, loading } = useAuthStore();
  const location = useLocation();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-muted-foreground text-sm" role="status">
        Loading {BRAND.name}...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  return children;
}

// Loads the website record before showing a full-screen route (page editor).
function EnsureSite({ children }) {
  const { loaded, error, fetchSites } = useSiteStore();
  useEffect(() => {
    fetchSites();
  }, [fetchSites]);
  if (!loaded) return <PageLoader />;
  if (error) {
    return (
      <div className="p-8">
        <ErrorState title="We could not load your website" onRetry={() => fetchSites(true)} />
      </div>
    );
  }
  return children;
}

// Sends people away from screens their role cannot use (instead of an empty page and a 403).
function RequirePermission({ to, children }) {
  const user = useAuthStore((s) => s.user);
  const cloneEnabled = useConfigStore((s) => s.cloneEnabled);
  const item = NAV_ITEMS.find((i) => i.to === to);
  if (item && !canSeeNavItem(item, user, cloneEnabled)) return <Navigate to="/" replace />;
  return children;
}

function guarded(to, element) {
  return <RequirePermission to={to}>{element}</RequirePermission>;
}

export function App() {
  const checkAuth = useAuthStore((s) => s.checkAuth);
  const loadConfig = useConfigStore((s) => s.loadConfig);
  const cloneEnabled = useConfigStore((s) => s.cloneEnabled);
  const configLoaded = useConfigStore((s) => s.loaded);

  useEffect(() => {
    loadConfig();
    checkAuth();
  }, [checkAuth, loadConfig]);

  return (
    <ErrorBoundary>
        <ConfirmProvider>
          <BrowserRouter>
            <ToastContainer />
            <Suspense fallback={<PageLoader />}>
              <Routes>
                <Route path="/login" element={<Login />} />
                <Route path="/forgot-password" element={<ForgotPassword />} />
                <Route path="/reset-password" element={<ResetPassword />} />
                <Route
                  path="/pages/:pageId/edit"
                  element={
                    <ProtectedRoute>
                      <EnsureSite>
                        <PageEditor />
                      </EnsureSite>
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/"
                  element={
                    <ProtectedRoute>
                      <Layout />
                    </ProtectedRoute>
                  }
                >
                  <Route index element={<Dashboard />} />
                  {configLoaded && cloneEnabled && <Route path="clone" element={guarded('/clone', <CloneWizard />)} />}
                  <Route path="pages" element={guarded('/pages', <PagesList />)} />
                  <Route path="programs" element={guarded('/programs', <Programs />)} />
                  <Route path="approvals" element={guarded('/approvals', <Approvals />)} />
                  <Route path="collections" element={guarded('/collections', <Collections />)} />
                  <Route path="media" element={guarded('/media', <MediaLibrary />)} />
                  <Route path="menus" element={guarded('/menus', <Menus />)} />
                  <Route path="forms" element={guarded('/forms', <Forms />)} />
                  <Route path="seo" element={guarded('/seo', <Seo />)} />
                  <Route path="theme" element={guarded('/theme', <Theme />)} />
                  <Route path="history" element={guarded('/history', <History />)} />
                  <Route path="users" element={guarded('/users', <Users />)} />
                  <Route path="audit-logs" element={guarded('/audit-logs', <AuditLogs />)} />
                  <Route path="settings" element={guarded('/settings', <Settings />)} />
                  <Route path="trash" element={guarded('/trash', <Trash />)} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </ConfirmProvider>
    </ErrorBoundary>
  );
}

export default App;
