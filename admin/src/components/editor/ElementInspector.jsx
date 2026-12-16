import { useEffect, useState } from 'react';
import {
  CopyPlus,
  Trash2,
  ArrowUp,
  ArrowDown,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Image as ImageIcon,
  Plus,
  Sparkles,
  RotateCcw,
  Table2,
  Images,
  ClipboardList,
  Video,
  FileUp
} from 'lucide-react';
import { api } from '../../api/client';
import { useToastStore } from '../ui/Toast';

const TAG_LABELS = {
  a: 'Link / Menu Item',
  button: 'Button',
  img: 'Picture',
  h1: 'Main Heading',
  h2: 'Heading',
  h3: 'Subheading',
  h4: 'Small Heading',
  p: 'Paragraph',
  li: 'List / Menu Item',
  ul: 'Bullet List',
  ol: 'Numbered List',
  span: 'Text',
  div: 'Box / Container',
  section: 'Section',
  table: 'Table',
  tr: 'Table Row',
  td: 'Table Cell',
  th: 'Table Header Cell',
  form: 'Form',
  input: 'Form Input',
  textarea: 'Text Area',
  select: 'Dropdown Field',
  label: 'Field Label',
  iframe: 'Video / Embed',
  video: 'Video',
  details: 'Expandable FAQ',
  summary: 'FAQ Title'
};

export function ElementInspector({
  selectedElement,
  pages = [],
  siteId,
  busy,
  onAction
}) {
  const addToast = useToastStore((s) => s.addToast);
  const info = selectedElement?.info;

  const [text, setText] = useState('');
  const [href, setHref] = useState('');
  const [src, setSrc] = useState('');
  const [alt, setAlt] = useState('');
  const [color, setColor] = useState('');
  const [bgColor, setBgColor] = useState('');
  const [fontSize, setFontSize] = useState(16);
  const [textAlign, setTextAlign] = useState('left');
  const [padding, setPadding] = useState('');
  const [imgWidth, setImgWidth] = useState('auto');
  const [imgHeight, setImgHeight] = useState('auto');
  const [imgFit, setImgFit] = useState('cover');
  const [showMediaPicker, setShowMediaPicker] = useState(false);
  const [mediaPickerMode, setMediaPickerMode] = useState('replace_image');
  const [mediaList, setMediaList] = useState([]);
  const [pageLinkSearch, setPageLinkSearch] = useState('');
  const [mediaSearch, setMediaSearch] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [videoUrl, setVideoUrl] = useState('');

  // Form field editing & creation state
  const [editFieldLabel, setEditFieldLabel] = useState('');
  const [editFieldPlaceholder, setEditFieldPlaceholder] = useState('');
  const [editFieldRequired, setEditFieldRequired] = useState(false);
  const [editFieldType, setEditFieldType] = useState('text');
  const [editFieldOptions, setEditFieldOptions] = useState('');

  const [newFieldType, setNewFieldType] = useState('text');
  const [newFieldLabel, setNewFieldLabel] = useState('');
  const [newFieldPlaceholder, setNewFieldPlaceholder] = useState('');
  const [newFieldRequired, setNewFieldRequired] = useState(false);
  const [newFieldOptions, setNewFieldOptions] = useState('');

  useEffect(() => {
    if (!info) return;
    setText(info.text || '');
    setHref(info.href || '');
    setSrc(info.src || '');
    setAlt(info.alt || '');
    setVideoUrl(info.videoSrc || '');
    setColor(info.styles?.color || '');
    setBgColor(info.styles?.backgroundColor || '');
    setFontSize(parseInt(info.styles?.fontSize, 10) || 16);
    setTextAlign(info.styles?.textAlign || 'left');
    setPadding('');
    if (info.formInfo?.hasField) {
      setEditFieldLabel(info.formInfo.labelText || '');
      setEditFieldPlaceholder(info.formInfo.placeholder || '');
      setEditFieldRequired(Boolean(info.formInfo.required));
      setEditFieldType(info.formInfo.fieldType || 'text');
      setEditFieldOptions((info.formInfo.options || []).join('\n'));
    }
  }, [selectedElement?.blockId, JSON.stringify(selectedElement?.elementPath)]);

  if (!selectedElement || !info) {
    return (
      <div className="text-sm text-slate-400 text-center py-8 px-3">
        Click any text, menu item, button, or picture on the page preview to edit, duplicate, style, or delete it.
        <div className="mt-2 text-xs text-slate-400">
          Tip: Double-click any text directly on the page to type inline!
        </div>
      </div>
    );
  }

  const label = TAG_LABELS[info.tagName] || 'Item';

  const handleUploadImage = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !siteId) return;
    const formData = new FormData();
    formData.append('file', file);
    try {
      const { data } = await api.post(`/sites/${siteId}/media`, formData);
      setSrc(data.media.url);
      await onAction('update_element', { updates: { src: data.media.url } });
      addToast('Picture updated!', 'success');
    } catch (err) {
      addToast(err.response?.data?.error?.message || 'Upload failed', 'error');
    }
  };

  const openMediaLibrary = async (mode = 'replace_image') => {
    if (!siteId) return;
    try {
      const { data } = await api.get(`/sites/${siteId}/media`);
      setMediaList(data.media || []);
      setMediaPickerMode(mode);
      setShowMediaPicker(true);
    } catch {
      addToast('Could not load media library', 'error');
    }
  };

  const handleUploadDocument = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !siteId) return;
    const formData = new FormData();
    formData.append('file', file);
    try {
      const { data } = await api.post(`/sites/${siteId}/media`, formData);
      setHref(data.media.url);
      await onAction('update_element', { updates: { href: data.media.url } });
      addToast('Document attached to link!', 'success');
    } catch (err) {
      addToast(err.response?.data?.error?.message || 'Document upload failed', 'error');
    }
  };

  const handleAiImprove = async () => {
    if (!text.trim()) return;
    setAiLoading(true);
    try {
      const { data } = await api.post('/ai/improve-text', { text, action: 'improve' });
      if (data.result?.suggestion) {
        setText(data.result.suggestion);
        await onAction('update_element', { updates: { text: data.result.suggestion } });
        addToast('Text improved with AI!', 'success');
      }
    } catch (err) {
      addToast(err.response?.data?.error?.message || 'AI helper unavailable', 'error');
    } finally {
      setAiLoading(false);
    }
  };

  const applyContentChanges = () => {
    const updates = {};
    if (!info.hasChildren || info.tagName === 'a' || info.tagName === 'button') {
      if (text !== info.text) updates.text = text;
    }
    if (info.tagName === 'a' && href !== info.href) {
      updates.href = href;
    }
    if (info.tagName === 'img') {
      if (src !== info.src) updates.src = src;
      if (alt !== info.alt) updates.alt = alt;
    }
    if (Object.keys(updates).length > 0) {
      onAction('update_element', { updates });
    }
  };

  const applyStyle = (stylePatch) => {
    onAction('update_element', { updates: { styles: stylePatch } });
  };

  return (
    <div className="space-y-4">
      {/* Header + Quick Actions */}
      <div className="p-4 rounded-2xl bg-white border border-[#E2E8F0] shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-800 uppercase tracking-wide">{label}</span>
          <span className="text-[11px] text-slate-400">
            Item {info.indexInParent + 1} of {info.siblingCount}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => onAction('duplicate_element')}
            className="col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold disabled:opacity-50"
          >
            <CopyPlus className="w-3.5 h-3.5" />
            {info.inListItem ? 'Add Another Menu / List Item' : 'Add Another Like This'}
          </button>

          <button
            type="button"
            disabled={busy || info.indexInParent === 0}
            onClick={() => onAction('move_element', { direction: -1 })}
            className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-40"
          >
            <ArrowUp className="w-3.5 h-3.5" /> Move Up/Left
          </button>

          <button
            type="button"
            disabled={busy || info.indexInParent >= info.siblingCount - 1}
            onClick={() => onAction('move_element', { direction: 1 })}
            className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-40"
          >
            <ArrowDown className="w-3.5 h-3.5" /> Move Down/Right
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (window.confirm(`Delete this ${label.toLowerCase()}?`)) {
                onAction('delete_element');
              }
            }}
            className="col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 text-xs font-medium disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete This Item
          </button>
        </div>
      </div>

      {/* Text & Link Editing */}
      {info.tagName !== 'img' && (!info.hasChildren || info.tagName === 'a' || info.tagName === 'button') && (
        <div className="p-4 rounded-2xl bg-white border border-[#E2E8F0] shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold uppercase tracking-wider text-[#17365D]">Edit Text</label>
            <button
              type="button"
              disabled={aiLoading || busy}
              onClick={handleAiImprove}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-violet-600 hover:text-violet-700 px-1.5 py-0.5 rounded bg-violet-50"
            >
              <Sparkles className="w-3 h-3" />
              {aiLoading ? 'Thinking...' : 'Improve'}
            </button>
          </div>
          <textarea
            rows={4}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E8F0] text-sm text-[#1E293B] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB]"
          />
          {info.tagName === 'a' && (
            <div className="space-y-1.5 pt-1">
              <label className="block text-xs font-semibold text-slate-700">Where should this link go?</label>
              <input
                type="text"
                value={pageLinkSearch}
                onChange={(e) => setPageLinkSearch(e.target.value)}
                placeholder="Search pages (e.g. gallery, bms, admission)..."
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-slate-50"
              />
              <select
                value={pages.some((p) => p.path === href) ? href : '__custom__'}
                onChange={(e) => {
                  if (e.target.value !== '__custom__') setHref(e.target.value);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
              >
                <option value="__custom__">Custom web address / email / phone</option>
                {pages
                  .filter((p) => {
                    if (!pageLinkSearch.trim()) return true;
                    const q = pageLinkSearch.toLowerCase();
                    return (p.title || '').toLowerCase().includes(q) || (p.path || '').toLowerCase().includes(q);
                  })
                  .map((p) => (
                    <option key={p._id} value={p.path}>
                      Page: {p.title} ({p.path})
                    </option>
                  ))}
              </select>
              <input
                type="text"
                value={href}
                onChange={(e) => setHref(e.target.value)}
                placeholder="https://... or /about"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
              />
              <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[11px] font-medium text-slate-700 cursor-pointer">
                <FileUp className="w-3.5 h-3.5 text-brand-600" />
                Attach PDF / Document
                <input type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx" onChange={handleUploadDocument} className="hidden" />
              </label>
            </div>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={applyContentChanges}
            className="w-full py-2.5 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold shadow-sm disabled:opacity-50 transition-colors"
          >
            Apply Text / Link Change
          </button>
        </div>
      )}

      {/* Image Editing */}
      {info.tagName === 'img' && (
        <div className="space-y-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200">
          <label className="block text-xs font-semibold text-slate-700">Picture</label>
          {src ? (
            <img src={src} alt={alt} className="w-full h-32 object-cover rounded-lg border bg-white" />
          ) : (
            <div className="w-full h-24 rounded-lg border border-dashed flex items-center justify-center text-slate-400">
              <ImageIcon className="w-6 h-6" />
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <label className="text-center py-1.5 px-2 rounded-lg bg-white border border-slate-300 text-xs font-medium text-slate-700 cursor-pointer hover:bg-slate-100">
              Upload New
              <input type="file" accept="image/*" onChange={handleUploadImage} className="hidden" />
            </label>
            <button
              type="button"
              onClick={() => openMediaLibrary('replace_image')}
              className="py-1.5 px-2 rounded-lg bg-white border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              From Library
            </button>
          </div>
          <input
            type="text"
            value={alt}
            onChange={(e) => setAlt(e.target.value)}
            placeholder="Describe picture (alt text)"
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
          />
          <button
            type="button"
            disabled={busy}
            onClick={applyContentChanges}
            className="w-full py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold"
          >
            Save Picture Description
          </button>

          {/* Image Size, Fit, Rounding & Alignment */}
          <div className="pt-2 border-t border-slate-200 space-y-2.5">
            <div className="text-[11px] font-bold text-slate-700 uppercase">Picture Size &amp; Shape</div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Width</label>
              <div className="grid grid-cols-5 gap-1 mb-1.5">
                {['auto', '25%', '50%', '75%', '100%'].map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => {
                      setImgWidth(w);
                      applyStyle({ width: w, maxWidth: '100%' });
                    }}
                    className={`py-1 rounded border text-[11px] ${
                      imgWidth === w ? 'bg-brand-50 border-brand-300 text-brand-700 font-semibold' : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    {w === 'auto' ? 'Auto' : w}
                  </button>
                ))}
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={imgWidth}
                  onChange={(e) => setImgWidth(e.target.value)}
                  placeholder="e.g. 400px or 60%"
                  className="flex-1 px-2 py-1 rounded border border-slate-300 text-xs bg-white"
                />
                <button
                  type="button"
                  onClick={() => applyStyle({ width: imgWidth || 'auto', maxWidth: '100%' })}
                  className="px-2.5 py-1 rounded bg-slate-800 text-white text-xs font-medium"
                >
                  Set
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Height</label>
              <div className="grid grid-cols-5 gap-1">
                {[
                  { label: 'Auto', val: 'auto' },
                  { label: '150px', val: '150px' },
                  { label: '250px', val: '250px' },
                  { label: '400px', val: '400px' },
                  { label: '550px', val: '550px' }
                ].map((h) => (
                  <button
                    key={h.val}
                    type="button"
                    onClick={() => {
                      setImgHeight(h.val);
                      applyStyle({ height: h.val });
                    }}
                    className={`py-1 rounded border text-[11px] ${
                      imgHeight === h.val ? 'bg-brand-50 border-brand-300 text-brand-700 font-semibold' : 'bg-white border-slate-200 text-slate-600'
                    }`}
                  >
                    {h.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Fit Mode</label>
                <select
                  value={imgFit}
                  onChange={(e) => {
                    setImgFit(e.target.value);
                    applyStyle({ objectFit: e.target.value });
                  }}
                  className="w-full px-2 py-1 rounded border border-slate-300 text-xs bg-white"
                >
                  <option value="cover">Fill &amp; Crop (Cover)</option>
                  <option value="contain">Fit Whole Picture</option>
                  <option value="fill">Stretch to Fill</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">Corners</label>
                <select
                  onChange={(e) => applyStyle({ borderRadius: e.target.value })}
                  defaultValue=""
                  className="w-full px-2 py-1 rounded border border-slate-300 text-xs bg-white"
                >
                  <option value="">Original</option>
                  <option value="0px">Square</option>
                  <option value="12px">Rounded</option>
                  <option value="9999px">Circle / Pill</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Picture Alignment</label>
              <div className="grid grid-cols-3 gap-1">
                <button
                  type="button"
                  onClick={() => applyStyle({ display: 'block', marginLeft: '0', marginRight: 'auto' })}
                  className="py-1 rounded border bg-white border-slate-200 text-[11px] text-slate-700 hover:bg-slate-100"
                >
                  Left
                </button>
                <button
                  type="button"
                  onClick={() => applyStyle({ display: 'block', marginLeft: 'auto', marginRight: 'auto' })}
                  className="py-1 rounded border bg-white border-slate-200 text-[11px] text-slate-700 hover:bg-slate-100"
                >
                  Center
                </button>
                <button
                  type="button"
                  onClick={() => applyStyle({ display: 'block', marginLeft: 'auto', marginRight: '0' })}
                  className="py-1 rounded border bg-white border-slate-200 text-[11px] text-slate-700 hover:bg-slate-100"
                >
                  Right
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Video Editing */}
      {(info.tagName === 'iframe' || info.tagName === 'video') && (
        <div className="p-4 rounded-2xl bg-white border border-[#E2E8F0] shadow-sm space-y-3">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#17365D] uppercase tracking-wider">
            <Video className="w-3.5 h-3.5 text-brand-600" />
            Video Settings
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              YouTube, Vimeo, or Video Link
            </label>
            <input
              type="text"
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
            />
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => onAction('update_element', { updates: { src: videoUrl } })}
            className="w-full py-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold"
          >
            Update Video Link
          </button>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Video Height</label>
            <div className="grid grid-cols-3 gap-1.5">
              {['280px', '400px', '520px'].map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => applyStyle({ width: '100%', height: h })}
                  className="py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-[11px] text-slate-700"
                >
                  {h}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Table Controls */}
      {info.insideTable && (
        <div className="p-4 rounded-2xl bg-white border border-[#E2E8F0] shadow-sm space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#17365D] uppercase tracking-wider">
              <Table2 className="w-3.5 h-3.5 text-brand-600" />
              Table Rows &amp; Columns
            </div>
            {info.tableInfo && (
              <span className="text-[11px] text-slate-400">
                {info.tableInfo.rowCount}×{info.tableInfo.colCount}
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => onAction('add_table_row', { position: 'before' })}
              className="py-1.5 px-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-medium text-slate-700"
            >
              + Row Above
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onAction('add_table_row', { position: 'after' })}
              className="py-1.5 px-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-medium text-slate-700"
            >
              + Row Below
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onAction('add_table_column', { position: 'before' })}
              className="py-1.5 px-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-medium text-slate-700"
            >
              + Column Left
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onAction('add_table_column', { position: 'after' })}
              className="py-1.5 px-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[11px] font-medium text-slate-700"
            >
              + Column Right
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (window.confirm('Delete this table row?')) onAction('delete_table_row');
              }}
              className="py-1.5 px-2 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-[11px] font-medium text-rose-700"
            >
              Delete Row
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (window.confirm('Delete this table column?')) onAction('delete_table_column');
              }}
              className="py-1.5 px-2 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-[11px] font-medium text-rose-700"
            >
              Delete Column
            </button>
          </div>
        </div>
      )}

      {/* Banner / Carousel Slide Controls */}
      {info.insideCarousel && (
        <div className="p-4 rounded-2xl bg-white border border-[#E2E8F0] shadow-sm space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#17365D] uppercase tracking-wider">
              <Images className="w-3.5 h-3.5 text-brand-600" />
              Banner / Carousel Slides
            </div>
            {info.carouselInfo && (
              <span className="text-[11px] text-slate-400">
                Slide {info.carouselInfo.slideIndex + 1} of {info.carouselInfo.slideCount}
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => onAction('add_carousel_slide')}
              className="col-span-2 py-2 px-3 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold"
            >
              + Add Another Banner Slide
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => openMediaLibrary('add_carousel_slide')}
              className="col-span-2 py-1.5 px-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[11px] font-medium text-slate-700"
            >
              + Add Slide With Library Picture
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onAction('move_carousel_slide', { direction: -1 })}
              className="py-1.5 px-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] text-slate-700"
            >
              Move Slide Left
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onAction('move_carousel_slide', { direction: 1 })}
              className="py-1.5 px-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] text-slate-700"
            >
              Move Slide Right
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (window.confirm('Remove this banner slide?')) onAction('delete_carousel_slide');
              }}
              className="col-span-2 py-1.5 px-2 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-[11px] font-medium text-rose-700"
            >
              Delete This Slide
            </button>
          </div>
        </div>
      )}

      {/* Form & Fields Controls */}
      {info.insideForm && (
        <div className="p-4 rounded-2xl bg-white border border-[#E2E8F0] shadow-sm space-y-3">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#17365D] uppercase tracking-wider">
            <ClipboardList className="w-3.5 h-3.5 text-brand-600" />
            Form &amp; Fields
          </div>

          {info.formInfo?.hasField && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="text-[11px] font-bold text-slate-700 uppercase">Edit Selected Field</div>
              <input
                type="text"
                value={editFieldLabel}
                onChange={(e) => setEditFieldLabel(e.target.value)}
                placeholder="Field Label"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
              />
              {info.formInfo.controlTag !== 'select' && (
                <input
                  type="text"
                  value={editFieldPlaceholder}
                  onChange={(e) => setEditFieldPlaceholder(e.target.value)}
                  placeholder="Placeholder hint"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                />
              )}
              {info.formInfo.controlTag === 'input' && (
                <select
                  value={editFieldType}
                  onChange={(e) => setEditFieldType(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                >
                  <option value="text">Text</option>
                  <option value="email">Email</option>
                  <option value="tel">Phone Number</option>
                  <option value="number">Number</option>
                  <option value="date">Date</option>
                  <option value="file">File Upload</option>
                  <option value="checkbox">Checkbox</option>
                </select>
              )}
              {info.formInfo.controlTag === 'select' && (
                <textarea
                  rows={3}
                  value={editFieldOptions}
                  onChange={(e) => setEditFieldOptions(e.target.value)}
                  placeholder="One option per line"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                />
              )}
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={editFieldRequired}
                  onChange={(e) => setEditFieldRequired(e.target.checked)}
                />
                Required field
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    onAction('update_form_field', {
                      updates: {
                        label: editFieldLabel,
                        placeholder: editFieldPlaceholder,
                        required: editFieldRequired,
                        fieldType: editFieldType,
                        options: editFieldOptions
                      }
                    })
                  }
                  className="col-span-2 py-1.5 rounded-lg bg-[#2563EB] hover:bg-blue-700 text-white text-xs font-semibold"
                >
                  Save Field Changes
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onAction('move_form_field', { direction: -1 })}
                  className="py-1 rounded-lg border border-slate-200 bg-white text-[11px] text-slate-700"
                >
                  Move Up
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onAction('move_form_field', { direction: 1 })}
                  className="py-1 rounded-lg border border-slate-200 bg-white text-[11px] text-slate-700"
                >
                  Move Down
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm('Remove this field from the form?')) onAction('delete_form_field');
                  }}
                  className="col-span-2 py-1 rounded-lg border border-rose-200 bg-rose-50 text-[11px] font-medium text-rose-700"
                >
                  Delete This Field
                </button>
              </div>
            </div>
          )}

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="text-[11px] font-bold text-slate-700 uppercase">Add New Field to Form</div>
            <select
              value={newFieldType}
              onChange={(e) => setNewFieldType(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
            >
              <option value="text">Short Text</option>
              <option value="email">Email Address</option>
              <option value="tel">Phone Number</option>
              <option value="number">Number</option>
              <option value="date">Date</option>
              <option value="textarea">Long Text / Message</option>
              <option value="select">Dropdown Options</option>
              <option value="checkbox">Checkbox</option>
              <option value="file">File Upload</option>
            </select>
            <input
              type="text"
              value={newFieldLabel}
              onChange={(e) => setNewFieldLabel(e.target.value)}
              placeholder="Field label (e.g. Department)"
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
            />
            {newFieldType === 'select' ? (
              <textarea
                rows={2}
                value={newFieldOptions}
                onChange={(e) => setNewFieldOptions(e.target.value)}
                placeholder="Options (comma or new line separated)"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
              />
            ) : newFieldType !== 'checkbox' && newFieldType !== 'file' ? (
              <input
                type="text"
                value={newFieldPlaceholder}
                onChange={(e) => setNewFieldPlaceholder(e.target.value)}
                placeholder="Placeholder hint (optional)"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
              />
            ) : null}
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={newFieldRequired}
                onChange={(e) => setNewFieldRequired(e.target.checked)}
              />
              Required field
            </label>
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                await onAction('add_form_field', {
                  fieldType: newFieldType,
                  label: newFieldLabel.trim() || 'New Field',
                  placeholder: newFieldPlaceholder,
                  required: newFieldRequired,
                  options: newFieldOptions
                });
                setNewFieldLabel('');
                setNewFieldPlaceholder('');
                setNewFieldOptions('');
                setNewFieldRequired(false);
              }}
              className="w-full py-2 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold"
            >
              + Add Field to Form
            </button>
          </div>
        </div>
      )}

      {/* Colors & Appearance */}
      <div className="p-4 rounded-2xl bg-white border border-[#E2E8F0] shadow-sm space-y-3.5">
        <div className="text-xs font-bold text-[#17365D] uppercase tracking-wider">Colors &amp; Style</div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Text Color</label>
            <div className="flex items-center gap-1.5">
              <input
                type="color"
                value={color || '#000000'}
                onChange={(e) => {
                  setColor(e.target.value);
                  applyStyle({ color: e.target.value });
                }}
                className="w-9 h-8 rounded border border-slate-300 cursor-pointer"
              />
              <button
                type="button"
                onClick={() => {
                  setColor('');
                  applyStyle({ color: '' });
                }}
                className="p-1.5 rounded border border-slate-200 text-slate-500 hover:bg-slate-50"
                title="Reset color"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Background</label>
            <div className="flex items-center gap-1.5">
              <input
                type="color"
                value={bgColor || '#ffffff'}
                onChange={(e) => {
                  setBgColor(e.target.value);
                  applyStyle({ backgroundColor: e.target.value });
                }}
                className="w-9 h-8 rounded border border-slate-300 cursor-pointer"
              />
              <button
                type="button"
                onClick={() => {
                  setBgColor('');
                  applyStyle({ backgroundColor: '' });
                }}
                className="p-1.5 rounded border border-slate-200 text-slate-500 hover:bg-slate-50"
                title="Reset background"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>

        <div>
          <div className="flex justify-between text-[11px] font-medium text-slate-600 mb-1">
            <span>Text Size</span>
            <span>{fontSize}px</span>
          </div>
          <input
            type="range"
            min="11"
            max="56"
            value={fontSize}
            onChange={(e) => setFontSize(Number(e.target.value))}
            onMouseUp={() => applyStyle({ fontSize: `${fontSize}px` })}
            onTouchEnd={() => applyStyle({ fontSize: `${fontSize}px` })}
            className="w-full"
          />
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">Text Weight &amp; Alignment</label>
          <div className="grid grid-cols-5 gap-1.5">
            <button
              type="button"
              onClick={() => applyStyle({ fontWeight: '700' })}
              className="py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-bold"
              title="Bold"
            >
              B
            </button>
            <button
              type="button"
              onClick={() => applyStyle({ fontWeight: '400' })}
              className="py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 text-xs"
              title="Normal weight"
            >
              N
            </button>
            {[
              { key: 'left', Icon: AlignLeft },
              { key: 'center', Icon: AlignCenter },
              { key: 'right', Icon: AlignRight }
            ].map(({ key, Icon }) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setTextAlign(key);
                  applyStyle({ textAlign: key });
                }}
                className={`py-1.5 rounded-lg border flex items-center justify-center ${
                  textAlign === key
                    ? 'bg-brand-50 border-brand-300 text-brand-700'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-600 mb-1">Spacing (Padding)</label>
          <div className="grid grid-cols-4 gap-1">
            {[
              { label: 'None', val: '0px' },
              { label: 'Small', val: '8px' },
              { label: 'Medium', val: '16px' },
              { label: 'Large', val: '32px' }
            ].map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  setPadding(p.val);
                  applyStyle({ padding: p.val });
                }}
                className={`py-1 rounded-lg border text-[11px] ${
                  padding === p.val
                    ? 'bg-brand-50 border-brand-300 text-brand-700 font-semibold'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Insert New Element */}
      <div className="space-y-2 pt-2 border-t border-slate-200">
        <div className="text-xs font-bold text-slate-700 uppercase tracking-wide">Add New Item After This</div>
        <div className="grid grid-cols-3 gap-1.5">
          {[
            { type: 'heading', label: 'Heading' },
            { type: 'paragraph', label: 'Paragraph' },
            { type: 'button', label: 'Button' },
            { type: 'image', label: 'Picture' },
            { type: 'link', label: 'Link' },
            { type: 'divider', label: 'Line' },
            { type: 'table', label: 'Table' },
            { type: 'form', label: 'Form' },
            { type: 'video', label: 'Video' },
            { type: 'list', label: 'List' },
            { type: 'accordion', label: 'FAQ Item' },
            { type: 'card', label: 'Info Card' }
          ].map((item) => (
            <button
              key={item.type}
              type="button"
              disabled={busy}
              onClick={() => onAction('insert_element', { insertType: item.type, position: 'after' })}
              className="inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 disabled:opacity-50"
            >
              <Plus className="w-3 h-3 text-brand-600" />
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Media Library Picker Modal */}
      {showMediaPicker && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-5 space-y-4 max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Choose a Picture</h3>
              <button
                type="button"
                onClick={() => setShowMediaPicker(false)}
                className="text-xs text-slate-500 hover:text-slate-800"
              >
                Close
              </button>
            </div>
            <input
              type="text"
              value={mediaSearch}
              onChange={(e) => setMediaSearch(e.target.value)}
              placeholder="Search pictures by name..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
            />
            <div className="overflow-y-auto grid grid-cols-3 sm:grid-cols-4 gap-3">
              {mediaList
                .filter((m) => {
                  if (!mediaSearch.trim()) return true;
                  const q = mediaSearch.toLowerCase();
                  return (
                    (m.originalFilename || '').toLowerCase().includes(q) ||
                    (m.alt || '').toLowerCase().includes(q) ||
                    (m.url || '').toLowerCase().includes(q)
                  );
                })
                .map((m) => (
                <button
                  key={m._id}
                  type="button"
                  onClick={async () => {
                    const chosen = m.webpUrl || m.url;
                    setShowMediaPicker(false);
                    if (mediaPickerMode === 'add_carousel_slide') {
                      await onAction('add_carousel_slide', { updates: { src: chosen, alt: m.alt || 'Banner slide' } });
                      addToast('Banner slide added!', 'success');
                    } else {
                      setSrc(chosen);
                      await onAction('update_element', { updates: { src: chosen } });
                      addToast('Picture updated!', 'success');
                    }
                  }}
                  className="border border-slate-200 rounded-xl overflow-hidden hover:border-brand-500 bg-slate-50"
                >
                  <img src={m.webpUrl || m.url} alt={m.alt || ''} className="w-full h-24 object-cover" />
                </button>
              ))}
              {mediaList.length === 0 && (
                <div className="col-span-full text-center text-sm text-slate-400 py-8">
                  No pictures in library yet. Use &quot;Upload New&quot; instead.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
