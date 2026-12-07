import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Wand2,
  FileText,
  MessageSquare,
  Sparkles,
  Plus,
  Edit3,
  ExternalLink,
  CheckSquare,
  Layers,
  Image as ImageIcon,
  Clock,
  ArrowUpRight,
  Globe
} from 'lucide-react';
import { api } from '../api/client';
import { useAuthStore, useSiteStore } from '../store/authStore';
import { hasPermission } from '../utils/permissions';

function DonutChart({ published, draft }) {
  const total = published + draft;
  const pubPct = total > 0 ? Math.round((published / total) * 100) : 0;
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const pubDash = total > 0 ? (published / total) * circumference : 0;

  return (
    <div className="flex items-center gap-7">
      <div className="relative w-32 h-32 shrink-0">
        <svg viewBox="0 0 112 112" className="w-full h-full -rotate-90 drop-shadow-sm">
          <circle
            cx="56"
            cy="56"
            r={radius}
            fill="none"
            stroke="#fef3c7"
            strokeWidth="12"
          />
          {total > 0 && (
            <circle
              cx="56"
              cy="56"
              r={radius}
              fill="none"
              stroke="url(#donutGrad)"
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={`${pubDash} ${circumference}`}
            />
          )}
          <defs>
            <linearGradient id="donutGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#10b981" />
              <stop offset="100%" stopColor="#06b6d4" />
            </linearGradient>
          </defs>
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-extrabold text-slate-900">{pubPct}%</span>
          <span className="text-[10px] font-semibold text-emerald-600 uppercase tracking-wider">Live</span>
        </div>
      </div>

      <div className="space-y-2.5 flex-1">
        <div className="flex items-center justify-between text-sm">
          <span className="inline-flex items-center gap-2 text-slate-600">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
            Published
          </span>
          <span className="font-bold text-slate-900">{published}</span>
        </div>
        <div className="flex items-center justify-between text-sm">
          <span className="inline-flex items-center gap-2 text-slate-600">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
            Drafts
          </span>
          <span className="font-bold text-slate-900">{draft}</span>
        </div>
        <div className="pt-1 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span>Total Pages</span>
          <span className="font-semibold text-slate-700">{total}</span>
        </div>
      </div>
    </div>
  );
}

export function Dashboard() {
  const { user } = useAuthStore();
  const { sites, currentSite } = useSiteStore();

  const canClone = hasPermission(user, 'clone:start');
  const canReadPages = hasPermission(user, 'pages:read');
  const canCreatePages = hasPermission(user, 'pages:create');
  const canUpdatePages = hasPermission(user, 'pages:update');
  const canApprovePages = hasPermission(user, 'pages:approve');
  const canReadCollections = hasPermission(user, 'collections:read');
  const canReadMedia = hasPermission(user, 'media:read');
  const canReadForms = hasPermission(user, 'forms:read');

  const [pages, setPages] = useState([]);
  const [collectionsCount, setCollectionsCount] = useState(0);
  const [mediaCount, setMediaCount] = useState(0);
  const [formsCount, setFormsCount] = useState(0);
  const [pendingApprovals, setPendingApprovals] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!currentSite?._id) return;
    let active = true;
    setLoading(true);

    Promise.all([
      canReadPages
        ? api.get(`/sites/${currentSite._id}/pages`).then((r) => r.data.pages || []).catch(() => [])
        : Promise.resolve([]),
      canReadCollections
        ? api.get(`/sites/${currentSite._id}/collections`).then((r) => (r.data.collections || []).length).catch(() => 0)
        : Promise.resolve(0),
      canReadMedia
        ? api.get(`/sites/${currentSite._id}/media`).then((r) => (r.data.media || []).length).catch(() => 0)
        : Promise.resolve(0),
      canReadForms
        ? api.get(`/sites/${currentSite._id}/forms`).then((r) => (r.data.forms || []).length).catch(() => 0)
        : Promise.resolve(0),
      canApprovePages
        ? api.get(`/sites/${currentSite._id}/approvals?status=pending`).then((r) => r.data.approvals || []).catch(() => [])
        : Promise.resolve([])
    ]).then(([pagesData, colLen, medLen, formLen, approvalsData]) => {
      if (!active) return;
      setPages(pagesData);
      setCollectionsCount(colLen);
      setMediaCount(medLen);
      setFormsCount(formLen);
      setPendingApprovals(approvalsData);
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [currentSite?._id, canReadPages, canReadCollections, canReadMedia, canReadForms, canApprovePages]);

  if (!sites.length) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center max-w-2xl mx-auto mt-10 shadow-sm">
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

  const publishedCount = pages.filter((p) => p.status === 'published').length;
  const draftCount = pages.filter((p) => p.status !== 'published').length;
  const totalPages = pages.length || currentSite?.pageCount || 0;

  const recentPages = [...pages]
    .sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0))
    .slice(0, 5);

  const barItems = [
    { label: 'Pages', value: totalPages, color: 'bg-gradient-to-r from-indigo-500 to-violet-500', icon: FileText },
    { label: 'Lists & Items', value: collectionsCount, color: 'bg-gradient-to-r from-sky-500 to-cyan-500', icon: Layers },
    { label: 'Media Files', value: mediaCount, color: 'bg-gradient-to-r from-emerald-500 to-teal-500', icon: ImageIcon },
    { label: 'Forms', value: formsCount, color: 'bg-gradient-to-r from-amber-500 to-orange-500', icon: MessageSquare }
  ];
  const maxBar = Math.max(1, ...barItems.map((b) => b.value));

  return (
    <div className="space-y-6">
      {/* Hero Header */}
      <div className="relative overflow-hidden bg-gradient-to-br from-indigo-950 via-slate-900 to-violet-950 rounded-3xl p-7 text-white shadow-lg flex flex-wrap items-center justify-between gap-6">
        <div className="absolute -right-16 -top-16 w-64 h-64 rounded-full bg-indigo-500/20 blur-3xl pointer-events-none" />
        <div className="absolute -left-16 -bottom-16 w-56 h-56 rounded-full bg-violet-500/20 blur-3xl pointer-events-none" />

        <div className="relative space-y-1.5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 backdrop-blur-sm border border-white/10 text-xs font-medium text-emerald-300">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            {currentSite?.status === 'ready' ? 'Live & Ready' : currentSite?.status || 'Active'}
            <span className="text-white/40">•</span>
            <span className="text-indigo-200">Welcome, {user?.name || 'Team'}</span>
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight bg-gradient-to-r from-white via-indigo-100 to-violet-200 bg-clip-text text-transparent">
            {currentSite?.name || 'Website Overview'}
          </h1>
        </div>

        <div className="relative flex flex-wrap items-center gap-2.5">
          {canReadPages && (
            <Link
              to="/pages"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-sm font-medium transition-colors"
            >
              <Edit3 className="w-4 h-4" />
              View Pages
            </Link>
          )}
          {canCreatePages && (
            <Link
              to="/pages"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm font-semibold shadow-sm transition-colors"
            >
              <Plus className="w-4 h-4" />
              Add New Page
            </Link>
          )}
          {canApprovePages && (
            <Link
              to="/approvals"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 text-amber-200 text-sm font-medium transition-colors"
            >
              <CheckSquare className="w-4 h-4" />
              Approvals {pendingApprovals.length > 0 ? `(${pendingApprovals.length})` : ''}
            </Link>
          )}
          {currentSite && (
            <a
              href={`/sites/${currentSite.domain}/`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white text-slate-900 hover:bg-slate-100 text-sm font-semibold transition-colors"
            >
              <Globe className="w-4 h-4" />
              Open Live Site
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wider mb-2">
            <span>Total Pages</span>
            <FileText className="w-4 h-4 text-brand-500" />
          </div>
          <div className="text-3xl font-bold text-slate-900">{totalPages}</div>
          <div className="text-xs text-slate-500 mt-1">
            {publishedCount} live · {draftCount} draft
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wider mb-2">
            <span>Unread Messages</span>
            <MessageSquare className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-3xl font-bold text-slate-900">{currentSite?.unreadMessages ?? 0}</div>
          <div className="text-xs text-slate-500 mt-1">{formsCount} active form(s)</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wider mb-2">
            <span>Media Assets</span>
            <ImageIcon className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-3xl font-bold text-slate-900">{mediaCount}</div>
          <div className="text-xs text-slate-500 mt-1">{collectionsCount} content list(s)</div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold uppercase tracking-wider mb-2">
            <span>Visual Match</span>
            <Sparkles className="w-4 h-4 text-violet-500" />
          </div>
          <div className="text-3xl font-bold text-slate-900">
            {currentSite?.fidelityScore != null
              ? `${(currentSite.fidelityScore * 100).toFixed(1)}%`
              : '—'}
          </div>
          <div className="text-xs text-slate-500 mt-1">Clone fidelity score</div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="font-bold text-slate-900">Page Publishing Status</h2>
              <p className="text-xs text-slate-500">Live vs draft pages in your current scope</p>
            </div>
          </div>
          <DonutChart published={publishedCount} draft={draftCount} />
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
          <div className="mb-5">
            <h2 className="font-bold text-slate-900">Content & Assets Breakdown</h2>
            <p className="text-xs text-slate-500">Real-time resource counts for {currentSite?.name}</p>
          </div>
          <div className="space-y-3.5">
            {barItems.map((item) => {
              const Icon = item.icon;
              const pct = Math.max(4, Math.round((item.value / maxBar) * 100));
              return (
                <div key={item.label} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                      <Icon className="w-3.5 h-3.5 text-slate-400" />
                      {item.label}
                    </span>
                    <span className="font-bold text-slate-900">{item.value}</span>
                  </div>
                  <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${item.color} transition-all duration-500`}
                      style={{ width: `${item.value === 0 ? 0 : pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Recent Pages & Pending Approvals */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-slate-400" />
              <h2 className="font-bold text-slate-900 text-sm">Recently Updated Pages</h2>
            </div>
            {canReadPages && (
              <Link to="/pages" className="text-xs font-semibold text-brand-600 hover:text-brand-700 inline-flex items-center gap-0.5">
                View all <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>
          <div className="divide-y divide-slate-100">
            {loading ? (
              <div className="p-6 text-center text-xs text-slate-400">Loading pages...</div>
            ) : recentPages.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">No pages available in your scope.</div>
            ) : (
              recentPages.map((p) => (
                <div key={p._id} className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/60">
                  <div className="min-w-0">
                    <div className="font-medium text-sm text-slate-900 truncate">{p.title}</div>
                    <div className="text-xs text-slate-400 truncate">{p.path}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        p.status === 'published'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {p.status === 'published' ? 'Live' : 'Draft'}
                    </span>
                    {canUpdatePages && (
                      <Link
                        to={`/pages/${p._id}/edit`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-brand-600 hover:bg-brand-50"
                        title="Edit page"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </Link>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckSquare className="w-4 h-4 text-amber-500" />
              <h2 className="font-bold text-slate-900 text-sm">Pending Approvals</h2>
            </div>
            {canApprovePages && (
              <Link to="/approvals" className="text-xs font-semibold text-brand-600 hover:text-brand-700 inline-flex items-center gap-0.5">
                Open queue <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>
          <div className="divide-y divide-slate-100">
            {!canApprovePages ? (
              <div className="p-6 text-center text-xs text-slate-400">
                Approval queue is available to reviewers, HODs, and admins.
              </div>
            ) : pendingApprovals.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                All caught up — no pending review requests.
              </div>
            ) : (
              pendingApprovals.slice(0, 5).map((item) => (
                <div key={item._id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium text-sm text-slate-900 truncate">
                      {item.entityId?.title || 'Untitled Page'}
                    </div>
                    <div className="text-xs text-slate-400 truncate">
                      By {item.requestedBy?.name || 'Team member'}
                    </div>
                  </div>
                  <Link
                    to="/approvals"
                    className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 text-xs font-semibold hover:bg-amber-100"
                  >
                    Review
                  </Link>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
