import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Edit3, Copy, Trash2, ExternalLink, Globe, EyeOff, Send } from 'lucide-react';
import { api } from '../api/client';
import { useAuthStore, useSiteStore } from '../store/authStore';
import { useToastStore } from '../components/ui/Toast';
import { hasPermission } from '../utils/permissions';

export function PagesList() {
  const { user } = useAuthStore();
  const { currentSite } = useSiteStore();
  const canCreate = hasPermission(user, 'pages:create');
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

  useEffect(() => {
    loadPages();
  }, [currentSite?._id]);

  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      const { data } = await api.post(`/sites/${currentSite._id}/pages`, {
        title: newTitle,
        path: newPath,
        copyFromPageId: copyFromPageId || undefined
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

      {showNew && (
        <form onSubmit={handleCreate} className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <h2 className="font-bold text-slate-900">Add a New Page</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Page Title</label>
              <input
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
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
              <label className="block text-xs font-semibold text-slate-600 mb-1">Start From Layout (optional)</label>
              <select
                value={copyFromPageId}
                onChange={(e) => setCopyFromPageId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="">Blank page</option>
                {pages.map((p) => (
                  <option key={p._id} value={p._id}>
                    Copy layout from: {p.title}
                  </option>
                ))}
              </select>
            </div>
          </div>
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

      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-slate-500 text-sm">Loading pages...</div>
        ) : pages.length === 0 ? (
          <div className="p-8 text-center text-slate-500 text-sm">No pages yet.</div>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500 uppercase">
                <th className="py-3 px-4">Page Name</th>
                <th className="py-3 px-4">Web Address</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {pages.map((p) => (
                <tr key={p._id} className="hover:bg-slate-50/70">
                  <td className="py-3.5 px-4 font-semibold text-slate-900">{p.title}</td>
                  <td className="py-3.5 px-4 text-slate-500">
                    <div>{p.path}</div>
                    {p.originalUrl && <div className="text-xs text-slate-400 truncate max-w-xs">{p.originalUrl}</div>}
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          p.status === 'published'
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
                    </div>
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="flex items-center justify-end gap-1.5">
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
