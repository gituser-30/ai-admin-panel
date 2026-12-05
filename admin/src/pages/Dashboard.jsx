import { Link } from 'react-router-dom';
import { Wand2, FileText, MessageSquare, Sparkles, Plus, Edit3, ExternalLink, CheckSquare } from 'lucide-react';
import { useAuthStore, useSiteStore } from '../store/authStore';
import { hasPermission } from '../utils/permissions';

export function Dashboard() {
  const { user } = useAuthStore();
  const { sites, currentSite } = useSiteStore();
  const canClone = hasPermission(user, 'clone:start');
  const canReadPages = hasPermission(user, 'pages:read');
  const canCreatePages = hasPermission(user, 'pages:create');
  const canApprovePages = hasPermission(user, 'pages:approve');

  if (!sites.length) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center max-w-2xl mx-auto mt-10">
        <div className="w-16 h-16 rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center mx-auto mb-5">
          <Wand2 className="w-8 h-8" />
        </div>
        <h1 className="text-2xl font-bold text-slate-900 mb-2">Welcome to SiteClone Studio</h1>
        <p className="text-slate-600 mb-6">
          {canClone
            ? 'Paste any website link you own or have permission to copy. We will recreate it faithfully and let you edit every text, picture, and button without touching any code.'
            : 'No website is assigned to your account yet. Please contact your administrator.'}
        </p>
        {canClone && (
          <Link
            to="/clone"
            className="inline-flex items-center gap-2 bg-brand-600 hover:bg-brand-700 text-white font-semibold px-6 py-3.5 rounded-xl transition-colors"
          >
            <Wand2 className="w-5 h-5" />
            Clone Your First Website
          </Link>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{currentSite?.name || 'Website Overview'}</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {currentSite?.sourceUrl ? `Cloned from ${currentSite.sourceUrl}` : 'Manage your website content'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {canReadPages && (
            <Link
              to="/pages"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 font-medium hover:bg-slate-50"
            >
              <Edit3 className="w-4 h-4" />
              View Pages
            </Link>
          )}
          {canCreatePages && (
            <Link
              to="/pages"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold"
            >
              <Plus className="w-4 h-4" />
              Add New Page
            </Link>
          )}
          {canApprovePages && (
            <Link
              to="/approvals"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 font-medium hover:bg-amber-100"
            >
              <CheckSquare className="w-4 h-4" />
              Review Approvals
            </Link>
          )}
          {currentSite && (
            <a
              href={`/sites/${currentSite.domain}/`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-medium"
            >
              Open Live Site
              <ExternalLink className="w-4 h-4" />
            </a>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between text-slate-500 text-sm mb-2">
            <span>Status</span>
            <Sparkles className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900 capitalize">{currentSite?.status || 'Ready'}</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between text-slate-500 text-sm mb-2">
            <span>Pages</span>
            <FileText className="w-4 h-4 text-brand-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900">{currentSite?.pageCount ?? 0}</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between text-slate-500 text-sm mb-2">
            <span>Unread Messages</span>
            <MessageSquare className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900">{currentSite?.unreadMessages ?? 0}</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5">
          <div className="flex items-center justify-between text-slate-500 text-sm mb-2">
            <span>Visual Match Score</span>
            <Wand2 className="w-4 h-4 text-violet-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900">
            {currentSite?.fidelityScore != null
              ? `${(currentSite.fidelityScore * 100).toFixed(1)}%`
              : '—'}
          </div>
        </div>
      </div>
    </div>
  );
}
