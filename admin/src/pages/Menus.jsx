import { useEffect, useState } from 'react';
import {
  Plus,
  ArrowUp,
  ArrowDown,
  Trash2,
  Save,
  ChevronRight,
  ChevronDown,
  Edit2,
  Check,
  X,
  CornerDownRight,
  CornerUpLeft,
  RefreshCw,
  ExternalLink,
  FolderPlus
} from 'lucide-react';
import { api } from '../api/client';
import { useSiteStore, useAuthStore } from '../store/authStore';
import { useToastStore } from '../components/ui/Toast';
import { useConfirm } from '@/components/common/confirm';
import { ErrorState } from '@/components/common/ErrorState';
import { getErrorMessage } from '@/lib/api';
import { hasPermission } from '@/utils/permissions';
import { useUnsavedGuard } from '@/components/settings/useUnsavedGuard';

function makeId() {
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

// Recursive tree helpers
function updateTreeNode(list, targetId, updater) {
  return list.map((item) => {
    if (item.id === targetId) {
      return updater(item);
    }
    if (item.children?.length) {
      return { ...item, children: updateTreeNode(item.children, targetId, updater) };
    }
    return item;
  });
}

function deleteTreeNode(list, targetId) {
  return list
    .filter((item) => item.id !== targetId)
    .map((item) =>
      item.children?.length ? { ...item, children: deleteTreeNode(item.children, targetId) } : item
    );
}

function insertAfterNode(list, targetId, newItem) {
  const out = [];
  for (const item of list) {
    out.push(
      item.children?.length
        ? { ...item, children: insertAfterNode(item.children, targetId, newItem) }
        : item
    );
    if (item.id === targetId) {
      out.push(newItem);
    }
  }
  return out;
}

function insertChildNode(list, parentId, newItem) {
  return updateTreeNode(list, parentId, (item) => ({
    ...item,
    children: [...(item.children || []), newItem]
  }));
}

function moveSibling(list, targetId, dir) {
  const idx = list.findIndex((i) => i.id === targetId);
  if (idx !== -1) {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= list.length) return list;
    const copy = [...list];
    const [moved] = copy.splice(idx, 1);
    copy.splice(nextIdx, 0, moved);
    return copy;
  }
  return list.map((item) =>
    item.children?.length ? { ...item, children: moveSibling(item.children, targetId, dir) } : item
  );
}

function indentNode(list, targetId) {
  const idx = list.findIndex((i) => i.id === targetId);
  if (idx > 0) {
    const copy = [...list];
    const [moved] = copy.splice(idx, 1);
    const prev = copy[idx - 1];
    copy[idx - 1] = { ...prev, children: [...(prev.children || []), moved] };
    return copy;
  }
  return list.map((item) =>
    item.children?.length ? { ...item, children: indentNode(item.children, targetId) } : item
  );
}

function outdentNode(list, targetId) {
  const out = [];
  for (const item of list) {
    const childIdx = (item.children || []).findIndex((c) => c.id === targetId);
    if (childIdx !== -1) {
      const updatedChildren = [...item.children];
      const [promoted] = updatedChildren.splice(childIdx, 1);
      out.push({ ...item, children: updatedChildren });
      out.push(promoted);
    } else {
      out.push(
        item.children?.length ? { ...item, children: outdentNode(item.children, targetId) } : item
      );
    }
  }
  return out;
}

function flattenOptions(list, depth = 0) {
  const res = [];
  for (const item of list) {
    res.push({ id: item.id, label: `${'— '.repeat(depth)}${item.label}` });
    if (item.children?.length) {
      res.push(...flattenOptions(item.children, depth + 1));
    }
  }
  return res;
}

function MenuTreeItem({
  item,
  index,
  siblingCount,
  depth,
  pages,
  expanded,
  onToggleExpand,
  onEditSave,
  onAddSubmenu,
  onAddAfter,
  onMove,
  onIndent,
  onOutdent,
  onDelete,
  canEdit = true
}) {
  const [editing, setEditing] = useState(false);
  const [editLabel, setEditLabel] = useState(item.label || '');
  const [editUrl, setEditUrl] = useState(item.url || '#');
  const [editNewTab, setEditNewTab] = useState(Boolean(item.newTab));

  const [addingMode, setAddingMode] = useState(null); // 'child' | 'after' | null
  const [quickLabel, setQuickLabel] = useState('');
  const [quickUrl, setQuickUrl] = useState('');

  const confirm = useConfirm();
  const hasChildren = Array.isArray(item.children) && item.children.length > 0;
  const isExpanded = expanded[item.id] ?? depth === 0;

  const handleQuickAdd = (e) => {
    e.preventDefault();
    if (!quickLabel.trim()) return;
    const newItem = {
      id: makeId(),
      label: quickLabel.trim(),
      url: quickUrl.trim() || '#',
      newTab: false,
      children: []
    };
    if (addingMode === 'child') {
      onAddSubmenu(item.id, newItem);
    } else {
      onAddAfter(item.id, newItem);
    }
    setQuickLabel('');
    setQuickUrl('');
    setAddingMode(null);
  };

  return (
    <div className={depth > 0 ? 'ml-6 pl-3 border-l-2 border-slate-200' : ''}>
      <div className="p-3 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition-colors mb-2">
        {editing ? (
          <div className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Menu Text</label>
                <input
                  value={editLabel}
                  onChange={(e) => setEditLabel(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Pick a Page (optional)</label>
                <select
                  value={pages.some((p) => p.path === editUrl) ? editUrl : '__custom__'}
                  onChange={(e) => {
                    if (e.target.value !== '__custom__') setEditUrl(e.target.value);
                  }}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="__custom__">Custom URL / Dropdown Only (#)</option>
                  {pages.map((p) => (
                    <option key={p._id} value={p.path}>
                      {p.title} ({p.path})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <input
                value={editUrl}
                onChange={(e) => setEditUrl(e.target.value)}
                placeholder="/about or https://... or #"
                className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
              />
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={editNewTab}
                  onChange={(e) => setEditNewTab(e.target.checked)}
                  className="rounded"
                />
                Open in new tab
              </label>
              <div className="flex items-center gap-1.5 ml-auto">
                <button
                  type="button"
                  onClick={() => {
                    onEditSave(item.id, {
                      label: editLabel.trim() || item.label,
                      url: editUrl.trim() || '#',
                      newTab: editNewTab
                    });
                    setEditing(false);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand-600 text-white text-xs font-semibold"
                >
                  <Check className="w-3.5 h-3.5" /> Apply
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs text-slate-600"
                >
                  <X className="w-3.5 h-3.5" /> Cancel
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {hasChildren ? (
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => onToggleExpand(item.id, depth === 0)}
                  className="p-1 rounded hover:bg-slate-100 text-slate-500"
                  title={isExpanded ? 'Collapse sub-menus' : 'Expand sub-menus'}
                >
                  {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                </button>
              ) : (
                <span className="w-6 shrink-0" />
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-sm text-slate-900 truncate">{item.label}</span>
                  {item.isHomeIcon && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">Icon</span>
                  )}
                  {hasChildren && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-brand-50 text-brand-700 font-medium">
                      {item.children.length} sub-item{item.children.length > 1 ? 's' : ''}
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-400 truncate max-w-xs">{item.url || '#'}</div>
              </div>
            </div>

            {canEdit && <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setAddingMode(addingMode === 'child' ? null : 'child')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-brand-50 text-brand-700 hover:bg-brand-100 text-xs font-medium"
                title="Add a sub-menu inside this item"
              >
                <FolderPlus className="w-3.5 h-3.5" /> + Sub-Menu
              </button>
              <button
                type="button"
                onClick={() => setAddingMode(addingMode === 'after' ? null : 'after')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 text-xs font-medium"
                title="Add another menu item right after this one"
              >
                <Plus className="w-3.5 h-3.5" /> Beside
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditLabel(item.label || '');
                  setEditUrl(item.url || '#');
                  setEditNewTab(Boolean(item.newTab));
                  setEditing(true);
                }}
                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
                title="Edit text or link"
                aria-label="Edit text or link"
              >
                <Edit2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={index === 0}
                onClick={() => onMove(item.id, -1)}
                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                title="Move up / left"
                aria-label="Move up / left"
              >
                <ArrowUp className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={index >= siblingCount - 1}
                onClick={() => onMove(item.id, 1)}
                className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                title="Move down / right"
                aria-label="Move down / right"
              >
                <ArrowDown className="w-3.5 h-3.5" />
              </button>
              {index > 0 && (
                <button
                  type="button"
                  onClick={() => onIndent(item.id)}
                  className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
                  title="Make this a sub-menu of the item above"
                  aria-label="Make this a sub-menu of the item above"
                >
                  <CornerDownRight className="w-3.5 h-3.5" />
                </button>
              )}
              {depth > 0 && (
                <button
                  type="button"
                  onClick={() => onOutdent(item.id)}
                  className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
                  title="Move out to parent level"
                  aria-label="Move out to parent level"
                >
                  <CornerUpLeft className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                aria-label={`Remove ${item.label}`}
                onClick={async () => {
                  const ok = await confirm({ title: `Remove "${item.label}"?`, description: hasChildren ? 'Its sub-menus are removed too. Nothing changes on the website until you save.' : 'Nothing changes on the website until you save.', confirmLabel: 'Remove', destructive: true });
                  if (ok) onDelete(item.id);
                }}
                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                title="Delete"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>}
          </div>
        )}

        {/* Quick inline Add Sub-Menu / Add Beside form */}
        {addingMode && (
          <form onSubmit={handleQuickAdd} className="mt-3 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-brand-700">
              {addingMode === 'child' ? `New sub-menu inside "${item.label}":` : `New item right after "${item.label}":`}
            </span>
            <input
              autoFocus
              required
              value={quickLabel}
              onChange={(e) => setQuickLabel(e.target.value)}
              placeholder="Menu text"
              className="flex-1 min-w-[140px] px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
            />
            <select
              value={pages.some((p) => p.path === quickUrl) ? quickUrl : '__custom__'}
              onChange={(e) => {
                if (e.target.value !== '__custom__') setQuickUrl(e.target.value);
              }}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white max-w-[180px]"
            >
              <option value="__custom__">Custom URL / #</option>
              {pages.map((p) => (
                <option key={p._id} value={p.path}>
                  {p.title}
                </option>
              ))}
            </select>
            <input
              value={quickUrl}
              onChange={(e) => setQuickUrl(e.target.value)}
              placeholder="/page-url or #"
              className="flex-1 min-w-[140px] px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
            />
            <button type="submit" className="px-3 py-1.5 rounded-lg bg-brand-600 text-white text-xs font-semibold">
              Add
            </button>
            <button
              type="button"
              onClick={() => setAddingMode(null)}
              className="px-2.5 py-1.5 rounded-lg border text-xs text-slate-600"
            >
              Cancel
            </button>
          </form>
        )}
      </div>

      {hasChildren && isExpanded && (
        <div className="space-y-1">
          {item.children.map((child, cIdx) => (
            <MenuTreeItem
              key={child.id || cIdx}
              item={child}
              index={cIdx}
              siblingCount={item.children.length}
              depth={depth + 1}
              pages={pages}
              expanded={expanded}
              onToggleExpand={onToggleExpand}
              onEditSave={onEditSave}
              onAddSubmenu={onAddSubmenu}
              onAddAfter={onAddAfter}
              onMove={onMove}
              onIndent={onIndent}
              onOutdent={onOutdent}
              onDelete={onDelete}
              canEdit={canEdit}
            />
          ))}
        </div>
      )}
    </div>
  );
}

const MENU_DISPLAY_NAMES = {
  main: 'Main Navigation Bar',
  'top-bar': 'Top Utility Bar'
};

export function Menus() {
  const { user } = useAuthStore();
  const { currentSite } = useSiteStore();
  const confirm = useConfirm();
  const canEdit = hasPermission(user, 'menus:write');
  const [loadError, setLoadError] = useState('');
  const [menus, setMenus] = useState([]);
  const [activeMenuId, setActiveMenuId] = useState(null);
  const [items, setItems] = useState([]);
  const [pages, setPages] = useState([]);
  const [expanded, setExpanded] = useState({});
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  // Top add form
  const [label, setLabel] = useState('');
  const [url, setUrl] = useState('');
  const [newTab, setNewTab] = useState(false);
  const [placement, setPlacement] = useState('end'); // 'end' | 'start' | 'after:<id>' | 'child:<id>'
  const addToast = useToastStore((s) => s.addToast);

  const loadData = async () => {
    if (!currentSite) return;
    setLoadError('');
    let menusRes;
    let pagesRes;
    try {
      [menusRes, pagesRes] = await Promise.all([
        api.get(`/sites/${currentSite._id}/menus`),
        api.get(`/sites/${currentSite._id}/pages`)
      ]);
    } catch (err) {
      setLoadError(getErrorMessage(err, 'We could not load the menus.'));
      return;
    }
    const list = menusRes.data.menus || [];
    setMenus(list);
    setPages(pagesRes.data.pages || []);

    const active = list.find((m) => m._id === activeMenuId) || list.find((m) => m.name === 'main') || list[0];
    if (active) {
      setActiveMenuId(active._id);
      setItems(active.items || []);
    } else {
      setActiveMenuId(null);
      setItems([]);
    }
    setDirty(false);
  };

  useEffect(() => {
    loadData();
  }, [currentSite?._id]);
  useUnsavedGuard(dirty);

  const selectMenuTab = async (menuObj) => {
    if (dirty && !(await confirm({ title: 'Discard unsaved menu changes?', description: 'You changed this menu but did not save. Switching menus loses those changes.', confirmLabel: 'Discard and switch', destructive: true }))) return;
    setActiveMenuId(menuObj._id);
    setItems(menuObj.items || []);
    setDirty(false);
  };

  const addItem = (e) => {
    e.preventDefault();
    if (!label.trim()) return;
    const newItem = {
      id: makeId(),
      label: label.trim(),
      url: url.trim() || '#',
      newTab,
      children: []
    };

    if (placement === 'start') {
      setItems((prev) => [newItem, ...prev]);
    } else if (placement.startsWith('after:') && !flattenOptions(items).some((n) => n.id === placement.slice(6))) {
      setItems((prev) => [...prev, newItem]);
    } else if (placement.startsWith('child:') && !flattenOptions(items).some((n) => n.id === placement.slice(6))) {
      setItems((prev) => [...prev, newItem]);
    } else if (placement.startsWith('after:')) {
      const targetId = placement.slice(6);
      setItems((prev) => insertAfterNode(prev, targetId, newItem));
    } else if (placement.startsWith('child:')) {
      const parentId = placement.slice(6);
      setItems((prev) => insertChildNode(prev, parentId, newItem));
      setExpanded((prev) => ({ ...prev, [parentId]: true }));
    } else {
      setItems((prev) => [...prev, newItem]);
    }

    setLabel('');
    setUrl('');
    setNewTab(false);
    setPlacement('end');
    setDirty(true);
  };

  const saveMenu = async () => {
    setSaving(true);
    try {
      let syncedBlocks = 0;
      if (activeMenuId) {
        const { data } = await api.patch(`/menus/${activeMenuId}`, { items });
        syncedBlocks = data.syncedBlocks || 0;
        setMenus((prev) => prev.map((m) => (m._id === activeMenuId ? data.menu : m)));
      } else {
        const { data } = await api.post(`/sites/${currentSite._id}/menus`, { name: 'main', items });
        syncedBlocks = data.syncedBlocks || 0;
        setActiveMenuId(data.menu._id);
        setMenus([data.menu]);
      }
      setDirty(false);
      addToast(
        syncedBlocks > 0
          ? `Menu saved and updated across ${syncedBlocks} navigation bar(s) on your live website!`
          : 'Menu saved!',
        'success'
      );
    } catch (err) {
      addToast(err.response?.data?.error?.message || 'Could not save menu', 'error');
    } finally {
      setSaving(false);
    }
  };

  const reimportFromSite = async () => {
    if (!(await confirm({ title: 'Replace the saved menus?', description: 'This replaces your saved menus with the links currently in the page header. Any menu changes you made will be lost.', confirmLabel: 'Replace menus', destructive: true }))) return;
    let data;
    try {
      ({ data } = await api.post(`/sites/${currentSite._id}/menus/import`));
    } catch (err) {
      addToast(getErrorMessage(err, 'Could not reload the menus.'), 'error');
      return;
    }
    const list = data.menus || [];
    setMenus(list);
    const active = list.find((m) => m.name === 'main') || list[0];
    if (active) {
      setActiveMenuId(active._id);
      setItems(active.items || []);
    }
    setDirty(false);
    addToast('Menus imported from your website!', 'success');
  };

  if (loadError) return <ErrorState title="We could not load the menus" message={loadError} onRetry={loadData} />;
  if (!currentSite) return <div className="text-slate-500">Your website is not set up yet. Please contact the NKTT web administrator.</div>;

  const flatNodes = flattenOptions(items);

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Navigation &amp; Sub-Menus</h1>
          <p className="text-sm text-slate-500">
            Add, reorder, edit, or nest sub-menus anywhere — changes update your live website automatically.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {user?.role === 'superadmin' && (
          <button
            type="button"
            onClick={reimportFromSite}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="w-4 h-4" /> Reload menu from page header
          </button>
          )}
          <a
            href={`/sites/${currentSite.domain}/`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <ExternalLink className="w-4 h-4" /> View Live
          </a>
          {canEdit && <button
            onClick={saveMenu}
            disabled={saving}
            className="inline-flex items-center gap-2 bg-brand-600 hover:bg-brand-700 text-white font-semibold px-4 py-2 rounded-xl disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Publishing...' : dirty ? 'Save & Publish *' : 'Saved'}
          </button>}
        </div>
      </div>

      {/* Menu Tabs */}
      {menus.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {menus.map((m) => (
            <button
              key={m._id}
              type="button"
              onClick={() => selectMenuTab(m)}
              className={`px-4 py-2 rounded-xl text-sm font-semibold border transition-colors ${
                m._id === activeMenuId
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {MENU_DISPLAY_NAMES[m.name] || m.name} ({m.items?.length || 0})
            </button>
          ))}
        </div>
      )}

      {/* Add Menu Item Anywhere */}
      {canEdit && <form onSubmit={addItem} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
        <div className="text-sm font-bold text-slate-900">Add a New Menu Item Anywhere</div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label htmlFor="add-label" className="block text-xs font-semibold text-slate-600 mb-1">Menu Text</label>
            <input
              id="add-label"
              required
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="e.g. Scholarships or Gallery"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Link to a Page</label>
            <select
              value={pages.some((p) => p.path === url) ? url : '__custom__'}
              onChange={(e) => {
                if (e.target.value !== '__custom__') setUrl(e.target.value);
              }}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
            >
              <option value="__custom__">Custom URL or Dropdown Only (#)</option>
              {pages.map((p) => (
                <option key={p._id} value={p.path}>
                  {p.title} ({p.path})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Where to Place It</label>
            <select
              value={placement}
              onChange={(e) => setPlacement(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
            >
              <option value="end">At the end of the menu</option>
              <option value="start">At the beginning of the menu</option>
              {flatNodes.map((n) => (
                <option key={`after:${n.id}`} value={`after:${n.id}`}>
                  Right after: {n.label}
                </option>
              ))}
              {flatNodes.map((n) => (
                <option key={`child:${n.id}`} value={`child:${n.id}`}>
                  As Sub-Menu inside: {n.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="Custom web address (e.g. /about, https://..., or # if it only opens a sub-menu)"
            className="flex-1 min-w-[240px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
          />
          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
            <input
              type="checkbox"
              checked={newTab}
              onChange={(e) => setNewTab(e.target.checked)}
              className="rounded"
            />
            Open in new tab
          </label>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold"
          >
            <Plus className="w-4 h-4" /> Add Menu Item
          </button>
        </div>
      </form>}

      {/* Menu Tree */}
      <div className="space-y-2">
        {items.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-400">
            No menu links yet. Add your first menu item.
          </div>
        ) : (
          items.map((item, idx) => (
            <MenuTreeItem
              key={item.id || idx}
              item={item}
              index={idx}
              siblingCount={items.length}
              depth={0}
              pages={pages}
              expanded={expanded}
              onToggleExpand={(id, defaultOpen) => setExpanded((prev) => ({ ...prev, [id]: !(prev[id] ?? defaultOpen) }))}
              onEditSave={(id, patch) => {
                setItems((prev) => updateTreeNode(prev, id, (n) => ({ ...n, ...patch })));
                setDirty(true);
              }}
              onAddSubmenu={(parentId, newItem) => {
                setItems((prev) => insertChildNode(prev, parentId, newItem));
                setExpanded((prev) => ({ ...prev, [parentId]: true }));
                setDirty(true);
              }}
              onAddAfter={(targetId, newItem) => {
                setItems((prev) => insertAfterNode(prev, targetId, newItem));
                setDirty(true);
              }}
              onMove={(id, dir) => {
                setItems((prev) => moveSibling(prev, id, dir));
                setDirty(true);
              }}
              onIndent={(id) => {
                setItems((prev) => indentNode(prev, id));
                setDirty(true);
              }}
              onOutdent={(id) => {
                setItems((prev) => outdentNode(prev, id));
                setDirty(true);
              }}
              onDelete={(id) => {
                setItems((prev) => deleteTreeNode(prev, id));
                setDirty(true);
              }}
              canEdit={canEdit}
            />
          ))
        )}
      </div>
    </div>
  );
}
