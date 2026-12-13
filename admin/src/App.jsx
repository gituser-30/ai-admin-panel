import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useAuthStore } from './store/authStore';
import { Layout } from './components/Layout';
import { Login } from './pages/Login';
import { ToastContainer } from './components/ui/Toast';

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
    <div className="min-h-[320px] flex items-center justify-center text-slate-500 text-sm">
      Loading...
    </div>
  );
}

function ProtectedRoute({ children }) {
  const { user, loading } = useAuthStore();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500 text-sm">
        Loading NKTT CMS...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

export function App() {
  const checkAuth = useAuthStore((s) => s.checkAuth);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  return (
    <BrowserRouter>
      <ToastContainer />
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route
            path="/pages/:pageId/edit"
            element={
              <ProtectedRoute>
                <PageEditor />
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
            <Route path="clone" element={<CloneWizard />} />
            <Route path="pages" element={<PagesList />} />
            <Route path="programs" element={<Programs />} />
            <Route path="approvals" element={<Approvals />} />
            <Route path="collections" element={<Collections />} />
            <Route path="media" element={<MediaLibrary />} />
            <Route path="menus" element={<Menus />} />
            <Route path="forms" element={<Forms />} />
            <Route path="seo" element={<Seo />} />
            <Route path="theme" element={<Theme />} />
            <Route path="history" element={<History />} />
            <Route path="users" element={<Users />} />
            <Route path="audit-logs" element={<AuditLogs />} />
            <Route path="settings" element={<Settings />} />
            <Route path="trash" element={<Trash />} />
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}

export default App;
