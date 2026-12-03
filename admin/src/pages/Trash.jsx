import { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { api } from '../api/client';
import { useSiteStore } from '../store/authStore';
import { useToastStore } from '../components/ui/Toast';

export function Trash() {
  const { currentSite } = useSiteStore();
  const [pages, setPages] = useState([]);
  const addToast = useToastStore((s) => s.addToast);

  const load = async () => {
    if (!currentSite) return;
    const { data } = await api.get(`/sites/${currentSite._id}/trash`);
    setPages(data.pages || []);
  };

  useEffect(() => {
    load();
  }, [currentSite?._id]);

  const restore = async (id) => {
    await api.post(`/pages/${id}/restore`);
    addToast('Page restored!', 'success');
    load();
  };

  if (!currentSite) return <div className="text-slate-500">Select a website first.</div>;

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Trash</h1>
        <p className="text-sm text-slate-500">Deleted pages are kept here so you can restore them anytime.</p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
        {pages.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">Trash is empty.</div>
        ) : (
          pages.map((p) => (
            <div key={p._id} className="p-4 flex items-center justify-between">
              <div>
                <div className="font-semibold text-sm text-slate-900">{p.title}</div>
                <div className="text-xs text-slate-500">{p.path}</div>
              </div>
              <button
                onClick={() => restore(p._id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-brand-50 text-brand-700 text-xs font-semibold"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Restore Page
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
