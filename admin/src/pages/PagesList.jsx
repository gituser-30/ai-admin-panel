import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Plus,
  Edit3,
  Copy,
  Trash2,
  ExternalLink,
  Globe,
  EyeOff,
  Send,
  RefreshCw,
  Search
} from 'lucide-react';
import { api } from '../api/client';
import { useAuthStore, useSiteStore } from '../store/authStore';
import { useToastStore } from '../components/ui/Toast';
import { hasPermission } from '../utils/permissions';

export function PagesList() {
  const { user } = useAuthStore();
  const { currentSite } = useSiteStore();
  const canCreate = hasPermission(user, 'pages:create');
  const [searchQuery, setSearchQuery] = useState('');
  const canUpdate = hasPermission(user, 'pages:update');
  const canPublish = hasPermission(user, 'pages:publish');
  const canDuplicate = hasPermission(user, 'pages:duplicate');
  const canDelete = hasPermission(user, 'pages:delete');
  const canSubmitReview = hasPermission(user, 'pages:submit_review');
  const [pages, setPages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newPath, setNewPath] = useState('');
  const [copyFromPageId, setCopyFromPageId] = useState('');
  const [starterTemplateKey, setStarterTemplateKey] = useState('page-banner');
  const [includeSiteShell, setIncludeSiteShell] = useState(true);
  const [showSync, setShowSync] = useState(false);
  const [syncMaxPages, setSyncMaxPages] = useState(300);
  const [syncTargetUrl, setSyncTargetUrl] = useState('');
  const [syncJobId, setSyncJobId] = useState(null);
  const [syncProgress, setSyncProgress] = useState(null);
  const addToast = useToastStore((s) => s.addToast);
  const navigate = useNavigate();

  const loadPages = async () => {
    if (!currentSite) return;
    setLoading(true);
    try {
      const { data } = await api.get(`/sites/${currentSite._id}/pages`);
      setPages(data.pages || []);
    } finally {
      setLoading(false);
    }
  };

  const filteredPages = pages.filter((page) => {
    const query = searchQuery.toLowerCase().trim();

    return (
      page.title?.toLowerCase().includes(query) ||
      page.path?.toLowerCase().includes(query) ||
      page.originalUrl?.toLowerCase().includes(query)
    );
  });

  useEffect(() => {
    loadPages();
  }, [currentSite?._id]);

  useEffect(() => {
    if (!syncJobId) return;
    const timer = setInterval(async () => {
      try {
        const { data } = await api.get(`/clone/${syncJobId}`);
        if (data.job) {
          setSyncProgress(data.job.progress);
          if (data.job.status === 'completed') {
            clearInterval(timer);
            setSyncJobId(null);
            setSyncProgress(null);
            addToast(
              `Sync complete! Built ${data.job.stats?.pages ?? 0} missing/incomplete page(s).`,
              'success'
            );
            loadPages();
          } else if (data.job.status === 'failed' || data.job.status === 'cancelled') {
            clearInterval(timer);
            setSyncJobId(null);
            setSyncProgress(null);
            addToast(data.job.error || 'Sync failed', 'error');
          }
        }
      } catch {
        // ignore poll error
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [syncJobId]);

  const startSyncRemaining = async (targetUrls = []) => {
    try {
      const { data } = await api.post(`/clone/${currentSite._id}/sync-remaining`, {
        maxPages: Number(syncMaxPages) || 300,
        depth: 6,
        targetUrls
      });
      setShowSync(false);
      setSyncTargetUrl('');
      setSyncJobId(data.jobId);
      setSyncProgress({ step: 'Starting', percent: 5, message: 'Scanning for remaining pages...' });
      addToast('Syncing remaining pages in background...', 'info');
    } catch (err) {
      addToast(err.response?.data?.error?.message || 'Could not start sync', 'error');
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      const { data } = await api.post(`/sites/${currentSite._id}/pages`, {
        title: newTitle,
        path: newPath,
        copyFromPageId: copyFromPageId || undefined,
        starterTemplateKey: copyFromPageId ? undefined : starterTemplateKey,
        includeSiteShell
      });
      setShowNew(false);
      setNewTitle('');
      setNewPath('');
      addToast('New page created!', 'success');
      navigate(`/pages/${data.page._id}/edit`);
    } catch (err) {
      addToast(err.response?.data?.error?.message || 'Could not create page', 'error');
    }
  };

  const handleDuplicate = async (pageId) => {
    await api.post(`/pages/${pageId}/duplicate`);
    addToast('Page duplicated', 'success');
    loadPages();
  };

  const handleTrash = async (page) => {
    if (!window.confirm(`Move "${page.title}" to Trash? You can restore it later.`)) return;
    await api.delete(`/pages/${page._id}`);
    addToast('Page moved to Trash', 'info');
    loadPages();
  };

  const handleTogglePublish = async (page) => {
    const endpoint = page.status === 'published' ? 'unpublish' : 'publish';
    await api.post(`/pages/${page._id}/${endpoint}`);
    addToast(page.status === 'published' ? 'Page hidden (set to draft)' : 'Page published live!', 'success');
    loadPages();
  };

  const handleSubmitReview = async (page) => {
    await api.post(`/pages/${page._id}/submit-review`, {});
    addToast('Submitted for review!', 'success');
    loadPages();
  };

  if (!currentSite) {
    return <div className="text-slate-500">Please clone or select a website first.</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Pages</h1>
          <p className="text-sm text-slate-500">Click Edit on any page to change text, pictures, and buttons.</p>
        </div>
        <div className="flex items-center gap-2">
          {canCreate && (
            <button
              onClick={() => setShowSync(true)}
              disabled={Boolean(syncJobId)}
              className="inline-flex items-center gap-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 font-semibold px-4 py-2.5 rounded-xl disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${syncJobId ? 'animate-spin' : ''}`} />
              {syncJobId ? 'Syncing Pages...' : 'Fetch Remaining Pages'}
            </button>
          )}
          {canCreate && (
            <button
              onClick={() => setShowNew(true)}
              className="inline-flex items-center gap-2 bg-brand-600 hover:bg-brand-700 text-white font-semibold px-4 py-2.5 rounded-xl"
            >
              <Plus className="w-4 h-4" />
              New Page
            </button>
          )}
        </div>
      </div>

      {syncProgress && (
        <div className="bg-brand-50 border border-brand-200 rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="font-semibold text-brand-900">
              {syncProgress.step}: <span className="font-normal">{syncProgress.message}</span>
            </span>
            <span className="font-bold text-brand-700">{syncProgress.percent}%</span>
          </div>
          <div className="w-full h-2 bg-brand-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-brand-600 transition-all duration-300"
              style={{ width: `${syncProgress.percent}%` }}
            />
          </div>
        </div>
      )}

      {showSync && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-bold text-slate-900">Generate Remaining &amp; Incomplete Pages</h2>
            <button type="button" onClick={() => setShowSync(false)} className="text-sm text-slate-500">
              Close
            </button>
          </div>
          <p className="text-sm text-slate-500">
            This keeps all your existing edited pages safe and only fetches pages from{' '}
            <strong>{currentSite.sourceUrl}</strong> that are missing or incomplete.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl border border-slate-200 space-y-3">
              <div className="font-semibold text-sm text-slate-900">Option 1: Auto-find all remaining pages</div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Max pages to scan on live site</label>
                <input
                  type="number"
                  min={10}
                  max={500}
                  value={syncMaxPages}
                  onChange={(e) => setSyncMaxPages(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <button
                type="button"
                onClick={() => startSyncRemaining([])}
                className="w-full py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold"
              >
                Scan &amp; Build Missing Pages
              </button>
            </div>

            <div className="p-4 rounded-xl border border-slate-200 space-y-3">
              <div className="font-semibold text-sm text-slate-900">Option 2: Fetch a specific page URL</div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Page URL on original website</label>
                <input
                  type="url"
                  value={syncTargetUrl}
                  onChange={(e) => setSyncTargetUrl(e.target.value)}
                  placeholder={`${currentSite.sourceUrl}/some-page`}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <button
                type="button"
                disabled={!syncTargetUrl.trim()}
                onClick={() => startSyncRemaining([syncTargetUrl.trim()])}
                className="w-full py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold disabled:opacity-40"
              >
                Fetch This Page Only
              </button>
            </div>
          </div>
        </div>
      )}

      {showNew && (
        <form onSubmit={handleCreate} className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <h2 className="font-bold text-slate-900">Add a New Page</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Page Title</label>
              <input
                required
                value={newTitle}
                onChange={(e) => {
                  const val = e.target.value;
                  setNewTitle(val);
                  if (!newPath || newPath === '/' + newTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')) {
                    const slug = val.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
                    setNewPath(slug ? `/${slug}` : '');
                  }
                }}
                placeholder="About Us"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Web Address</label>
              <input
                required
                value={newPath}
                onChange={(e) => setNewPath(e.target.value)}
                placeholder="/about-us"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Starter Layout</label>
              <select
                value={copyFromPageId ? `copy:${copyFromPageId}` : starterTemplateKey}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v.startsWith('copy:')) {
                    setCopyFromPageId(v.slice(5));
                  } else {
                    setCopyFromPageId('');
                    setStarterTemplateKey(v);
                  }
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="page-banner">Standard Page (Banner + Title)</option>
                <option value="notice-board">Notices &amp; Circulars Page</option>
                <option value="photo-gallery">Photo Gallery Page</option>
                <option value="faculty-cards">Faculty &amp; Staff Profiles Page</option>
                <option value="data-table">Table / Schedule Page</option>
                <option value="contact-form">Inquiry / Contact Form Page</option>
                <option value="blank">Blank Page</option>
                {pages.map((p) => (
                  <option key={p._id} value={`copy:${p._id}`}>
                    Copy existing: {p.title}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {!copyFromPageId && (
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={includeSiteShell}
                onChange={(e) => setIncludeSiteShell(e.target.checked)}
              />
              Automatically include College Header, Navigation Bar &amp; Footer
            </label>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowNew(false)} className="px-4 py-2 rounded-xl border text-sm">
              Cancel
            </button>
            <button type="submit" className="px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-semibold">
              Create & Edit
            </button>
          </div>
        </form>
      )}
      <div className="relative">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />

        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search pages by name or URL..."
          className="w-full pl-12 pr-4 py-3 bg-white border border-slate-200 rounded-xl text-sm outline-none focus:ring-2 focus:ring-brand-500 focus:border-brand-500"
        />
      </div>
      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        {loading ? (
          <div className="p-8 text-center text-slate-500 text-sm">Loading pages...</div>
        ) : filteredPages.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-sm">
            {searchQuery
              ? `No pages found matching "${searchQuery}"`
              : 'No pages yet.'}
          </div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500 uppercase">
                <th className="py-3 px-4">Page Name</th>
                <th className="py-3 px-4">Web Address</th>
                <th className="py-3 px-4 whitespace-nowrap">Status</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredPages.map((p) => (
                <tr key={p._id} className="hover:bg-slate-50/70">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 max-w-xs break-words">{p.title}</td>
                  <td className="py-3.5 px-4 text-slate-500 max-w-xs">
                    <div className="truncate">{p.path}</div>
                    {p.originalUrl && <div className="text-xs text-slate-400 truncate">{p.originalUrl}</div>}
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${p.status === 'published'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-700'
                          }`}
                      >
                        {p.status === 'published' ? 'Live' : 'Draft'}
                      </span>
                      {p.approvalStatus && p.approvalStatus !== 'none' && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-600 capitalize">
                          {p.approvalStatus.replace('_', ' ')}
                        </span>
                      )}
                      {(!p.blockIds || p.blockIds.length === 0) && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700">
                          Incomplete
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="flex items-center justify-end gap-1.5">
                      {canUpdate && (!p.blockIds || p.blockIds.length === 0) && p.originalUrl && (
                        <button
                          onClick={() => startSyncRemaining([p.originalUrl])}
                          disabled={Boolean(syncJobId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-700 font-medium hover:bg-amber-100 text-xs"
                          title="Re-fetch and build this incomplete page"
                        >
                          <RefreshCw className="w-3 h-3" />
                          Rebuild
                        </button>
                      )}
                      {canUpdate && (
                        <Link
                          to={`/pages/${p._id}/edit`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-50 text-brand-700 font-medium hover:bg-brand-100"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit
                        </Link>
                      )}
                      {canPublish && (
                        <button
                          onClick={() => handleTogglePublish(p)}
                          title={p.status === 'published' ? 'Hide page' : 'Publish live'}
                          className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
                        >
                          {p.status === 'published' ? <EyeOff className="w-4 h-4" /> : <Globe className="w-4 h-4" />}
                        </button>
                      )}
                      {!canPublish && canSubmitReview && p.status === 'draft' && p.approvalStatus !== 'pending_review' && (
                        <button
                          onClick={() => handleSubmitReview(p)}
                          title="Submit for review"
                          className="p-2 rounded-lg text-brand-600 hover:bg-brand-50"
                        >
                          <Send className="w-4 h-4" />
                        </button>
                      )}
                      {canDuplicate && (
                        <button
                          onClick={() => handleDuplicate(p._id)}
                          title="Duplicate page"
                          className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                      )}
                      <a
                        href={`/sites/${currentSite.domain}${p.path}`}
                        target="_blank"
                        rel="noreferrer"
                        title="View live page"
                        className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                      {canDelete && (
                        <button
                          onClick={() => handleTrash(p)}
                          title="Move to Trash"
                          className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
