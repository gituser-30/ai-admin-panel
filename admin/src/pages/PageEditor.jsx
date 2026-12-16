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
  Send,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  ExternalLink,
  Pencil
} from 'lucide-react';
import { api } from '../api/client';
import { useAuthStore, useSiteStore } from '../store/authStore';
import { FieldRenderer } from '../components/editor/FieldRenderer';
import { ElementInspector } from '../components/editor/ElementInspector';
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
  const [addTab, setAddTab] = useState('templates');
  const [sectionTemplates, setSectionTemplates] = useState([]);
  const [libraryBlocks, setLibraryBlocks] = useState([]);
  const [selectedElement, setSelectedElement] = useState(null);
  const [rightTab, setRightTab] = useState('fields');
  const [domBusy, setDomBusy] = useState(false);
  const [iframeKey, setIframeKey] = useState(1);
  const [previewWidth, setPreviewWidth] = useState(800);
  const [showSectionsSidebar, setShowSectionsSidebar] = useState(true);
  const [sectionSearch, setSectionSearch] = useState('');
  const [fieldSearch, setFieldSearch] = useState('');
  const [addSectionSearch, setAddSectionSearch] = useState('');
  const [showPageSettings, setShowPageSettings] = useState(false);
  const [editPageTitle, setEditPageTitle] = useState('');
  const [editPagePath, setEditPagePath] = useState('');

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
      const [pagesRes, libRes, tplRes] = await Promise.all([
        api.get(`/sites/${currentSite._id}/pages`),
        api.get(`/sites/${currentSite._id}/block-library`),
        api.get('/section-templates')
      ]);
      setAllPages(pagesRes.data.pages || []);
      setLibraryBlocks(libRes.data.blocks || []);
      setSectionTemplates(tplRes.data.templates || []);
    }
  };

  useEffect(() => {
    loadEditor();
  }, [pageId, currentSite?._id]);

  // Listen for click-to-select & inline-edit messages from the live preview iframe
  useEffect(() => {
    const onMessage = async (e) => {
      if (e.data?.type === 'AICMS_SELECT_ELEMENT' && e.data.blockId) {
        setSelectedBlockId(e.data.blockId);
        setSelectedElement({
          blockId: e.data.blockId,
          elementPath: e.data.elementPath,
          info: e.data.info
        });
        setRightTab('element');
      } else if (e.data?.type === 'AICMS_INLINE_TEXT_SAVE' && e.data.blockId) {
        try {
          const { data } = await api.post(`/blocks/${e.data.blockId}/dom-action`, {
            action: 'update_element',
            elementPath: e.data.elementPath,
            updates: { text: e.data.text }
          });
          setBlocks((prev) => prev.map((b) => (b._id === data.block._id ? data.block : b)));
          setIframeKey((k) => k + 1);
          addToast('Text updated!', 'success');
        } catch (err) {
          addToast(err.response?.data?.error?.message || 'Could not save text', 'error');
        }
      } else if (e.data?.type === 'AICMS_SELECT_BLOCK' && e.data.blockId) {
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

  const getSmartInsertIndex = () => {
    if (selectedBlockId) {
      const selIdx = blocks.findIndex((b) => b._id === selectedBlockId);
      if (selIdx !== -1 && blocks[selIdx].type !== 'footer') {
        return selIdx + 1;
      }
    }
    const footerIdx = blocks.findIndex((b) => b.type === 'footer');
    return footerIdx !== -1 ? footerIdx : blocks.length;
  };

  const addSectionFromLibrary = async (libBlockId) => {
    const { data } = await api.post(`/blocks/${libBlockId}/duplicate`);
    const insertIdx = getSmartInsertIndex();
    const next = [...blocks];
    next.splice(insertIdx, 0, data.block);
    setBlocks(next);
    await api.put(`/pages/${pageId}/blocks`, { blockIds: next.map((b) => b._id) });
    setSelectedBlockId(data.block._id);
    setShowAddSection(false);
    setAddSectionSearch('');
    setIframeKey((k) => k + 1);
    addToast('Section added!', 'success');
  };

  const addSectionFromTemplate = async (templateKey) => {
    const insertIdx = getSmartInsertIndex();
    const { data } = await api.post('/blocks', {
      siteId: currentSite._id,
      pageId,
      templateKey,
      insertIndex: insertIdx
    });
    const next = [...blocks];
    next.splice(insertIdx, 0, data.block);
    setBlocks(next);
    setSelectedBlockId(data.block._id);
    setShowAddSection(false);
    setAddSectionSearch('');
    setIframeKey((k) => k + 1);
    addToast('New section added!', 'success');
  };

  const handleDomAction = async (action, extra = {}) => {
    if (!selectedElement?.blockId) return;
    setDomBusy(true);
    try {
      const { data } = await api.post(`/blocks/${selectedElement.blockId}/dom-action`, {
        action,
        elementPath: selectedElement.elementPath,
        ...extra
      });
      setBlocks((prev) => prev.map((b) => (b._id === data.block._id ? data.block : b)));
      if (action.startsWith('delete_')) {
        setSelectedElement(null);
      }
      setIframeKey((k) => k + 1);
      addToast('Page updated!', 'success');
    } catch (err) {
      addToast(err.response?.data?.error?.message || 'Could not update item', 'error');
    } finally {
      setDomBusy(false);
    }
  };

  const handleSectionStyle = async (styles) => {
    if (!selectedBlock) return;
    setDomBusy(true);
    try {
      const { data } = await api.post(`/blocks/${selectedBlock._id}/dom-action`, {
        action: 'update_section_style',
        updates: { styles }
      });
      setBlocks((prev) => prev.map((b) => (b._id === data.block._id ? data.block : b)));
      setIframeKey((k) => k + 1);
      addToast('Section style updated!', 'success');
    } catch (err) {
      addToast(err.response?.data?.error?.message || 'Could not update section style', 'error');
    } finally {
      setDomBusy(false);
    }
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
      <header className="h-16 bg-white border-b border-[#E2E8F0] px-5 flex items-center justify-between gap-4 shrink-0 shadow-sm">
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
            <div className="flex items-center gap-1.5">
              <div className="text-sm font-bold text-slate-900">{page.title}</div>
              <button
                type="button"
                onClick={() => {
                  setEditPageTitle(page.title || '');
                  setEditPagePath(page.path || '');
                  setShowPageSettings(true);
                }}
                title="Edit page title or web address"
                className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <a
                href={`/sites/${currentSite.domain}${page.path}`}
                target="_blank"
                rel="noopener noreferrer"
                title="Open live page in new tab"
                className="p-1 rounded text-slate-400 hover:text-blue-600 hover:bg-blue-50"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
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
        {showSectionsSidebar ? (
          <aside className="w-64 bg-white border-r border-[#E2E8F0] flex flex-col shrink-0">
            <div className="px-4 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between gap-2 bg-[#F8FAFC]">
              <span className="text-[11px] font-bold text-[#17365D] uppercase tracking-wider">Page Sections</span>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setShowAddSection(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#2563EB] text-white text-xs font-semibold hover:bg-blue-700 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" /> Add
                </button>
                <button
                  type="button"
                  onClick={() => setShowSectionsSidebar(false)}
                  title="Close Page Sections"
                  className="p-1.5 rounded-lg text-[#64748B] hover:text-[#1E293B] hover:bg-slate-200/70 transition-colors"
                >
                  <PanelLeftClose className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="px-3 py-2 border-b border-[#E2E8F0] bg-white">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={sectionSearch}
                  onChange={(e) => setSectionSearch(e.target.value)}
                  placeholder="Find a section..."
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
            {blocks
              .map((b, idx) => ({ b, idx }))
              .filter(({ b }) =>
                !sectionSearch.trim() ||
                (b.name || '').toLowerCase().includes(sectionSearch.toLowerCase()) ||
                (b.type || '').toLowerCase().includes(sectionSearch.toLowerCase())
              )
              .map(({ b, idx }) => (
              <div
                key={b._id}
                onClick={() => setSelectedBlockId(b._id)}
                className={`group p-3 rounded-xl border text-sm cursor-pointer transition-all duration-150 ${
                  selectedBlockId === b._id
                    ? 'bg-blue-50/80 border-[#2563EB] text-[#17365D] shadow-sm'
                    : 'bg-white border-[#E2E8F0] hover:border-slate-300 hover:bg-slate-50 text-[#1E293B]'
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
        ) : (
          <div className="w-11 bg-white border-r border-[#E2E8F0] flex flex-col items-center py-3 shrink-0">
            <button
              type="button"
              onClick={() => setShowSectionsSidebar(true)}
              title="Open Page Sections"
              className="p-2 rounded-lg text-[#17365D] hover:bg-blue-50 hover:text-[#2563EB] transition-colors"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          </div>
        )}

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

        {/* Right Sidebar: Selected Item + Section Content Form */}
        <aside className={`${showSectionsSidebar ? 'w-[420px]' : 'w-[520px]'} bg-[#F5F7FA] border-l border-[#E2E8F0] flex flex-col shrink-0 transition-all duration-200`}>
          <div className="p-4 bg-white border-b border-[#E2E8F0] space-y-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB] mb-0.5">
                Section Editor
              </div>
              <h2 className="font-bold text-[#1E293B] text-base truncate">
                {selectedBlock ? selectedBlock.name : 'Select a section'}
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5 leading-relaxed">
                Click any text, photo, or button in the preview to edit it, or double-click text to type directly.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-1.5 bg-[#F1F5F9] p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setRightTab('element')}
                className={`py-2 rounded-lg text-xs font-semibold transition-all ${
                  rightTab === 'element'
                    ? 'bg-[#2563EB] text-white shadow-sm'
                    : 'text-[#64748B] hover:text-[#1E293B]'
                }`}
              >
                Selected Item
              </button>
              <button
                type="button"
                onClick={() => setRightTab('fields')}
                className={`py-2 rounded-lg text-xs font-semibold transition-all ${
                  rightTab === 'fields'
                    ? 'bg-[#2563EB] text-white shadow-sm'
                    : 'text-[#64748B] hover:text-[#1E293B]'
                }`}
              >
                All Section Fields
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {rightTab === 'element' ? (
              <ElementInspector
                selectedElement={selectedElement}
                pages={allPages}
                siteId={currentSite._id}
                busy={domBusy}
                onAction={handleDomAction}
              />
            ) : !selectedBlock ? (
              <div className="text-sm text-slate-400 text-center py-8">
                Click a section on the page to start editing.
              </div>
            ) : (
              <>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="text-xs font-bold text-slate-700 uppercase">Section Background &amp; Spacing</div>
                  <div className="flex items-center gap-2">
                    <label className="text-xs text-slate-600 flex-1">Background Color</label>
                    <input
                      type="color"
                      defaultValue="#ffffff"
                      onChange={(e) => handleSectionStyle({ backgroundColor: e.target.value })}
                      className="w-8 h-7 rounded border border-slate-300 cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => handleSectionStyle({ backgroundColor: '' })}
                      className="text-[11px] px-2 py-1 rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                    >
                      Reset
                    </button>
                  </div>
                </div>

                {selectedBlock.schema?.length === 0 ? (
                  <div className="text-sm text-slate-500">
                    Click any item on the preview and use the &quot;Selected Item&quot; tab to edit it.
                  </div>
                ) : (
                  <>
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={fieldSearch}
                        onChange={(e) => setFieldSearch(e.target.value)}
                        placeholder="Search fields or text (e.g. NAAC, title, link)..."
                        className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </div>
                    {selectedBlock.schema
                      .filter((field) => {
                        if (!fieldSearch.trim()) return true;
                        const q = fieldSearch.toLowerCase();
                        const valStr = JSON.stringify(selectedBlock.content?.[field.key] || '').toLowerCase();
                        return (
                          (field.label || '').toLowerCase().includes(q) ||
                          (field.key || '').toLowerCase().includes(q) ||
                          valStr.includes(q)
                        );
                      })
                      .map((field) => (
                        <FieldRenderer
                          key={field.key}
                          field={field}
                          value={selectedBlock.content?.[field.key]}
                          onChange={(val) => updateField(field.key, val)}
                          pages={allPages}
                          siteId={currentSite._id}
                        />
                      ))}
                  </>
                )}
              </>
            )}
          </div>
        </aside>
      </div>

      {/* Add Section Modal */}
      {showAddSection && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 max-h-[82vh] flex flex-col">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Add a Section to This Page</h3>
              <button onClick={() => setShowAddSection(false)} className="text-sm text-slate-500 hover:text-slate-800">
                Close
              </button>
            </div>

            <div className="flex gap-2 border-b border-slate-200 pb-2">
              <button
                type="button"
                onClick={() => setAddTab('templates')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  addTab === 'templates' ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                Ready-Made Sections
              </button>
              <button
                type="button"
                onClick={() => setAddTab('library')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  addTab === 'library' ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                Reuse Existing Section ({libraryBlocks.length})
              </button>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={addSectionSearch}
                onChange={(e) => setAddSectionSearch(e.target.value)}
                placeholder="Search sections (e.g. table, gallery, form, notice, faculty)..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            <div className="overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-3">
              {addTab === 'templates'
                ? sectionTemplates
                    .filter((tpl) => {
                      if (!addSectionSearch.trim()) return true;
                      const q = addSectionSearch.toLowerCase();
                      return tpl.name.toLowerCase().includes(q) || tpl.description.toLowerCase().includes(q);
                    })
                    .map((tpl) => (
                    <button
                      key={tpl.key}
                      onClick={() => addSectionFromTemplate(tpl.key)}
                      className="text-left p-4 rounded-xl border border-slate-200 hover:border-brand-500 hover:bg-brand-50/40 transition-colors"
                    >
                      <div className="font-semibold text-sm text-slate-900">{tpl.name}</div>
                      <div className="text-xs text-slate-500 mt-1">{tpl.description}</div>
                    </button>
                  ))
                : libraryBlocks
                    .filter((lb) => {
                      if (!addSectionSearch.trim()) return true;
                      const q = addSectionSearch.toLowerCase();
                      return (lb.name || '').toLowerCase().includes(q) || (lb.type || '').toLowerCase().includes(q);
                    })
                    .map((lb) => (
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

      {/* Quick Page Title & URL Modal */}
      {showPageSettings && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const { data } = await api.patch(`/pages/${pageId}`, {
                  title: editPageTitle.trim(),
                  path: editPagePath.trim()
                });
                setPage(data.page);
                setShowPageSettings(false);
                addToast('Page details updated!', 'success');
              } catch (err) {
                addToast(err.response?.data?.error?.message || 'Could not update page', 'error');
              }
            }}
            className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl"
          >
            <h3 className="text-lg font-bold text-slate-900">Page Title &amp; Web Address</h3>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Page Title</label>
              <input
                required
                value={editPageTitle}
                onChange={(e) => setEditPageTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Web Address (URL Path)</label>
              <input
                required
                value={editPagePath}
                onChange={(e) => setEditPagePath(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowPageSettings(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#2563EB] text-white text-xs font-semibold"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
