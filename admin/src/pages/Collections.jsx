import { useEffect, useState } from 'react';
import {
  Plus,
  Trash2,
  Layers,
  Edit2,
  ArrowUp,
  ArrowDown,
  Globe,
  EyeOff,
  Check,
  X,
  LayoutGrid,
  Upload
} from 'lucide-react';
import { api } from '../api/client';
import { useAuthStore, useSiteStore } from '../store/authStore';
import { useToastStore } from '../components/ui/Toast';
import { hasPermission } from '../utils/permissions';
import { useConfirm } from '@/components/common/confirm';
import { ErrorState } from '@/components/common/ErrorState';
import { errorText } from '@/components/content/helpers';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

const EMPTY_ITEM = { title: '', description: '', date: '', url: '', image: '' };

export function Collections() {
  const { user } = useAuthStore();
  const { currentSite } = useSiteStore();
  const addToast = useToastStore((s) => s.addToast);
  const confirm = useConfirm();
  useDocumentTitle('Lists');
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const attempt = async (fn, failMsg) => {
    if (busy) return false;
    setBusy(true);
    try { await fn(); return true; } catch (err) { addToast(errorText(err, failMsg), 'error'); return false; } finally { setBusy(false); }
  };
  const canPublishItem = hasPermission(user, 'collection_items:publish');
  const canUpdateList = hasPermission(user, 'collections:update');

  const canCreateList = hasPermission(user, 'collections:create');
  const canDeleteList = hasPermission(user, 'collections:delete');
  const canCreateItem = hasPermission(user, 'collection_items:create');
  const canUpdateItem = hasPermission(user, 'collection_items:update');
  const canDeleteItem = hasPermission(user, 'collection_items:delete');

  const [collections, setCollections] = useState([]);
  const [selected, setSelected] = useState(null);
  const [items, setItems] = useState([]);
  const [pages, setPages] = useState([]);

  const [newColName, setNewColName] = useState('');
  const [newItem, setNewItem] = useState(EMPTY_ITEM);

  const [editingItemId, setEditingItemId] = useState(null);
  const [editItemData, setEditItemData] = useState(EMPTY_ITEM);

  const [showPlaceModal, setShowPlaceModal] = useState(false);
  const [targetPageId, setTargetPageId] = useState('');
  const [targetLayout, setTargetLayout] = useState('cards');

  const loadCollections = async () => {
    if (!currentSite) return;
    setLoadError('');
    let colRes; let pagesRes;
    try {
      [colRes, pagesRes] = await Promise.all([
        api.get(`/sites/${currentSite._id}/collections`),
        api.get(`/sites/${currentSite._id}/pages`).catch(() => ({ data: { pages: [] } }))
      ]);
    } catch (err) {
      setLoadError(errorText(err, 'We could not load the lists.'));
      return;
    }
    const list = colRes.data.collections || [];
    setCollections(list);
    setPages(pagesRes.data.pages || []);
    if (pagesRes.data.pages?.length && !targetPageId) {
      setTargetPageId(pagesRes.data.pages[0]._id);
    }
    if (list.length > 0) {
      const stillExists = list.find((c) => c._id === selected?._id);
      setSelected(stillExists || list[0]);
    } else {
      setSelected(null);
    }
  };

  const loadItems = async (colId) => {
    if (!colId) return;
    try {
      const { data } = await api.get(`/collections/${colId}/items`);
      setItems(data.items || []);
    } catch (err) {
      setItems([]);
      addToast(errorText(err, 'We could not load the items.'), 'error');
    }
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
    await attempt(async () => {
      const { data } = await api.post(`/sites/${currentSite._id}/collections`, { name: newColName.trim() });
      setNewColName('');
      await loadCollections();
      setSelected(data.collection);
      addToast('New list created!', 'success');
    }, 'Could not create the list.');
  };

  const handleDeleteCollection = async (col) => {
    if (!(await confirm({ title: 'Delete this list?', description: `"${col.name}" and all its items will be deleted. Pages that show this list will lose it.`, confirmLabel: 'Delete list', destructive: true }))) return;
    if (await attempt(() => api.delete(`/collections/${col._id}`), 'Could not delete the list.')) {
      addToast('List deleted', 'info');
      loadCollections();
    }
  };

  const handleUploadImage = async (file, setter) => {
    if (!file || !currentSite) return;
    const formData = new FormData();
    formData.append('file', file);
    try {
      const { data } = await api.post(`/sites/${currentSite._id}/media`, formData);
      setter((prev) => ({ ...prev, image: data.media.url }));
      addToast('Picture uploaded!', 'success');
    } catch (err) {
      addToast(errorText(err, 'Upload failed.'), 'error');
    }
  };

  const handleAddItem = async (e) => {
    e.preventDefault();
    if (!selected || !newItem.title.trim()) return;
    await attempt(async () => {
      await api.post(`/collections/${selected._id}/items`, { data: newItem });
      setNewItem(EMPTY_ITEM);
      addToast(canPublishItem ? 'Item added!' : 'Item saved as a draft. Someone with publishing rights must make it live.', 'success');
      await Promise.all([loadItems(selected._id), loadCollections()]);
    }, 'Could not add the item.');
  };

  const handleSaveEdit = async (itemId) => {
    if (await attempt(() => api.patch(`/collections/${selected._id}/items/${itemId}`, { data: editItemData }), 'Could not save the item.')) {
      setEditingItemId(null);
      addToast('Item updated!', 'success');
      loadItems(selected._id);
    }
  };

  const handleToggleStatus = async (item) => {
    const nextStatus = item.status === 'published' ? 'draft' : 'published';
    if (await attempt(() => api.patch(`/collections/${selected._id}/items/${item._id}`, { status: nextStatus }), 'Could not change the item.')) {
      addToast(nextStatus === 'published' ? 'Item is now Live' : 'Item hidden (Draft)', 'info');
      loadItems(selected._id);
    }
  };

  const handleMoveItem = async (idx, dir) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= items.length) return;
    const reordered = [...items];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(nextIdx, 0, moved);
    const before = items;
    setItems(reordered);
    const ok = await attempt(() => api.post(`/collections/${selected._id}/items/reorder`, {
      itemIds: reordered.map((i) => i._id)
    }), 'Could not save the new order.');
    if (!ok) setItems(before);
  };

  const handleDeleteItem = async (itemId) => {
    if (!(await confirm({ title: 'Delete this item?', description: 'It will disappear from the list and from any page that shows it.', confirmLabel: 'Delete item', destructive: true }))) return;
    if (await attempt(() => api.delete(`/collections/${selected._id}/items/${itemId}`), 'Could not delete the item.')) {
      addToast('Item removed', 'info');
      await Promise.all([loadItems(selected._id), loadCollections()]);
    }
  };

  const handlePlaceOnPage = async (e) => {
    e.preventDefault();
    if (!selected || !targetPageId) return;
    if (await attempt(() => api.post(`/collections/${selected._id}/add-to-page`, {
      pageId: targetPageId,
      layout: targetLayout
    }), 'Could not add the list to the page.')) {
      setShowPlaceModal(false);
      addToast(`"${selected.name}" added to page! Future edits will auto-update it.`, 'success');
    }
  };

  if (!currentSite) return <div className="text-slate-500">Your website is not set up yet. Please contact the NKTT web administrator.</div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Lists &amp; Items</h1>
          <p className="text-sm text-slate-500">
            Manage repeating content (News, Notices, Faculty, Events, Products) and place them on any page.
          </p>
        </div>
        {selected && canUpdateList && (
          <button
            type="button"
            onClick={() => setShowPlaceModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold"
          >
            <LayoutGrid className="w-4 h-4" />
            Place List on a Page
          </button>
        )}
      </div>

      {loadError && <ErrorState message={loadError} onRetry={loadCollections} />}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Left: Lists */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-4 lg:sticky lg:top-6 lg:max-h-[calc(100vh-8rem)] lg:overflow-y-auto">
          <div className="font-bold text-sm text-slate-800">Your Lists</div>
          <div className="space-y-1">
            {collections.length === 0 ? (
              <div className="text-xs text-slate-400 py-4 text-center">No lists yet. Create one below.</div>
            ) : (
              collections.map((c) => (
                <div
                  key={c._id}
                  onClick={() => setSelected(c)}
                  className={`group w-full text-left px-3 py-2.5 rounded-xl text-sm font-medium flex items-center justify-between cursor-pointer ${
                    selected?._id === c._id ? 'bg-brand-50 text-brand-700' : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Layers className="w-4 h-4 shrink-0" />
                    <span className="truncate">{c.name}</span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-slate-400">{c.itemCount ?? 0}</span>
                    {canDeleteList && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteCollection(c);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-1 rounded text-rose-500 hover:bg-rose-50"
                        title="Delete list"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {canCreateList && (
            <form onSubmit={handleCreateCollection} className="pt-3 border-t border-slate-200 flex gap-2">
              <input
                value={newColName}
                onChange={(e) => setNewColName(e.target.value)}
                placeholder="New list name (e.g. Notices)"
                className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
              <button type="submit" disabled={busy} className="px-3 py-2 rounded-xl bg-brand-600 text-white text-xs font-semibold">
                Add
              </button>
            </form>
          )}
        </div>

        {/* Right: Items */}
        <div className="lg:col-span-2 space-y-4">
          {selected ? (
            <>
              {canCreateItem && (
                <form onSubmit={handleAddItem} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                  <div className="font-bold text-sm text-slate-900">Add Item to {selected.name}</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      required
                      value={newItem.title}
                      onChange={(e) => setNewItem((p) => ({ ...p, title: e.target.value }))}
                      placeholder="Title (required)"
                      className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                    <input
                      value={newItem.date}
                      onChange={(e) => setNewItem((p) => ({ ...p, date: e.target.value }))}
                      placeholder="Date or label (optional, e.g. Dec 2026)"
                      className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <textarea
                    rows={2}
                    value={newItem.description}
                    onChange={(e) => setNewItem((p) => ({ ...p, description: e.target.value }))}
                    placeholder="Short description"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      value={newItem.url}
                      onChange={(e) => setNewItem((p) => ({ ...p, url: e.target.value }))}
                      placeholder="Link URL (optional, e.g. /notices)"
                      className="px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                    <div className="flex items-center gap-2">
                      <input
                        value={newItem.image}
                        onChange={(e) => setNewItem((p) => ({ ...p, image: e.target.value }))}
                        placeholder="Picture URL (or upload →)"
                        className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-sm"
                      />
                      <label className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-medium cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleUploadImage(e.target.files?.[0], setNewItem)}
                        />
                      </label>
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold"
                  >
                    <Plus className="w-4 h-4" /> Add Item
                  </button>
                </form>
              )}

              <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
                {items.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-400">No items in this list yet.</div>
                ) : (
                  items.map((item, idx) => (
                    <div key={item._id} className="p-4">
                      {editingItemId === item._id ? (
                        <div className="space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              value={editItemData.title}
                              onChange={(e) => setEditItemData((p) => ({ ...p, title: e.target.value }))}
                              placeholder="Title"
                              className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
                            />
                            <input
                              value={editItemData.date}
                              onChange={(e) => setEditItemData((p) => ({ ...p, date: e.target.value }))}
                              placeholder="Date / label"
                              className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                          <textarea
                            rows={2}
                            value={editItemData.description}
                            onChange={(e) => setEditItemData((p) => ({ ...p, description: e.target.value }))}
                            placeholder="Description"
                            className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
                          />
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              value={editItemData.url}
                              onChange={(e) => setEditItemData((p) => ({ ...p, url: e.target.value }))}
                              placeholder="Link URL"
                              className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
                            />
                            <div className="flex items-center gap-2">
                              <input
                                value={editItemData.image}
                                onChange={(e) => setEditItemData((p) => ({ ...p, image: e.target.value }))}
                                placeholder="Picture URL"
                                className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
                              />
                              <label className="px-2.5 py-1.5 rounded-lg border bg-slate-50 text-xs cursor-pointer">
                                Upload
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={(e) => handleUploadImage(e.target.files?.[0], setEditItemData)}
                                />
                              </label>
                            </div>
                          </div>
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingItemId(null)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs"
                            >
                              <X className="w-3.5 h-3.5" /> Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveEdit(item._id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand-600 text-white text-xs font-semibold"
                            >
                              <Check className="w-3.5 h-3.5" /> Save
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex items-start gap-3 min-w-0">
                            {item.data?.image && (
                              <img
                                src={item.data.image}
                                alt=""
                                className="w-12 h-12 rounded-lg object-cover border shrink-0"
                              />
                            )}
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-slate-900 text-sm truncate">
                                  {item.data?.title || item.slug}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                    item.status === 'published'
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : 'bg-amber-50 text-amber-700'
                                  }`}
                                >
                                  {item.status === 'published' ? 'Live' : 'Draft'}
                                </span>
                              </div>
                              {item.data?.description && (
                                <div className="text-xs text-slate-500 mt-0.5 line-clamp-2">{item.data.description}</div>
                              )}
                              <div className="text-[11px] text-slate-400 mt-1 flex flex-wrap gap-3">
                                {item.data?.date && <span>{item.data.date}</span>}
                                {item.data?.url && <span>{item.data.url}</span>}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {canUpdateItem && (
                              <>
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => handleMoveItem(idx, -1)}
                                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                                  title="Move up"
                                >
                                  <ArrowUp className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  disabled={idx >= items.length - 1}
                                  onClick={() => handleMoveItem(idx, 1)}
                                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                                  title="Move down"
                                >
                                  <ArrowDown className="w-4 h-4" />
                                </button>
                                {canPublishItem && <button
                                  type="button"
                                  onClick={() => handleToggleStatus(item)}
                                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                                  title={item.status === 'published' ? 'Hide (set Draft)' : 'Publish Live'}
                                >
                                  {item.status === 'published' ? (
                                    <EyeOff className="w-4 h-4" />
                                  ) : (
                                    <Globe className="w-4 h-4" />
                                  )}
                                </button>}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingItemId(item._id);
                                    setEditItemData({
                                      title: item.data?.title || '',
                                      description: item.data?.description || '',
                                      date: item.data?.date || '',
                                      url: item.data?.url || '',
                                      image: item.data?.image || ''
                                    });
                                  }}
                                  className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
                                  title="Edit item"
                                >
                                  <Edit2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                            {canDeleteItem && (
                              <button
                                type="button"
                                onClick={() => handleDeleteItem(item._id)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                                title="Delete item"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      )}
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

      {/* Place List on a Page Modal */}
      {showPlaceModal && selected && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handlePlaceOnPage} className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Place &quot;{selected.name}&quot; on a Page</h3>
              <button type="button" onClick={() => setShowPlaceModal(false)} className="text-sm text-slate-500">
                Close
              </button>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Choose Page</label>
              <select
                value={targetPageId}
                onChange={(e) => setTargetPageId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                {pages.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.title} ({p.path})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Display Style</label>
              <select
                value={targetLayout}
                onChange={(e) => setTargetLayout(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                <option value="cards">Cards Grid (with pictures)</option>
                <option value="list">Clean List (stacked rows)</option>
                <option value="table">Notice / Data Table</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold"
            >
              Add to Page
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
