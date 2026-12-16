import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Monitor,
  Tablet,
  Smartphone,
  Save,
  Globe,
  Undo2,
  Palette,
  Send,
  PanelLeftOpen,
  Search,
  ExternalLink,
  Pencil
} from 'lucide-react';
import { api } from '@/api/client';
import { useAuthStore, useSiteStore } from '@/store/authStore';
import { FieldRenderer } from '@/components/editor/FieldRenderer';
import { ElementInspector } from '@/components/editor/ElementInspector';
import { SectionList } from '@/components/editor/SectionList';
import { AddSectionDialog } from '@/components/editor/AddSectionDialog';
import { PageSettingsDialog } from '@/components/editor/PageSettingsDialog';
import { LeaveDialog } from '@/components/editor/LeaveDialog';
import { DebouncedColorInput } from '@/components/editor/DebouncedColorInput';
import { useBlockDrafts } from '@/components/editor/useBlockDrafts';
import { usePreviewMessages } from '@/components/editor/usePreviewMessages';
import { describeError, sectionBackground, VIEWPORT_WIDTH } from '@/components/editor/editorUtils';
import { useConfirm } from '@/components/common/confirm';
import { ErrorState } from '@/components/common/ErrorState';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { addToast } from '@/components/ui/Toast';
import { hasPermission } from '@/utils/permissions';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

export function PageEditor() {
  const { pageId } = useParams();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const user = useAuthStore((s) => s.user);
  const currentSite = useSiteStore((s) => s.currentSite);

  const canEditTheme = hasPermission(user, 'theme:update');
  const canEditBlocks = hasPermission(user, 'blocks:update');
  const canPublish = hasPermission(user, 'pages:publish');
  const canSubmitReview = hasPermission(user, 'pages:submit_review');
  const canAddSection = hasPermission(user, 'blocks:create') || canEditBlocks;

  const drafts = useBlockDrafts();
  const { blocks, dirtyIds, saving } = drafts;
  const hasUnsaved = dirtyIds.length > 0;

  const [page, setPage] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [allPages, setAllPages] = useState([]);
  const [selectedBlockId, setSelectedBlockId] = useState(null);
  const [selectedElement, setSelectedElement] = useState(null);
  const [rightTab, setRightTab] = useState('fields');
  const [viewport, setViewport] = useState('desktop');
  const [showAddSection, setShowAddSection] = useState(false);
  const [sectionTemplates, setSectionTemplates] = useState([]);
  const [libraryBlocks, setLibraryBlocks] = useState([]);
  const [domBusy, setDomBusy] = useState(false);
  const [structBusy, setStructBusy] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [iframeKey, setIframeKey] = useState(1);
  const [previewWidth, setPreviewWidth] = useState(800);
  const [showSectionsSidebar, setShowSectionsSidebar] = useState(true);
  const [sectionSearch, setSectionSearch] = useState('');
  const [fieldSearch, setFieldSearch] = useState('');
  const [showPageSettings, setShowPageSettings] = useState(false);
  const [leaveTarget, setLeaveTarget] = useState(null);
  const [leaveBusy, setLeaveBusy] = useState(false);

  const iframeRef = useRef(null);
  const previewContainerRef = useRef(null);
  const loadSeq = useRef(0);
  const guardPushed = useRef(false);
  const hasUnsavedRef = useRef(false);
  hasUnsavedRef.current = hasUnsaved;
  const autosaveFailed = useRef(false);

  useDocumentTitle(page ? `Editing ${page.title}` : 'Page editor');

  const reloadPreview = () => setIframeKey((k) => k + 1);

  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) setPreviewWidth(Math.max(320, entry.contentRect.width - 32));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [page]);

  const loadEditor = useCallback(async () => {
    const seq = ++loadSeq.current;
    try {
      const { data } = await api.get(`/pages/${pageId}`);
      if (seq !== loadSeq.current) return;
      setPage(data.page);
      drafts.load(data.blocks || []);
      setSelectedBlockId((prev) =>
        prev && (data.blocks || []).some((b) => b._id === prev) ? prev : data.blocks?.[0]?._id || null
      );
      setLoadError('');
    } catch (err) {
      if (seq !== loadSeq.current) return;
      setLoadError(describeError(err, 'We could not open this page.'));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageId]);

  useEffect(() => {
    setPage(null);
    setLoadError('');
    loadEditor();
  }, [loadEditor]);

  useEffect(() => {
    if (!currentSite) return;
    (async () => {
      const [pagesRes, libRes, tplRes] = await Promise.allSettled([
        api.get(`/sites/${currentSite._id}/pages`),
        api.get(`/sites/${currentSite._id}/block-library`),
        api.get('/section-templates')
      ]);
      if (pagesRes.status === 'fulfilled') setAllPages(pagesRes.value.data.pages || []);
      if (libRes.status === 'fulfilled') setLibraryBlocks(libRes.value.data.blocks || []);
      if (tplRes.status === 'fulfilled') setSectionTemplates(tplRes.value.data.templates || []);
      if ([pagesRes, libRes, tplRes].some((r) => r.status === 'rejected')) {
        addToast('Some lists (pages, ready-made sections) could not be loaded. You can still edit the page.', 'error');
      }
    })();
  }, [currentSite?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectedBlock = blocks.find((b) => b._id === selectedBlockId);

  // ---------- saving ----------
  const saveAll = useCallback(
    async ({ auto = false } = {}) => {
      const res = await drafts.saveBlocks();
      if (res.ok) {
        autosaveFailed.current = false;
        if (res.savedCount > 0) {
          reloadPreview();
          if (!auto) addToast('All changes saved', 'success');
        }
        return true;
      }
      const msg = `Some changes could not be saved. ${describeError(res.error, '')}`.trim();
      if (!auto || !autosaveFailed.current) addToast(msg, 'error');
      if (auto) autosaveFailed.current = true;
      return false;
    },
    [drafts]
  );
  const saveAllRef = useRef(saveAll);
  saveAllRef.current = saveAll;

  // Save automatically 10 seconds after the last keystroke.
  useEffect(() => {
    if (!hasUnsaved || !canEditBlocks || saving) return undefined;
    const t = setTimeout(() => saveAllRef.current({ auto: true }), 10000);
    return () => clearTimeout(t);
  }, [drafts.blocks, hasUnsaved, canEditBlocks, saving]);

  // Ctrl/Cmd+S saves everything.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (canEditBlocks) saveAllRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canEditBlocks]);

  // ---------- leaving the editor ----------
  useEffect(() => {
    if (!hasUnsaved) return undefined;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasUnsaved]);

  // Browser Back button: one extra history entry lets us ask first.
  useEffect(() => {
    if (hasUnsaved && !guardPushed.current) {
      window.history.pushState({ ...(window.history.state || {}), editorGuard: true }, '');
      guardPushed.current = true;
    }
  }, [hasUnsaved]);
  useEffect(() => {
    const onPop = () => {
      if (!guardPushed.current) return;
      guardPushed.current = false;
      if (hasUnsavedRef.current) setLeaveTarget({ back: true });
      else window.history.back();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const goTo = (target) => {
    if (target.back) window.history.back();
    else navigate(target.to);
  };
  const requestLeave = (to) => {
    if (hasUnsaved) setLeaveTarget({ to });
    else navigate(to);
  };
  const stayInEditor = () => {
    if (leaveTarget?.back && !guardPushed.current) {
      window.history.pushState({ editorGuard: true }, '');
      guardPushed.current = true;
    }
    setLeaveTarget(null);
  };
  const saveAndLeave = async () => {
    setLeaveBusy(true);
    const ok = await saveAll();
    setLeaveBusy(false);
    if (ok) {
      const t = leaveTarget;
      setLeaveTarget(null);
      goTo(t);
    }
  };

  // ---------- visual edits and section changes ----------
  const performDomAction = async (blockId, payload, { clearElement = false } = {}) => {
    setDomBusy(true);
    try {
      await drafts.run(async () => {
        // Keep typed-but-unsaved text: save this section first, then apply the visual edit.
        const flushed = await drafts.saveNow([blockId]);
        if (!flushed.ok) throw flushed.error;
        const { data } = await api.post(`/blocks/${blockId}/dom-action`, payload);
        drafts.applyServerBlock(data.block);
      });
      if (clearElement) setSelectedElement(null);
      reloadPreview();
      return true;
    } catch (err) {
      addToast(describeError(err, 'Could not update this item.'), 'error');
      return false;
    } finally {
      setDomBusy(false);
    }
  };

  const handleDomAction = async (action, extra = {}) => {
    if (!selectedElement?.blockId) return false;
    const ok = await performDomAction(
      selectedElement.blockId,
      { action, elementPath: selectedElement.elementPath, ...extra },
      { clearElement: action.startsWith('delete_') }
    );
    if (ok) addToast('Page updated', 'success');
    return ok;
  };

  const handleSectionStyle = async (styles) => {
    if (!selectedBlock) return;
    const ok = await performDomAction(selectedBlock._id, { action: 'update_section_style', updates: { styles } });
    if (ok) addToast('Section style updated', 'success');
  };

  const handleInlineText = async ({ blockId, elementPath, text }) => {
    const ok = await performDomAction(blockId, { action: 'update_element', elementPath, updates: { text } });
    if (ok) addToast('Text updated', 'success');
  };

  usePreviewMessages(iframeRef, page ? `/sites/${currentSite?.domain}${page.path}` : '', {
    onSelectElement: (sel) => {
      setSelectedBlockId(sel.blockId);
      setSelectedElement(sel);
      setRightTab('element');
    },
    onSelectBlock: (id) => setSelectedBlockId(id),
    onInlineText: handleInlineText
  });

  const selectBlock = (id) => {
    setSelectedBlockId(id);
    if (selectedElement && selectedElement.blockId !== id) setSelectedElement(null);
    setRightTab('fields');
  };

  // Change the order or the set of sections on the page; undo the screen change if the server says no.
  const saveOrder = async (nextBlocks, prevBlocks) => {
    drafts.setBlocks(nextBlocks);
    try {
      await api.put(`/pages/${pageId}/blocks`, { blockIds: nextBlocks.map((b) => b._id) });
      reloadPreview();
      return true;
    } catch (err) {
      const current = new Map(drafts.blocksRef.current.map((b) => [b._id, b]));
      drafts.setBlocks(prevBlocks.map((b) => current.get(b._id) || b));
      addToast(describeError(err, 'Could not change the sections.'), 'error');
      return false;
    }
  };

  const withStructure = (fn) =>
    drafts.run(async () => {
      setStructBusy(true);
      try {
        return await fn();
      } finally {
        setStructBusy(false);
      }
    });

  const moveBlock = (index, dir) =>
    withStructure(async () => {
      const list = drafts.blocksRef.current;
      const to = index + dir;
      if (to < 0 || to >= list.length) return;
      const next = [...list];
      const [moved] = next.splice(index, 1);
      next.splice(to, 0, moved);
      await saveOrder(next, list);
    });

  const toggleHideBlock = (block) =>
    withStructure(async () => {
      const hidden = !block.hidden;
      drafts.setBlocks((prev) => prev.map((b) => (b._id === block._id ? { ...b, hidden } : b)));
      try {
        await api.patch(`/blocks/${block._id}`, { hidden });
        reloadPreview();
      } catch (err) {
        drafts.setBlocks((prev) => prev.map((b) => (b._id === block._id ? { ...b, hidden: !hidden } : b)));
        addToast(describeError(err, 'Could not change this section.'), 'error');
      }
    });

  const duplicateBlock = (block, idx) =>
    withStructure(async () => {
      try {
        const flushed = await drafts.saveNow([block._id]);
        if (!flushed.ok) throw flushed.error;
        const { data } = await api.post(`/blocks/${block._id}/duplicate`);
        const list = drafts.blocksRef.current;
        const at = Math.min(list.findIndex((b) => b._id === block._id) + 1 || idx + 1, list.length);
        const next = [...list];
        next.splice(at, 0, data.block);
        drafts.trackNew(data.block);
        if (await saveOrder(next, list)) {
          setSelectedBlockId(data.block._id);
          addToast('Section duplicated', 'success');
        }
      } catch (err) {
        addToast(describeError(err, 'Could not duplicate this section.'), 'error');
      }
    });

  const removeBlock = async (block) => {
    if (block.locked) {
      addToast('This section is locked and cannot be removed.', 'error');
      return;
    }
    const ok = await confirm({
      title: `Remove "${block.name}"?`,
      description: dirtyIds.includes(block._id)
        ? 'This section has changes that are not saved; they will be lost. The section is taken off this page.'
        : 'The section is taken off this page.',
      confirmLabel: 'Remove section',
      destructive: true
    });
    if (!ok) return;
    withStructure(async () => {
      const list = drafts.blocksRef.current;
      const done = await saveOrder(list.filter((b) => b._id !== block._id), list);
      if (done) {
        if (selectedBlockId === block._id) setSelectedBlockId(null);
        addToast('Section removed', 'success');
      }
    });
  };

  const getSmartInsertIndex = () => {
    const list = drafts.blocksRef.current;
    const selIdx = list.findIndex((b) => b._id === selectedBlockId);
    if (selIdx !== -1 && list[selIdx].type !== 'footer') return selIdx + 1;
    const footerIdx = list.findIndex((b) => b.type === 'footer');
    return footerIdx !== -1 ? footerIdx : list.length;
  };

  const addSectionFromLibrary = (libBlockId) =>
    withStructure(async () => {
      try {
        const { data } = await api.post(`/blocks/${libBlockId}/duplicate`);
        const list = drafts.blocksRef.current;
        const next = [...list];
        next.splice(getSmartInsertIndex(), 0, data.block);
        drafts.trackNew(data.block);
        if (await saveOrder(next, list)) {
          setSelectedBlockId(data.block._id);
          setShowAddSection(false);
          addToast('Section added', 'success');
        }
      } catch (err) {
        addToast(describeError(err, 'Could not add this section.'), 'error');
      }
    });

  const addSectionFromTemplate = (templateKey) =>
    withStructure(async () => {
      try {
        const insertIndex = getSmartInsertIndex();
        const { data } = await api.post('/blocks', {
          siteId: currentSite._id,
          pageId,
          templateKey,
          insertIndex
        });
        const next = [...drafts.blocksRef.current];
        next.splice(insertIndex, 0, data.block);
        drafts.trackNew(data.block);
        drafts.setBlocks(next);
        setSelectedBlockId(data.block._id);
        setShowAddSection(false);
        reloadPreview();
        addToast('New section added', 'success');
      } catch (err) {
        addToast(describeError(err, 'Could not add this section.'), 'error');
      }
    });

  const handlePublish = async () => {
    const ok = await confirm({
      title: 'Publish this page?',
      description: 'Visitors to the website will see your changes straight away.',
      confirmLabel: 'Publish'
    });
    if (!ok) return;
    setPublishing(true);
    try {
      if (!(await saveAll())) return;
      await api.post(`/pages/${pageId}/publish`);
      addToast('Page published', 'success');
      await loadEditor();
      reloadPreview();
    } catch (err) {
      addToast(describeError(err, 'Could not publish this page.'), 'error');
    } finally {
      setPublishing(false);
    }
  };

  const handleSubmitReview = async () => {
    setPublishing(true);
    try {
      if (!(await saveAll())) return;
      await api.post(`/pages/${pageId}/submit-review`, {});
      addToast('Sent for review', 'success');
      await loadEditor();
    } catch (err) {
      addToast(describeError(err, 'Could not send this page for review.'), 'error');
    } finally {
      setPublishing(false);
    }
  };

  // ---------- render ----------
  if (loadError) {
    return (
      <div className="fixed inset-0 z-40 flex items-center justify-center bg-background p-6">
        <div className="w-full max-w-lg space-y-4">
          <ErrorState title="We could not open this page" message={loadError} onRetry={loadEditor} />
          <div className="text-center">
            <Button variant="outline" onClick={() => navigate('/pages')}>
              <ArrowLeft /> Back to pages
            </Button>
          </div>
        </div>
      </div>
    );
  }
  if (!page || !currentSite) {
    return <div className="p-8 text-muted-foreground">Opening the page editor...</div>;
  }

  const previewUrl = `/sites/${currentSite.domain}${page.path}?preview=${currentSite.previewToken}&editOverlay=1`;
  const targetWidth = VIEWPORT_WIDTH[viewport];
  const desktopScale = viewport === 'desktop' ? Math.min(1, previewWidth / 1440) : 1;
  const pendingReview = page.approvalStatus === 'pending_review';
  const busyAny = domBusy || structBusy || publishing;

  const statusText = saving
    ? 'Saving...'
    : hasUnsaved
      ? `${dirtyIds.length} ${dirtyIds.length === 1 ? 'section has' : 'sections have'} unsaved changes`
      : 'All changes saved';

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-slate-100">
      <header className="flex h-16 shrink-0 items-center justify-between gap-3 border-b bg-card px-4 shadow-sm">
        <div className="flex min-w-0 items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => requestLeave('/pages')}>
            <ArrowLeft /> Pages
          </Button>
          <div className="h-5 w-px bg-border" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <div className="truncate text-sm font-bold">{page.title}</div>
              <Badge variant={page.status === 'published' ? 'success' : 'secondary'}>
                {page.status === 'published' ? 'Live' : 'Draft'}
              </Badge>
              <button
                type="button"
                onClick={() => setShowPageSettings(true)}
                aria-label="Edit page title or web address"
                title="Edit page title or web address"
                className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <a
                href={`/sites/${currentSite.domain}${page.path}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open the live page in a new tab"
                title="Open the live page in a new tab"
                className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
            <div className="text-[11px] text-muted-foreground">{page.path}</div>
          </div>
        </div>

        <div className="hidden items-center gap-1 rounded-xl bg-muted p-1 md:flex" role="group" aria-label="Preview size">
          {[
            { id: 'desktop', Icon: Monitor, label: 'Computer view' },
            { id: 'tablet', Icon: Tablet, label: 'Tablet view' },
            { id: 'mobile', Icon: Smartphone, label: 'Phone view' }
          ].map(({ id, Icon, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => setViewport(id)}
              aria-label={label}
              aria-pressed={viewport === id}
              title={label}
              className={`rounded-lg p-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                viewport === id ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground'
              }`}
            >
              <Icon className="h-4 w-4" />
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <span
            role="status"
            className={`hidden text-xs lg:inline ${hasUnsaved ? 'font-semibold text-amber-700' : 'text-muted-foreground'}`}
          >
            {statusText}
          </span>
          {canEditTheme && (
            <Button variant="outline" size="sm" onClick={() => requestLeave('/theme')} title="Change site colours and fonts">
              <Palette /> <span className="hidden xl:inline">Design</span>
            </Button>
          )}
          {canEditBlocks && (
            <>
              <Button variant="outline" size="sm" onClick={drafts.undo} disabled={!drafts.canUndo}>
                <Undo2 /> <span className="hidden xl:inline">Undo</span>
              </Button>
              <Button
                variant={hasUnsaved ? 'default' : 'outline'}
                size="sm"
                onClick={() => saveAll()}
                disabled={saving || !hasUnsaved}
              >
                <Save /> {saving ? 'Saving...' : hasUnsaved ? `Save all (${dirtyIds.length})` : 'Saved'}
              </Button>
            </>
          )}
          {canPublish ? (
            <Button size="sm" onClick={handlePublish} disabled={busyAny || saving}>
              <Globe /> {publishing ? 'Working...' : 'Publish'}
            </Button>
          ) : canSubmitReview ? (
            <Button size="sm" onClick={handleSubmitReview} disabled={busyAny || saving || pendingReview}>
              <Send /> {pendingReview ? 'Waiting for review' : 'Send for review'}
            </Button>
          ) : null}
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {showSectionsSidebar ? (
          <aside className="flex w-64 shrink-0 flex-col border-r">
            <SectionList
              blocks={blocks}
              selectedId={selectedBlockId}
              dirtyIds={dirtyIds}
              search={sectionSearch}
              onSearch={setSectionSearch}
              canEdit={canEditBlocks && !structBusy}
              canAdd={canAddSection}
              onSelect={selectBlock}
              onMove={moveBlock}
              onDuplicate={duplicateBlock}
              onToggleHide={toggleHideBlock}
              onRemove={removeBlock}
              onAdd={() => setShowAddSection(true)}
              onCollapse={() => setShowSectionsSidebar(false)}
            />
          </aside>
        ) : (
          <div className="flex w-11 shrink-0 flex-col items-center border-r bg-card py-3">
            <button
              type="button"
              onClick={() => setShowSectionsSidebar(true)}
              aria-label="Show the sections list"
              title="Show the sections list"
              className="rounded-lg p-2 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          </div>
        )}

        <div ref={previewContainerRef} className="flex flex-1 justify-center overflow-auto bg-slate-200/70 p-4">
          <div
            className="relative h-full overflow-hidden rounded-xl bg-white shadow-xl transition-all duration-200"
            style={{ width: `${Math.round(targetWidth * desktopScale)}px`, maxWidth: '100%' }}
          >
            <iframe
              key={iframeKey}
              ref={iframeRef}
              src={previewUrl}
              title="Live page preview"
              className="origin-top-left border-0"
              style={{
                width: `${targetWidth}px`,
                height: `${Math.round(100 / desktopScale)}%`,
                transform: `scale(${desktopScale})`
              }}
            />
          </div>
        </div>

        <aside
          className={`${showSectionsSidebar ? 'w-[400px]' : 'w-[500px]'} flex shrink-0 flex-col border-l bg-slate-50`}
        >
          <div className="space-y-3 border-b bg-card p-4">
            <div>
              <div className="mb-0.5 text-[11px] font-bold uppercase tracking-wider text-primary">Section editor</div>
              <h2 className="truncate text-base font-bold">{selectedBlock ? selectedBlock.name : 'Select a section'}</h2>
              <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                Click any text, photo, or button in the preview to edit it, or double-click text to type directly.
              </p>
            </div>
            <div role="tablist" aria-label="What to edit" className="grid grid-cols-2 gap-1.5 rounded-xl bg-muted p-1">
              {[
                { id: 'element', label: 'Selected item' },
                { id: 'fields', label: 'All section fields' }
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={rightTab === t.id}
                  onClick={() => setRightTab(t.id)}
                  className={`rounded-lg py-2 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    rightTab === t.id ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto p-4">
            {!canEditBlocks && (
              <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                You can look at this page but not change it. Ask an administrator if you need to edit.
              </p>
            )}
            <fieldset disabled={!canEditBlocks} className="m-0 min-w-0 space-y-4 border-0 p-0">
              {rightTab === 'element' ? (
                <ElementInspector
                  selectedElement={selectedElement}
                  pages={allPages}
                  siteId={currentSite._id}
                  busy={domBusy}
                  onAction={handleDomAction}
                />
              ) : !selectedBlock ? (
                <div className="py-8 text-center text-sm text-muted-foreground">Choose a section from the list to start editing.</div>
              ) : (
                <>
                  <div className="space-y-2 rounded-xl border bg-card p-3">
                    <div className="text-xs font-bold uppercase text-foreground">Section background</div>
                    <div className="flex items-center gap-2">
                      <label htmlFor="section-bg" className="flex-1 text-xs text-muted-foreground">Background colour</label>
                      <DebouncedColorInput
                        id="section-bg"
                        key={selectedBlock._id + (selectedBlock.version || '')}
                        value={sectionBackground(selectedBlock.template)}
                        fallback="#ffffff"
                        onCommit={(v) => handleSectionStyle({ backgroundColor: v })}
                      />
                      <Button type="button" variant="outline" size="sm" className="h-8 px-2 text-xs" onClick={() => handleSectionStyle({ backgroundColor: '' })}>
                        Reset
                      </Button>
                    </div>
                  </div>

                  {selectedBlock.schema?.length === 0 ? (
                    <div className="text-sm text-muted-foreground">
                      Click any item in the preview and use the &quot;Selected item&quot; tab to edit it.
                    </div>
                  ) : (
                    <>
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                        <input
                          type="search"
                          aria-label="Search the fields of this section"
                          value={fieldSearch}
                          onChange={(e) => setFieldSearch(e.target.value)}
                          placeholder="Search fields or text (for example title, link)..."
                          className="w-full rounded-xl border border-input bg-card py-2 pl-8 pr-3 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        />
                      </div>
                      {(selectedBlock.schema || [])
                        .filter((field) => {
                          if (!fieldSearch.trim()) return true;
                          const q = fieldSearch.toLowerCase();
                          const valStr = JSON.stringify(selectedBlock.content?.[field.key] || '').toLowerCase();
                          return (field.label || '').toLowerCase().includes(q) || (field.key || '').toLowerCase().includes(q) || valStr.includes(q);
                        })
                        .map((field) => (
                          <FieldRenderer
                            key={`${selectedBlock._id}-${field.key}`}
                            field={field}
                            value={selectedBlock.content?.[field.key]}
                            onChange={(val) => drafts.editField(selectedBlock._id, field.key, val)}
                            pages={allPages}
                            siteId={currentSite._id}
                          />
                        ))}
                    </>
                  )}
                </>
              )}
            </fieldset>
          </div>
        </aside>
      </div>

      <AddSectionDialog
        open={showAddSection}
        onOpenChange={setShowAddSection}
        templates={sectionTemplates}
        library={libraryBlocks}
        busy={structBusy}
        onPickTemplate={addSectionFromTemplate}
        onPickLibrary={addSectionFromLibrary}
      />
      <PageSettingsDialog open={showPageSettings} onOpenChange={setShowPageSettings} page={page} onSaved={setPage} />
      <LeaveDialog
        open={Boolean(leaveTarget)}
        count={dirtyIds.length}
        busy={leaveBusy}
        onStay={stayInEditor}
        onDiscard={() => {
          const t = leaveTarget;
          setLeaveTarget(null);
          guardPushed.current = false;
          goTo(t);
        }}
        onSaveAndLeave={saveAndLeave}
      />
    </div>
  );
}
