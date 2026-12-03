import { useEffect, useState } from 'react';
import { Plus, Trash2, Layers } from 'lucide-react';
import { api } from '../api/client';
import { useSiteStore } from '../store/authStore';
import { useToastStore } from '../components/ui/Toast';

export function Collections() {
  const { currentSite } = useSiteStore();
  const [collections, setCollections] = useState([]);
  const [selected, setSelected] = useState(null);
  const [items, setItems] = useState([]);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newColName, setNewColName] = useState('');
  const addToast = useToastStore((s) => s.addToast);

  const loadCollections = async () => {
    if (!currentSite) return;
    const { data } = await api.get(`/sites/${currentSite._id}/collections`);
    setCollections(data.collections || []);
    if (data.collections?.length && !selected) {
      setSelected(data.collections[0]);
    }
  };

  const loadItems = async (colId) => {
    if (!colId) return;
    const { data } = await api.get(`/collections/${colId}/items`);
    setItems(data.items || []);
  };

  useEffect(() => {
    loadCollections();
  }, [currentSite?._id]);

  useEffect(() => {
    if (selected?._id) loadItems(selected._id);
  }, [selected?._id]);

  const handleCreateCollection = async (e) => {
    e.preventDefault();
    if (!newColName.trim()) return;
    const { data } = await api.post(`/sites/${currentSite._id}/collections`, { name: newColName });
    setNewColName('');
    await loadCollections();
    setSelected(data.collection);
    addToast('New list created!', 'success');
  };

  const handleAddItem = async (e) => {
    e.preventDefault();
    if (!selected || !newTitle.trim()) return;
    await api.post(`/collections/${selected._id}/items`, {
      data: { title: newTitle, description: newDesc }
    });
    setNewTitle('');
    setNewDesc('');
    addToast('Item added!', 'success');
    loadItems(selected._id);
  };

  const handleDeleteItem = async (itemId) => {
    await api.delete(`/collections/${selected._id}/items/${itemId}`);
    addToast('Item removed', 'info');
    loadItems(selected._id);
  };

  if (!currentSite) return <div className="text-slate-500">Select a website first.</div>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Lists & Items</h1>
        <p className="text-sm text-slate-500">Manage repeating content like News, Events, Team Members, or Products.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4">
          <div className="font-bold text-sm text-slate-800">Your Lists</div>
          <div className="space-y-1">
            {collections.map((c) => (
              <button
                key={c._id}
                onClick={() => setSelected(c)}
                className={`w-full text-left px-3 py-2.5 rounded-xl text-sm font-medium flex items-center justify-between ${
                  selected?._id === c._id ? 'bg-brand-50 text-brand-700' : 'hover:bg-slate-50 text-slate-700'
                }`}
              >
                <span className="flex items-center gap-2">
                  <Layers className="w-4 h-4" />
                  {c.name}
                </span>
                <span className="text-xs text-slate-400">{c.itemCount ?? 0}</span>
              </button>
            ))}
          </div>

          <form onSubmit={handleCreateCollection} className="pt-3 border-t border-slate-200 flex gap-2">
            <input
              value={newColName}
              onChange={(e) => setNewColName(e.target.value)}
              placeholder="New list name..."
              className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <button type="submit" className="px-3 py-2 rounded-xl bg-brand-600 text-white text-xs font-semibold">
              Add
            </button>
          </form>
        </div>

        <div className="md:col-span-2 space-y-4">
          {selected ? (
            <>
              <form onSubmit={handleAddItem} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                <div className="font-bold text-sm text-slate-900">Add Item to {selected.name}</div>
                <input
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Title"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
                <textarea
                  rows={2}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Short description"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-semibold"
                >
                  <Plus className="w-4 h-4" /> Add Item
                </button>
              </form>

              <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
                {items.length === 0 ? (
                  <div className="p-6 text-center text-sm text-slate-400">No items in this list yet.</div>
                ) : (
                  items.map((item) => (
                    <div key={item._id} className="p-4 flex items-center justify-between gap-4">
                      <div>
                        <div className="font-semibold text-slate-900 text-sm">{item.data?.title || item.slug}</div>
                        {item.data?.description && (
                          <div className="text-xs text-slate-500 mt-0.5 line-clamp-1">{item.data.description}</div>
                        )}
                      </div>
                      <button onClick={() => handleDeleteItem(item._id)} className="text-slate-400 hover:text-rose-600">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-400 text-sm">
              Select or create a list on the left.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
