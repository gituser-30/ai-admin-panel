import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Monitor,
  Tablet,
  Smartphone,
  Save,
  Globe,
  ArrowUp,
  ArrowDown,
  Copy,
  Eye,
  EyeOff,
  Trash2,
  Plus,
  Undo2,
  Palette,
  Send
} from 'lucide-react';
import { api } from '../api/client';
import { useAuthStore, useSiteStore } from '../store/authStore';
import { FieldRenderer } from '../components/editor/FieldRenderer';
import { useToastStore } from '../components/ui/Toast';
import { hasPermission } from '../utils/permissions';

export function PageEditor() {
  const { pageId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const { currentSite } = useSiteStore();
  const addToast = useToastStore((s) => s.addToast);

  const canEditTheme = hasPermission(user, 'theme:update');
  const canEditBlocks = hasPermission(user, 'blocks:update');
  const canPublish = hasPermission(user, 'pages:publish');
  const canSubmitReview = hasPermission(user, 'pages:submit_review');

  const [page, setPage] = useState(null);
  const [allPages, setAllPages] = useState([]);
  const [blocks, setBlocks] = useState([]);
  const [selectedBlockId, setSelectedBlockId] = useState(null);
  const [viewport, setViewport] = useState('desktop');
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [undoStack, setUndoStack] = useState([]);
  const [showAddSection, setShowAddSection] = useState(false);
  const [libraryBlocks, setLibraryBlocks] = useState([]);
  const [iframeKey, setIframeKey] = useState(1);
  const [previewWidth, setPreviewWidth] = useState(800);

  const iframeRef = useRef(null);
  const previewContainerRef = useRef(null);

  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setPreviewWidth(Math.max(320, entry.contentRect.width - 32));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const loadEditor = async () => {
    const { data } = await api.get(`/pages/${pageId}`);
    setPage(data.page);
    setBlocks(data.blocks || []);
    if (data.blocks?.length && !selectedBlockId) {
      setSelectedBlockId(data.blocks[0]._id);
    }
    if (currentSite) {
      const [pagesRes, libRes] = await Promise.all([
        api.get(`/sites/${currentSite._id}/pages`),
        api.get(`/sites/${currentSite._id}/block-library`)
      ]);
      setAllPages(pagesRes.data.pages || []);
      setLibraryBlocks(libRes.data.blocks || []);
    }
  };

  useEffect(() => {
    loadEditor();
  }, [pageId, currentSite?._id]);

  // Listen for click-to-select messages from the live preview iframe
  useEffect(() => {
    const onMessage = (e) => {
      if (e.data?.type === 'AICMS_SELECT_BLOCK' && e.data.blockId) {
        setSelectedBlockId(e.data.blockId);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const selectedBlock = blocks.find((b) => b._id === selectedBlockId);

  const updateField = (key, val) => {
    if (!selectedBlock) return;
    setUndoStack((prev) => [...prev.slice(-15), JSON.stringify(blocks)]);
    setBlocks((prev) =>
      prev.map((b) =>
        b._id === selectedBlock._id ? { ...b, content: { ...b.content, [key]: val } } : b
      )
    );
    setDirty(true);
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const last = JSON.parse(undoStack[undoStack.length - 1]);
    setUndoStack((prev) => prev.slice(0, -1));
    setBlocks(last);
    setDirty(true);
  };

  const saveSelectedBlock = async (blockToSave = selectedBlock) => {
    if (!blockToSave) return;
    setSaving(true);
    try {
      await api.patch(`/blocks/${blockToSave._id}`, {
        content: blockToSave.content,
        hidden: blockToSave.hidden
      });
      setDirty(false);
      setIframeKey((k) => k + 1);
      addToast('Changes saved', 'success');
    } catch (err) {
      addToast(err.response?.data?.error?.message || 'Could not save changes', 'error');
    } finally {
      setSaving(false);
    }
  };

  // Autosave every 10s when dirty
  useEffect(() => {
    if (!dirty || !selectedBlock) return;
    const timer = setTimeout(() => {
      saveSelectedBlock(selectedBlock);
    }, 10000);
    return () => clearTimeout(timer);
  }, [dirty, selectedBlock]);

  const handlePublish = async () => {
    if (dirty && selectedBlock) {
      await saveSelectedBlock(selectedBlock);
    }
    await api.post(`/pages/${pageId}/publish`);
    addToast('Page published live!', 'success');
    loadEditor();
  };

  const moveBlock = async (index, dir) => {
    const newIndex = index + dir;
    if (newIndex < 0 || newIndex >= blocks.length) return;
    const reordered = [...blocks];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(newIndex, 0, moved);
    setBlocks(reordered);
    await api.put(`/pages/${pageId}/blocks`, { blockIds: reordered.map((b) => b._id) });
    setIframeKey((k) => k + 1);
  };

  const toggleHideBlock = async (block) => {
    const updated = { ...block, hidden: !block.hidden };
    setBlocks((prev) => prev.map((b) => (b._id === block._id ? updated : b)));
    await api.patch(`/blocks/${block._id}`, { hidden: updated.hidden });
    setIframeKey((k) => k + 1);
  };

  const duplicateBlock = async (block, idx) => {
    const { data } = await api.post(`/blocks/${block._id}/duplicate`);
    const next = [...blocks];
    next.splice(idx + 1, 0, data.block);
    setBlocks(next);
    await api.put(`/pages/${pageId}/blocks`, { blockIds: next.map((b) => b._id) });
    setSelectedBlockId(data.block._id);
    setIframeKey((k) => k + 1);
    addToast('Section duplicated', 'success');
  };

  const removeBlock = async (block) => {
    if (block.locked) {
      addToast('This section is locked and cannot be removed.', 'error');
      return;
    }
    if (!window.confirm(`Remove section "${block.name}" from this page?`)) return;
    const next = blocks.filter((b) => b._id !== block._id);
    setBlocks(next);
    await api.put(`/pages/${pageId}/blocks`, { blockIds: next.map((b) => b._id) });
    setIframeKey((k) => k + 1);
  };

  const addSectionFromLibrary = async (libBlockId) => {
    const { data } = await api.post(`/blocks/${libBlockId}/duplicate`);
    const next = [...blocks, data.block];
    setBlocks(next);
    await api.put(`/pages/${pageId}/blocks`, { blockIds: next.map((b) => b._id) });
    setSelectedBlockId(data.block._id);
    setShowAddSection(false);
    setIframeKey((k) => k + 1);
    addToast('Section added!', 'success');
  };

  if (!page || !currentSite) {
    return <div className="p-8 text-slate-500">Loading visual editor...</div>;
  }

  const previewUrl = `/sites/${currentSite.domain}${page.path}?preview=${currentSite.previewToken}&editOverlay=1`;
  const desktopScale = viewport === 'desktop' ? Math.min(1, previewWidth / 1440) : 1;
  const targetWidth = viewport === 'desktop' ? 1440 : viewport === 'tablet' ? 768 : 390;

  return (
    <div className="fixed inset-0 z-40 bg-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="h-14 bg-white border-b border-slate-200 px-4 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/pages')}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 px-2.5 py-1.5 rounded-lg hover:bg-slate-100"
          >
            <ArrowLeft className="w-4 h-4" />
            Pages
          </button>
          <div className="h-5 w-px bg-slate-200" />
          <div>
            <div className="text-sm font-bold text-slate-900">{page.title}</div>
            <div className="text-[11px] text-slate-400">{page.path}</div>
          </div>
        </div>

        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
          <button
            onClick={() => setViewport('desktop')}
            className={`p-1.5 rounded-lg ${viewport === 'desktop' ? 'bg-white shadow-sm text-brand-600' : 'text-slate-500'}`}
            title="Desktop view"
          >
            <Monitor className="w-4 h-4" />
          </button>
          <button
            onClick={() => setViewport('tablet')}
            className={`p-1.5 rounded-lg ${viewport === 'tablet' ? 'bg-white shadow-sm text-brand-600' : 'text-slate-500'}`}
            title="Tablet view"
          >
            <Tablet className="w-4 h-4" />
          </button>
          <button
            onClick={() => setViewport('mobile')}
            className={`p-1.5 rounded-lg ${viewport === 'mobile' ? 'bg-white shadow-sm text-brand-600' : 'text-slate-500'}`}
            title="Mobile view"
          >
            <Smartphone className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          {canEditTheme && (
            <button
              onClick={() => navigate('/theme')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-sm text-slate-700 hover:bg-slate-50"
              title="Customize site colors and fonts"
            >
              <Palette className="w-4 h-4" />
              Design
            </button>
          )}
          {canEditBlocks && (
            <>
              <button
                onClick={handleUndo}
                disabled={undoStack.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-sm text-slate-700 disabled:opacity-40 hover:bg-slate-50"
              >
                <Undo2 className="w-4 h-4" />
                Undo
              </button>
              <button
                onClick={() => saveSelectedBlock(selectedBlock)}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-800 hover:bg-slate-50"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Saving...' : dirty ? 'Save Draft *' : 'Saved'}
              </button>
            </>
          )}
          {canPublish ? (
            <button
              onClick={handlePublish}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold"
            >
              <Globe className="w-4 h-4" />
              Publish
            </button>
          ) : canSubmitReview ? (
            <button
              onClick={async () => {
                await api.post(`/pages/${pageId}/submit-review`, {});
                addToast('Submitted for review!', 'success');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold"
            >
              <Send className="w-4 h-4" />
              Submit for Review
            </button>
          ) : null}
        </div>
      </header>

      {/* Main 3-Pane Editor */}
      <div className="flex-1 flex min-h-0">
        {/* Left Sidebar: Sections */}
        <aside className="w-64 bg-white border-r border-slate-200 flex flex-col shrink-0">
          <div className="p-3 border-b border-slate-200 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-700 uppercase">Page Sections</span>
            <button
              onClick={() => setShowAddSection(true)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:text-brand-700"
            >
              <Plus className="w-3.5 h-3.5" /> Add Section
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {blocks.map((b, idx) => (
              <div
                key={b._id}
                onClick={() => setSelectedBlockId(b._id)}
                className={`group p-2.5 rounded-xl border text-sm cursor-pointer transition-colors ${
                  selectedBlockId === b._id
                    ? 'bg-brand-50 border-brand-200 text-brand-900'
                    : 'bg-white border-transparent hover:bg-slate-50 text-slate-700'
                } ${b.hidden ? 'opacity-50' : ''}`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-medium truncate">{b.name}</span>
                  {b.isGlobal && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-500">Shared</span>
                  )}
                </div>
                <div className="mt-1.5 flex items-center gap-1 opacity-70 group-hover:opacity-100">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      moveBlock(idx, -1);
                    }}
                    className="p-1 rounded hover:bg-white"
                    title="Move up"
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      moveBlock(idx, 1);
                    }}
                    className="p-1 rounded hover:bg-white"
                    title="Move down"
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      duplicateBlock(b, idx);
                    }}
                    className="p-1 rounded hover:bg-white"
                    title="Duplicate"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleHideBlock(b);
                    }}
                    className="p-1 rounded hover:bg-white"
                    title={b.hidden ? 'Show' : 'Hide'}
                  >
                    {b.hidden ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      removeBlock(b);
                    }}
                    className="p-1 rounded hover:bg-rose-50 text-rose-500 ml-auto"
                    title="Remove"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </aside>

        {/* Center: Live Preview Frame */}
        <div ref={previewContainerRef} className="flex-1 bg-slate-200/70 p-4 flex justify-center overflow-auto">
          <div
            className="bg-white shadow-xl rounded-xl overflow-hidden transition-all duration-200 h-full relative"
            style={{ width: `${Math.round(targetWidth * desktopScale)}px`, maxWidth: '100%' }}
          >
            <iframe
              key={iframeKey}
              ref={iframeRef}
              src={previewUrl}
              title="Live Page Preview"
              className="border-0 origin-top-left"
              style={{
                width: `${targetWidth}px`,
                height: `${Math.round(100 / desktopScale)}%`,
                transform: `scale(${desktopScale})`
              }}
            />
          </div>
        </div>

        {/* Right Sidebar: Section Content Form */}
        <aside className="w-80 bg-white border-l border-slate-200 flex flex-col shrink-0">
          <div className="p-4 border-b border-slate-200">
            <h2 className="font-bold text-slate-900 text-sm">
              {selectedBlock ? selectedBlock.name : 'Select a section'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Click any part of the page on the left to edit it here.
            </p>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {!selectedBlock ? (
              <div className="text-sm text-slate-400 text-center py-8">
                Click a section on the page to start editing.
              </div>
            ) : selectedBlock.schema?.length === 0 ? (
              <div className="text-sm text-slate-500">This section has no editable text or image fields.</div>
            ) : (
              selectedBlock.schema.map((field) => (
                <FieldRenderer
                  key={field.key}
                  field={field}
                  value={selectedBlock.content?.[field.key]}
                  onChange={(val) => updateField(field.key, val)}
                  pages={allPages}
                  siteId={currentSite._id}
                />
              ))
            )}
          </div>
        </aside>
      </div>

      {/* Add Section Modal */}
      {showAddSection && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 space-y-4 max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Add a Section</h3>
              <button onClick={() => setShowAddSection(false)} className="text-slate-400 hover:text-slate-700">
                Close
              </button>
            </div>
            <div className="overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-3">
              {libraryBlocks.map((lb) => (
                <button
                  key={lb._id}
                  onClick={() => addSectionFromLibrary(lb._id)}
                  className="text-left p-4 rounded-xl border border-slate-200 hover:border-brand-500 hover:bg-brand-50/40 transition-colors"
                >
                  <div className="font-semibold text-sm text-slate-900">{lb.name}</div>
                  <div className="text-xs text-slate-500 capitalize mt-0.5">{lb.type}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
