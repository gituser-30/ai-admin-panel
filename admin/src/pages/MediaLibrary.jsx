import { useEffect, useState } from 'react';
import { Upload, Search, Trash2, RefreshCw } from 'lucide-react';
import { api } from '../api/client';
import { useSiteStore } from '../store/authStore';
import { useToastStore } from '../components/ui/Toast';

export function MediaLibrary() {
  const { currentSite } = useSiteStore();
  const [media, setMedia] = useState([]);
  const [query, setQuery] = useState('');
  const addToast = useToastStore((s) => s.addToast);

  const load = async (q = '') => {
    if (!currentSite) return;
    const { data } = await api.get(`/sites/${currentSite._id}/media`, { params: { q } });
    setMedia(data.media || []);
  };

  useEffect(() => {
    load();
  }, [currentSite?._id]);

  const handleUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    for (const file of files) {
      const fd = new FormData();
      fd.append('file', file);
      await api.post(`/sites/${currentSite._id}/media`, fd);
    }
    addToast(`Uploaded ${files.length} file(s)`, 'success');
    load(query);
  };

  const handleReplace = async (mediaId, file) => {
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    await api.post(`/media/${mediaId}/replace`, fd);
    addToast('Picture replaced everywhere on the site!', 'success');
    load(query);
  };

  const handleDelete = async (mediaId) => {
    if (!window.confirm('Delete this file permanently?')) return;
    await api.delete(`/media/${mediaId}`);
    addToast('File deleted', 'info');
    load(query);
  };

  if (!currentSite) return <div className="text-slate-500">Your website is not set up yet. Please contact the NKTT web administrator.</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Pictures & Files</h1>
          <p className="text-sm text-slate-500">Upload new pictures or replace existing ones across your whole site.</p>
        </div>
        <label className="inline-flex items-center gap-2 bg-brand-600 hover:bg-brand-700 text-white font-semibold px-4 py-2.5 rounded-xl cursor-pointer">
          <Upload className="w-4 h-4" />
          Upload Pictures
          <input type="file" multiple accept="image/*,application/pdf" onChange={handleUpload} className="hidden" />
        </label>
      </div>

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            load(e.target.value);
          }}
          placeholder="Search pictures by name or description..."
          className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm"
        />
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {media.map((m) => (
          <div key={m._id} className="bg-white rounded-2xl border border-slate-200 overflow-hidden flex flex-col">
            <div className="h-36 bg-slate-100 flex items-center justify-center overflow-hidden">
              {m.mimeType?.startsWith('image/') ? (
                <img src={m.url} alt={m.alt || m.originalFilename} className="w-full h-full object-cover" />
              ) : (
                <span className="text-xs font-semibold text-slate-500 uppercase">{m.mimeType}</span>
              )}
            </div>
            <div className="p-3 flex-1 flex flex-col justify-between gap-2">
              <div className="text-xs font-medium text-slate-800 truncate">{m.originalFilename || m.filename}</div>
              <div className="flex items-center justify-between gap-2 pt-1">
                <label className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 cursor-pointer hover:underline">
                  <RefreshCw className="w-3 h-3" />
                  Replace
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    onChange={(e) => handleReplace(m._id, e.target.files?.[0])}
                    className="hidden"
                  />
                </label>
                <button onClick={() => handleDelete(m._id)} className="text-slate-400 hover:text-rose-600">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
