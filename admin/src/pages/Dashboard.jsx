import { useEffect, useState } from 'react';
import { useFeature } from '@/store/configStore';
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
  ArrowRight,
  Globe,
  User,
  BarChart2,
  PieChart,
  FileClock
} from 'lucide-react';
import { api } from '../api/client';
import { useAuthStore, useSiteStore } from '../store/authStore';
import { hasPermission } from '../utils/permissions';
import { ErrorState } from '@/components/common/ErrorState';
import { Button } from '@/components/ui/button';
import { ChangePasswordDialog } from '@/components/settings/ChangePasswordDialog';

function formatAccuratePercent(published, total) {
  if (total <= 0 || published <= 0) return '0%';
  if (published >= total) return '100%';
  const raw = (published / total) * 100;
  const formatted = raw.toFixed(1).replace(/\.0$/, '');
  return formatted === '100' ? '99.9%' : `${formatted}%`;
}

function DonutChart({ published, draft }) {
  const total = published + draft;
  const pctLabel = formatAccuratePercent(published, total);
  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const pubDash = total > 0 ? (published / total) * circumference : 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-7">
      <div className="relative w-36 h-36 shrink-0">
        <svg viewBox="0 0 112 112" className="w-full h-full -rotate-90">
          <circle
            cx="56"
            cy="56"
            r={radius}
            fill="none"
            stroke={total > 0 && draft > 0 ? '#FDE68A' : '#E2E8F0'}
            strokeWidth="14"
          />
          {total > 0 && published > 0 && (
            <circle
              cx="56"
              cy="56"
              r={radius}
              fill="none"
              stroke="#16A34A"
              strokeWidth="14"
              strokeLinecap="round"
              strokeDasharray={`${pubDash} ${circumference}`}
              className="transition-all duration-700 ease-out"
            />
          )}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-extrabold text-[#1E293B]">{pctLabel}</span>
          <span className="text-[10px] font-bold text-[#16A34A] uppercase tracking-wider">Live</span>
        </div>
      </div>

      <div className="space-y-3 flex-1 w-full">
        <div className="flex items-center justify-between text-sm">
          <span className="inline-flex items-center gap-2 text-[#1E293B] font-medium">
            <span className="w-2.5 h-2.5 rounded-full bg-[#16A34A]" />
            Published
          </span>
          <span className="font-bold text-[#1E293B]">{published}</span>
        </div>
        <div className="flex items-center justify-between text-sm">
          <span className="inline-flex items-center gap-2 text-[#1E293B] font-medium">
            <span className="w-2.5 h-2.5 rounded-full bg-[#D97706]" />
            Drafts
          </span>
          <span className="font-bold text-[#1E293B]">{draft}</span>
        </div>
        <div className="pt-2 border-t border-[#E2E8F0] flex items-center justify-between text-xs text-[#64748B]">
          <span>Total Pages</span>
          <span className="font-bold text-[#1E293B]">{total}</span>
        </div>
      </div>
    </div>
  );
}

export function Dashboard() {
  const { user } = useAuthStore();
  const { sites, currentSite } = useSiteStore();

  const cloneEnabled = useFeature('clone');
  const canClone = cloneEnabled && hasPermission(user, 'clone:start');
  const canReadPages = hasPermission(user, 'pages:read');
  const canCreatePages = hasPermission(user, 'pages:create');
  const canUpdatePages = hasPermission(user, 'pages:update');
  const canApprovePages = hasPermission(user, 'pages:approve');
  const canReadCollections = hasPermission(user, 'collections:read');
  const canReadMedia = hasPermission(user, 'media:read');
  const canReadForms = hasPermission(user, 'forms:read');

  const [stats, setStats] = useState({
    totalPages: 0,
    publishedCount: 0,
    draftCount: 0,
    collectionsCount: 0,
    mediaCount: 0,
    formsCount: 0,
    recentPages: [],
    pendingApprovals: []
  });
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [pwOpen, setPwOpen] = useState(false);
  const [pwChanged, setPwChanged] = useState(false);

  useEffect(() => {
    if (!currentSite?._id) return;
    let active = true;
    setLoading(true);
    setLoadError(false);

    api
      .get(`/sites/${currentSite._id}/dashboard-stats`)
      .then(({ data }) => {
        if (!active) return;
        setStats({
          totalPages: data.totalPages ?? 0,
          publishedCount: data.publishedCount ?? 0,
          draftCount: data.draftCount ?? 0,
          collectionsCount: data.collectionsCount ?? 0,
          mediaCount: data.mediaCount ?? 0,
          formsCount: data.formsCount ?? 0,
          recentPages: data.recentPages || [],
          pendingApprovals: data.pendingApprovals || [],
          unreadMessages: data.unreadMessages
        });
      })
      .catch(() => {
        if (active) setLoadError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [currentSite?._id, reloadKey]);

  if (!sites.length) {
    return (
      <div className="bg-white rounded-2xl border border-[#E2E8F0] p-10 text-center max-w-2xl mx-auto mt-10 shadow-sm">
        <div className="w-16 h-16 rounded-2xl bg-blue-50 text-[#2563EB] flex items-center justify-center mx-auto mb-5">
          <Wand2 className="w-8 h-8" />
        </div>
        <h1 className="text-2xl font-bold text-[#1E293B] mb-2">Welcome to NKTT Website Manager</h1>
        <p className="text-[#64748B] mb-6">
          {canClone
            ? 'Paste any website link you own or have permission to copy. We will recreate it faithfully and let you edit every text, picture, and button without touching any code.'
            : 'Your website is not set up yet. Please contact the NKTT web administrator.'}
        </p>
        {canClone && (
          <Link
            to="/clone"
            className="inline-flex items-center gap-2 bg-[#2563EB] hover:bg-blue-700 text-white font-semibold px-6 py-3.5 rounded-xl transition-colors"
          >
            <Wand2 className="w-5 h-5" />
            Clone Your First Website
          </Link>
        )}
      </div>
    );
  }

  const {
    totalPages,
    publishedCount,
    draftCount,
    collectionsCount,
    mediaCount,
    formsCount,
    recentPages,
    pendingApprovals
  } = stats;

  const barItems = [
    { label: 'Pages', value: totalPages, color: 'bg-[#2563EB]', icon: FileText },
    { label: 'Lists & Items', value: collectionsCount, color: 'bg-sky-500', icon: Layers },
    { label: 'Media Files', value: mediaCount, color: 'bg-[#16A34A]', icon: ImageIcon },
    { label: 'Forms', value: formsCount, color: 'bg-[#D97706]', icon: MessageSquare }
  ];
  const maxBar = Math.max(1, ...barItems.map((b) => b.value));

  return (
    <div className="relative space-y-6">
      {/* Subtle Decorative Wave Backdrop */}
      <div className="pointer-events-none select-none fixed inset-0 lg:left-64 overflow-hidden z-0" aria-hidden="true">
        <svg
          viewBox="0 0 1440 900"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-full object-cover opacity-60"
          preserveAspectRatio="none"
        >
          <path
            d="M-80 180C220 40 520 320 860 190C1140 80 1320 140 1520 60V0H-80V180Z"
            fill="url(#bgWave1)"
          />
          <path
            d="M-80 760C240 620 560 880 960 720C1220 615 1380 680 1520 610V920H-80V760Z"
            fill="url(#bgWave2)"
          />
          <circle cx="1220" cy="140" r="220" fill="#DBEAFE" fillOpacity="0.35" />
          <circle cx="240" cy="760" r="260" fill="#E0E7FF" fillOpacity="0.35" />
          <defs>
            <linearGradient id="bgWave1" x1="0" y1="0" x2="1440" y2="240" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#E0E7FF" stopOpacity="0.45" />
              <stop offset="50%" stopColor="#DBEAFE" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#EFF6FF" stopOpacity="0.2" />
            </linearGradient>
            <linearGradient id="bgWave2" x1="0" y1="620" x2="1440" y2="900" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#EFF6FF" stopOpacity="0.25" />
              <stop offset="50%" stopColor="#E0E7FF" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#DBEAFE" stopOpacity="0.35" />
            </linearGradient>
          </defs>
        </svg>
      </div>

      {/* Corporate Clean Header */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-semibold text-[#16A34A]">
              <span className="w-2 h-2 rounded-full bg-[#16A34A]" />
              {currentSite?.status === 'ready' ? 'Live & Ready' : currentSite?.status || 'Active'}
            </span>
            <span className="text-[#CBD5E1] text-sm">|</span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-[#E2E8F0] text-xs font-medium text-[#1E293B] shadow-sm">
              <User className="w-3.5 h-3.5 text-[#64748B]" />
              Welcome, {user?.name || 'there'}
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            <Globe className="w-6 h-6 text-[#17365D] shrink-0" />
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-[#1E293B]">
              {currentSite?.name || 'Website Overview'}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canReadPages && (
            <Link
              to="/pages"
              className="group inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-[#E2E8F0] text-[#1E293B] hover:bg-slate-50 hover:border-slate-300 hover:-translate-y-0.5 active:translate-y-0 text-sm font-medium shadow-sm hover:shadow transition-all duration-200"
            >
              <Edit3 className="w-4 h-4 text-[#64748B] group-hover:text-[#2563EB] transition-colors" />
              View Pages
            </Link>
          )}
          {canCreatePages && (
            <Link
              to="/pages"
              className="group inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 hover:-translate-y-0.5 active:translate-y-0 text-white text-sm font-semibold shadow-sm hover:shadow-md transition-all duration-200"
            >
              <Plus className="w-4 h-4 group-hover:rotate-90 transition-transform duration-200" />
              Add New Page
            </Link>
          )}
          {canApprovePages && (
            <Link
              to="/approvals"
              className="group inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-50 border border-amber-300 text-[#D97706] hover:bg-amber-100 hover:-translate-y-0.5 active:translate-y-0 text-sm font-semibold shadow-sm hover:shadow transition-all duration-200"
            >
              <CheckSquare className="w-4 h-4 group-hover:scale-110 transition-transform" />
              Approvals {pendingApprovals.length > 0 ? `(${pendingApprovals.length})` : ''}
            </Link>
          )}
          {currentSite && (
            <a
              href={`/sites/${currentSite.domain}/`}
              target="_blank"
              rel="noreferrer"
              className="group inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-[#E2E8F0] text-[#1E293B] hover:bg-slate-50 hover:border-slate-300 hover:-translate-y-0.5 active:translate-y-0 text-sm font-medium shadow-sm hover:shadow transition-all duration-200"
            >
              <Globe className="w-4 h-4 text-[#17365D]" />
              Open Live Site
              <ExternalLink className="w-3.5 h-3.5 text-[#64748B] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
            </a>
          )}
        </div>
      </div>

      {user?.mustChangePassword && !pwChanged && (
        <div role="status" className="relative z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <span>You are using a temporary password. Please choose your own.</span>
          <Button size="sm" onClick={() => setPwOpen(true)}>Change my password</Button>
        </div>
      )}
      {loadError && (
        <ErrorState className="relative z-10" title="We could not load the numbers" message="The page counts below may be out of date." onRetry={() => setReloadKey((k) => k + 1)} />
      )}
      <div className="relative z-10">
        <Button variant="link" className="h-auto p-0 text-xs" onClick={() => setPwOpen(true)}>Change my password</Button>
      </div>
      <ChangePasswordDialog open={pwOpen} onOpenChange={setPwOpen} onDone={() => setPwChanged(true)} />

      {/* Four Statistics Cards */}
      <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="group bg-white rounded-2xl border border-[#E2E8F0] border-l-4 border-l-[#2563EB] p-5 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex items-center gap-4">
          <div className="w-11 h-11 rounded-full bg-blue-50 text-[#2563EB] flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform duration-200">
            <FileText className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Total Pages
            </div>
            <div className="text-2xl font-extrabold text-[#1E293B] leading-tight mt-0.5">
              {loading ? '—' : totalPages}
            </div>
            <div className="text-xs text-[#64748B] mt-0.5 truncate">
              {publishedCount} live · {draftCount} draft
            </div>
          </div>
        </div>

        <div className="group bg-white rounded-2xl border border-[#E2E8F0] border-l-4 border-l-[#16A34A] p-5 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex items-center gap-4">
          <div className="w-11 h-11 rounded-full bg-emerald-50 text-[#16A34A] flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform duration-200">
            <MessageSquare className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Unread Messages
            </div>
            <div className="text-2xl font-extrabold text-[#1E293B] leading-tight mt-0.5">
              {stats.unreadMessages ?? currentSite?.unreadMessages ?? 0}
            </div>
            <div className="text-xs text-[#64748B] mt-0.5 truncate">
              {formsCount} active form(s)
            </div>
          </div>
        </div>

        <div className="group bg-white rounded-2xl border border-[#E2E8F0] border-l-4 border-l-[#D97706] p-5 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex items-center gap-4">
          <div className="w-11 h-11 rounded-full bg-amber-50 text-[#D97706] flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform duration-200">
            <ImageIcon className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Media Assets
            </div>
            <div className="text-2xl font-extrabold text-[#1E293B] leading-tight mt-0.5">
              {loading ? '—' : mediaCount}
            </div>
            <div className="text-xs text-[#64748B] mt-0.5 truncate">
              {collectionsCount} content list(s)
            </div>
          </div>
        </div>

        {cloneEnabled && (
        <div className="group bg-white rounded-2xl border border-[#E2E8F0] border-l-4 border-l-violet-600 p-5 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex items-center gap-4">
          <div className="w-11 h-11 rounded-full bg-violet-50 text-violet-600 flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform duration-200">
            <Sparkles className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              Visual Match
            </div>
            <div className="text-2xl font-extrabold text-[#1E293B] leading-tight mt-0.5">
              {currentSite?.fidelityScore != null
                ? `${(currentSite.fidelityScore * 100).toFixed(1)}%`
                : '—'}
            </div>
            <div className="text-xs text-[#64748B] mt-0.5 truncate">
              Clone fidelity score
            </div>
          </div>
        </div>
        )}
      </div>

      {/* Charts Row */}
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-6 shadow-sm">
          <div className="flex items-start gap-2.5 mb-5">
            <BarChart2 className="w-5 h-5 text-[#17365D] mt-0.5 shrink-0" />
            <div>
              <h2 className="font-bold text-[#1E293B]">Page Publishing Status</h2>
              <p className="text-xs text-[#64748B]">Live vs draft pages in your current scope</p>
            </div>
          </div>
          {loading ? (
            <div className="h-36 flex items-center justify-center text-xs text-[#64748B]">
              Loading publishing status...
            </div>
          ) : (
            <DonutChart published={publishedCount} draft={draftCount} />
          )}
        </div>

        <div className="bg-white rounded-2xl border border-[#E2E8F0] p-6 shadow-sm">
          <div className="flex items-start gap-2.5 mb-5">
            <PieChart className="w-5 h-5 text-[#17365D] mt-0.5 shrink-0" />
            <div>
              <h2 className="font-bold text-[#1E293B]">Content &amp; Assets Breakdown</h2>
              <p className="text-xs text-[#64748B]">
                Real-time resource counts for {currentSite?.name}
              </p>
            </div>
          </div>
          <div className="space-y-3.5">
            {barItems.map((item) => {
              const Icon = item.icon;
              const pct = item.value === 0 ? 0 : Math.max(3, Math.round((item.value / maxBar) * 100));
              return (
                <div key={item.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-2 font-semibold text-[#1E293B]">
                      <Icon className="w-3.5 h-3.5 text-[#64748B]" />
                      {item.label}
                    </span>
                    <span className="font-bold text-[#1E293B]">{item.value}</span>
                  </div>
                  <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${item.color} transition-all duration-500`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Row: Recently Updated Pages & Pending Approvals */}
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#17365D]" />
              <h2 className="font-bold text-[#1E293B] text-sm">Recently Updated Pages</h2>
            </div>
            {canReadPages && (
              <Link
                to="/pages"
                className="group text-xs font-semibold text-[#2563EB] hover:text-blue-700 inline-flex items-center gap-1"
              >
                View all <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
              </Link>
            )}
          </div>
          <div className="divide-y divide-slate-100 flex-1">
            {loading ? (
              <div className="p-6 space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-10 bg-slate-100 rounded-lg animate-pulse" />
                ))}
              </div>
            ) : recentPages.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#64748B]">
                {loadError ? 'Could not load the pages.' : 'No pages available in your scope.'}
              </div>
            ) : (
              recentPages.map((p) => (
                <div
                  key={p._id}
                  className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-[#1E293B] truncate">{p.title}</div>
                    <div className="text-xs text-[#64748B] truncate">{p.path}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                        p.status === 'published'
                          ? 'bg-emerald-50 text-[#16A34A]'
                          : 'bg-amber-50 text-[#D97706]'
                      }`}
                    >
                      {p.status === 'published' ? 'Live' : 'Draft'}
                    </span>
                    {canUpdatePages && (
                      <Link
                        to={`/pages/${p._id}/edit`}
                        className="p-1.5 rounded-lg text-[#64748B] hover:text-[#2563EB] hover:bg-blue-50 transition-colors"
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

        <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-[#E2E8F0] flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckSquare className="w-4 h-4 text-[#D97706]" />
              <h2 className="font-bold text-[#1E293B] text-sm">Pending Approvals</h2>
            </div>
            {canApprovePages && (
              <Link
                to="/approvals"
                className="group text-xs font-semibold text-[#2563EB] hover:text-blue-700 inline-flex items-center gap-1"
              >
                Open queue <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
              </Link>
            )}
          </div>
          <div className="divide-y divide-slate-100 flex-1 flex flex-col justify-center">
            {!canApprovePages ? (
              <div className="p-8 text-center text-xs text-[#64748B]">
                Approval queue is available to reviewers, HODs, and admins.
              </div>
            ) : pendingApprovals.length === 0 ? (
              <div className="p-8 flex flex-col items-center justify-center text-center">
                <div className="w-12 h-12 rounded-2xl bg-blue-50 text-[#2563EB] flex items-center justify-center mb-3">
                  <FileClock className="w-6 h-6" />
                </div>
                <p className="text-xs font-medium text-[#64748B]">
                  All caught up — no pending review requests.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 self-stretch">
                {pendingApprovals.slice(0, 5).map((item) => (
                  <div key={item._id} className="px-5 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-[#1E293B] truncate">
                        {item.entityId?.title || 'Untitled Page'}
                      </div>
                      <div className="text-xs text-[#64748B] truncate">
                        By {item.requestedBy?.name || 'Team member'}
                      </div>
                    </div>
                    <Link
                      to="/approvals"
                      className="px-3 py-1 rounded-lg bg-amber-50 border border-amber-200 text-[#D97706] text-xs font-semibold hover:bg-amber-100 shrink-0"
                    >
                      Review
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
