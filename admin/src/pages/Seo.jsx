import { useEffect, useState } from 'react';
import { Sparkles, Link2, Trash2, Save } from 'lucide-react';
import { api } from '../api/client';
import { useSiteStore } from '../store/authStore';
import { useToastStore } from '../components/ui/Toast';

export function Seo() {
  const { currentSite } = useSiteStore();
  const [pages, setPages] = useState([]);
  const [redirects, setRedirects] = useState([]);
  const [fromPath, setFromPath] = useState('');
  const [toPath, setToPath] = useState('');
  const [brokenLinks, setBrokenLinks] = useState(null);
  const addToast = useToastStore((s) => s.addToast);

  const load = async () => {
    if (!currentSite) return;
    const { data } = await api.get(`/sites/${currentSite._id}/seo`);
    setPages(data.pages || []);
    setRedirects(data.redirects || []);
  };

  useEffect(() => {
    load();
  }, [currentSite?._id]);

  const savePageSeo = async (p) => {
    await api.patch(`/pages/${p._id}`, { seo: p.seo });
    addToast(`Updated Google info for ${p.title}`, 'success');
  };

  const suggestSeo = async (p) => {
    try {
      const { data } = await api.post('/ai/seo', { pageTitle: p.title, pageText: p.seo?.metaDescription || p.title });
      if (data.result) {
        setPages((prev) =>
          prev.map((item) =>
            item._id === p._id
              ? { ...item, seo: { ...item.seo, metaTitle: data.result.metaTitle, metaDescription: data.result.metaDescription } }
              : item
          )
        );
      }
    } catch (err) {
      addToast(err.response?.data?.error?.message || 'AI helper unavailable', 'error');
    }
  };

  const addRedirect = async (e) => {
    e.preventDefault();
    await api.post(`/sites/${currentSite._id}/redirects`, { fromPath, toPath });
    setFromPath('');
    setToPath('');
    addToast('Redirect added!', 'success');
    load();
  };

  const checkLinks = async () => {
    const { data } = await api.get(`/sites/${currentSite._id}/link-check`);
    setBrokenLinks(data.broken || []);
  };

  if (!currentSite) return <div className="text-slate-500">Your website is not set up yet. Please contact the NKTT web administrator.</div>;

  return (
    <div className="space-y-8 max-w-5xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Google & Sharing</h1>
          <p className="text-sm text-slate-500">Control how your pages appear in Google search results and social media.</p>
        </div>
        <button
          onClick={checkLinks}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm font-medium hover:bg-slate-50"
        >
          <Link2 className="w-4 h-4" />
          Check for Broken Links
        </button>
      </div>

      {brokenLinks !== null && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 text-sm">
          {brokenLinks.length === 0 ? (
            <span className="text-emerald-700 font-medium">All internal links look good!</span>
          ) : (
            <div className="space-y-1 text-amber-700">
              <div className="font-semibold">Found {brokenLinks.length} broken internal link(s):</div>
              {brokenLinks.map((b, i) => (
                <div key={i} className="text-xs">
                  {b.blockName}: {b.url}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="space-y-4">
        {pages.map((p) => (
          <div key={p._id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="font-bold text-slate-900">
                {p.title} <span className="text-xs font-normal text-slate-400">({p.path})</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => suggestSeo(p)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-violet-50 text-violet-700 text-xs font-semibold"
                >
                  <Sparkles className="w-3.5 h-3.5" /> AI Suggest
                </button>
                <button
                  onClick={() => savePageSeo(p)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand-600 text-white text-xs font-semibold"
                >
                  <Save className="w-3.5 h-3.5" /> Save
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Google Title</label>
                <input
                  value={p.seo?.metaTitle || ''}
                  onChange={(e) =>
                    setPages((prev) =>
                      prev.map((item) => (item._id === p._id ? { ...item, seo: { ...item.seo, metaTitle: e.target.value } } : item))
                    )
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Google Description</label>
                <input
                  value={p.seo?.metaDescription || ''}
                  onChange={(e) =>
                    setPages((prev) =>
                      prev.map((item) =>
                        item._id === p._id ? { ...item, seo: { ...item.seo, metaDescription: e.target.value } } : item
                      )
                    )
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
              <div className="text-[11px] text-slate-400 mb-1">Google Preview</div>
              <div className="text-blue-700 font-medium text-sm">{p.seo?.metaTitle || p.title}</div>
              <div className="text-emerald-700 text-xs">{currentSite.domain}{p.path}</div>
              <div className="text-slate-600 text-xs mt-0.5">{p.seo?.metaDescription || 'No description set yet.'}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
        <h2 className="font-bold text-slate-900">Page Redirects (Old Address → New Address)</h2>
        <form onSubmit={addRedirect} className="flex flex-wrap gap-3">
          <input
            required
            value={fromPath}
            onChange={(e) => setFromPath(e.target.value)}
            placeholder="/old-page"
            className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-sm"
          />
          <input
            required
            value={toPath}
            onChange={(e) => setToPath(e.target.value)}
            placeholder="/new-page"
            className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-sm"
          />
          <button type="submit" className="px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold">
            Add Redirect
          </button>
        </form>
        <div className="divide-y divide-slate-100">
          {redirects.map((r) => (
            <div key={r._id} className="py-2.5 flex items-center justify-between text-sm">
              <span>
                <strong>{r.fromPath}</strong> → {r.toPath}
              </span>
              <button
                onClick={async () => {
                  await api.delete(`/redirects/${r._id}`);
                  load();
                }}
                className="text-slate-400 hover:text-rose-600"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
