import { useEffect, useState } from 'react';
import { Plus, ArrowUp, ArrowDown, Trash2, Save } from 'lucide-react';
import { api } from '../api/client';
import { useSiteStore } from '../store/authStore';
import { useToastStore } from '../components/ui/Toast';

export function Menus() {
  const { currentSite } = useSiteStore();
  const [menu, setMenu] = useState(null);
  const [items, setItems] = useState([]);
  const [label, setLabel] = useState('');
  const [url, setUrl] = useState('');
  const addToast = useToastStore((s) => s.addToast);

  useEffect(() => {
    if (!currentSite) return;
    api.get(`/sites/${currentSite._id}/menus`).then(({ data }) => {
      const main = data.menus?.[0];
      setMenu(main || null);
      setItems(main?.items || []);
    });
  }, [currentSite?._id]);

  const addItem = (e) => {
    e.preventDefault();
    if (!label.trim() || !url.trim()) return;
    setItems((prev) => [...prev, { id: Date.now().toString(), label, url, linkType: 'url' }]);
    setLabel('');
    setUrl('');
  };

  const move = (idx, dir) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= items.length) return;
    const copy = [...items];
    const [m] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, m);
    setItems(copy);
  };

  const saveMenu = async () => {
    if (menu) {
      await api.patch(`/menus/${menu._id}`, { items });
    } else {
      const { data } = await api.post(`/sites/${currentSite._id}/menus`, { name: 'main', items });
      setMenu(data.menu);
    }
    addToast('Menu saved!', 'success');
  };

  if (!currentSite) return <div className="text-slate-500">Select a website first.</div>;

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Navigation Menus</h1>
          <p className="text-sm text-slate-500">Reorder or add links in your website&apos;s top navigation bar.</p>
        </div>
        <button
          onClick={saveMenu}
          className="inline-flex items-center gap-2 bg-brand-600 hover:bg-brand-700 text-white font-semibold px-4 py-2.5 rounded-xl"
        >
          <Save className="w-4 h-4" />
          Save Menu
        </button>
      </div>

      <form onSubmit={addItem} className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap gap-3">
        <input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Link text (e.g. Services)"
          className="flex-1 min-w-[160px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
        />
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="Destination (e.g. /services)"
          className="flex-1 min-w-[160px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
        />
        <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold">
          <Plus className="w-4 h-4" /> Add Link
        </button>
      </form>

      <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
        {items.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">No menu links yet.</div>
        ) : (
          items.map((item, idx) => (
            <div key={item.id || idx} className="p-4 flex items-center justify-between gap-4">
              <div>
                <div className="font-semibold text-sm text-slate-900">{item.label}</div>
                <div className="text-xs text-slate-500">{item.url}</div>
              </div>
              <div className="flex items-center gap-1">
                <button onClick={() => move(idx, -1)} className="p-1.5 rounded-lg hover:bg-slate-100">
                  <ArrowUp className="w-4 h-4" />
                </button>
                <button onClick={() => move(idx, 1)} className="p-1.5 rounded-lg hover:bg-slate-100">
                  <ArrowDown className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                  className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
