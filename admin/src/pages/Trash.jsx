import { useEffect, useState } from 'react';
import { RotateCcw, Trash2, FileText, Globe, Clock, CheckCircle2 } from 'lucide-react';
import { api } from '../api/client';
import { useAuthStore, useSiteStore } from '../store/authStore';
import { useToastStore } from '../components/ui/Toast';
import { hasPermission } from '../utils/permissions';

export function Trash() {
  const { user } = useAuthStore();
  const { currentSite } = useSiteStore();
  const canDelete = hasPermission(user, 'pages:delete');
  const [pages, setPages] = useState([]);
  const [loading, setLoading] = useState(true);
  const addToast = useToastStore((s) => s.addToast);

  const load = async () => {
    if (!currentSite) return;
    setLoading(true);
    try {
      const { data } = await api.get(`/sites/${currentSite._id}/trash`);
      setPages(data.pages || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [currentSite?._id]);

  const restore = async (id) => {
    await api.post(`/pages/${id}/restore`);
    addToast('Page restored!', 'success');
    load();
  };

  const permanentDelete = async (p) => {
    if (!window.confirm(`Permanently delete "${p.title}"? This cannot be undone.`)) return;
    await api.delete(`/pages/${p._id}/permanent`);
    addToast('Page permanently deleted', 'info');
    load();
  };

  if (!currentSite) return <div className="text-[#64748B]">Your website is not set up yet. Please contact the NKTT web administrator.</div>;

  return (
    <div className="max-w-5xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-100 text-[#DC2626] flex items-center justify-center shrink-0 shadow-sm">
            <Trash2 className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl font-extrabold tracking-tight text-[#1E293B]">
                Trash &amp; Recovery
              </h1>
              <span className="px-2.5 py-0.5 rounded-full bg-white border border-[#E2E8F0] text-xs font-bold text-[#64748B]">
                {pages.length}
              </span>
            </div>
            <p className="text-sm text-[#64748B] mt-0.5">
              Deleted pages are safely stored here so you can restore them anytime.
            </p>
          </div>
        </div>
      </div>

      {/* Table Card */}
      <div className="bg-white rounded-2xl border border-[#E2E8F0] shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-[#17365D]">
            Deleted Pages
          </span>
          <span className="text-xs text-[#64748B]">
            Restored pages return as drafts
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-slate-50/80 text-[11px] font-bold text-[#64748B] uppercase tracking-wider">
                <th className="py-3.5 px-6">Page</th>
                <th className="py-3.5 px-4">Web Address</th>
                <th className="py-3.5 px-4">Deleted On</th>
                <th className="py-3.5 px-6 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={4} className="py-10 text-center text-xs text-[#64748B]">
                    Loading deleted pages...
                  </td>
                </tr>
              ) : pages.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-12 text-center">
                    <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-[#16A34A] flex items-center justify-center mx-auto mb-3">
                      <CheckCircle2 className="w-6 h-6" />
                    </div>
                    <div className="text-sm font-semibold text-[#1E293B]">Trash is empty</div>
                    <div className="text-xs text-[#64748B] mt-0.5">
                      No deleted pages in {currentSite.name}.
                    </div>
                  </td>
                </tr>
              ) : (
                pages.map((p) => (
                  <tr key={p._id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-6">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg bg-slate-100 text-[#17365D] flex items-center justify-center shrink-0">
                          <FileText className="w-4 h-4" />
                        </div>
                        <span className="font-semibold text-[#1E293B]">{p.title}</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center gap-1.5 text-xs text-[#64748B] font-mono">
                        <Globe className="w-3.5 h-3.5 text-slate-400" />
                        {p.path}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center gap-1.5 text-xs text-[#64748B]">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        {p.deletedAt ? new Date(p.deletedAt).toLocaleString() : '—'}
                      </span>
                    </td>
                    <td className="py-3.5 px-6 text-right">
                      <div className="inline-flex items-center justify-end gap-2">
                        <button
                          onClick={() => restore(p._id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 hover:-translate-y-0.5 active:translate-y-0 text-white text-xs font-semibold shadow-sm transition-all duration-150"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Restore Page
                        </button>
                        {canDelete && (
                          <button
                            onClick={() => permanentDelete(p)}
                            title="Delete permanently"
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 hover:bg-rose-100 text-[#DC2626] text-xs font-semibold transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
