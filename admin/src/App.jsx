import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { useAuthStore } from './store/authStore';
import { Layout } from './components/Layout';
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { CloneWizard } from './pages/CloneWizard';
import { PagesList } from './pages/PagesList';
import { PageEditor } from './pages/PageEditor';
import { Collections } from './pages/Collections';
import { MediaLibrary } from './pages/MediaLibrary';
import { Menus } from './pages/Menus';
import { Forms } from './pages/Forms';
import { Seo } from './pages/Seo';
import { Theme } from './pages/Theme';
import { History } from './pages/History';
import { Users } from './pages/Users';
import { Settings } from './pages/Settings';
import { Trash } from './pages/Trash';
import { Approvals } from './pages/Approvals';
import { AuditLogs } from './pages/AuditLogs';
import { ToastContainer } from './components/ui/Toast';

function ProtectedRoute({ children }) {
  const { user, loading } = useAuthStore();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500 text-sm">
        Loading SiteClone Studio...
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
    </BrowserRouter>
  );
}

export default App;
