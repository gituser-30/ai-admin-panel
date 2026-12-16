import { useEffect, useState } from 'react';
import { RotateCcw, History as HistoryIcon } from 'lucide-react';
import { api } from '../api/client';
import { useSiteStore } from '../store/authStore';
import { useToastStore } from '../components/ui/Toast';

export function History() {
  const { currentSite } = useSiteStore();
  const [versions, setVersions] = useState([]);
  const addToast = useToastStore((s) => s.addToast);

  useEffect(() => {
    if (!currentSite) return;
    api.get('/versions', { params: { siteId: currentSite._id } }).then(({ data }) => {
      setVersions(data.versions || []);
    });
  }, [currentSite?._id]);

  const handleRestore = async (ver) => {
    if (!window.confirm(`Restore "${ver.note || 'this version'}"?`)) return;
    await api.post(`/versions/${ver._id}/restore`);
    addToast('Restored successfully!', 'success');
  };

  if (!currentSite) return <div className="text-slate-500">Your website is not set up yet. Please contact the NKTT web administrator.</div>;

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">History & Undo</h1>
        <p className="text-sm text-slate-500">Go back to any earlier version of a page, section, or the original version.</p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
        {versions.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">No saved history yet.</div>
        ) : (
          versions.map((v) => (
            <div key={v._id} className="p-4 flex items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <HistoryIcon className="w-5 h-5 text-slate-400 mt-0.5" />
                <div>
                  <div className="font-semibold text-sm text-slate-900">
                    {v.note || 'Saved change'}
                    {v.isOriginalClone && (
                      <span className="ml-2 px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 text-[11px]">
                        Original version
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-500">
                    {new Date(v.createdAt).toLocaleString()} {v.createdBy?.name ? `• by ${v.createdBy.name}` : ''}
                  </div>
                </div>
              </div>
              <button
                onClick={() => handleRestore(v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restore
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
