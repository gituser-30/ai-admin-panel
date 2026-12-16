import { useEffect, useState } from 'react';
import { RotateCcw, Save, Check, ChevronDown, ChevronUp, ExternalLink, Palette } from 'lucide-react';
import { api } from '../api/client';
import { useSiteStore } from '../store/authStore';
import { useToastStore } from '../components/ui/Toast';
import { useConfirm } from '@/components/common/confirm';
import { ErrorState } from '@/components/common/ErrorState';
import { getErrorMessage } from '@/lib/api';
import { useUnsavedGuard } from '@/components/settings/useUnsavedGuard';

const COLOR_PRESETS = [
  {
    name: 'Default NKTT look',
    desc: 'The current college design',
    backgroundColor: '',
    textColor: '',
    accentColor: '',
    linkColor: ''
  },
  {
    name: 'Classic Crimson',
    desc: 'Warm academic red & clean white',
    backgroundColor: '#ffffff',
    textColor: '#1e293b',
    accentColor: '#991b1b',
    linkColor: '#b91c1c'
  },
  {
    name: 'Royal Navy',
    desc: 'Trustworthy deep blue',
    backgroundColor: '#ffffff',
    textColor: '#0f172a',
    accentColor: '#1d4ed8',
    linkColor: '#1e40af'
  },
  {
    name: 'Emerald Green',
    desc: 'Fresh modern green',
    backgroundColor: '#f8fafc',
    textColor: '#1e293b',
    accentColor: '#047857',
    linkColor: '#059669'
  },
  {
    name: 'Warm Slate & Gold',
    desc: 'Editorial dark charcoal & amber',
    backgroundColor: '#fffbeb',
    textColor: '#1c1917',
    accentColor: '#b45309',
    linkColor: '#92400e'
  },
  {
    name: 'Clean Minimal',
    desc: 'Crisp black & soft gray',
    backgroundColor: '#ffffff',
    textColor: '#111827',
    accentColor: '#111827',
    linkColor: '#2563eb'
  }
];

const QUICK_SWATCHES = ['#991b1b', '#1d4ed8', '#047857', '#b45309', '#7c3aed', '#0f172a', '#ffffff'];

const FONT_OPTIONS = [
  { label: 'Default Font', sample: 'The font the website uses now', value: '' },
  { label: 'Inter', sample: 'Clean & modern for any business', value: 'Inter' },
  { label: 'Poppins', sample: 'Friendly & rounded', value: 'Poppins' },
  { label: 'Roboto', sample: 'Crisp & easy to read', value: 'Roboto' },
  { label: 'Open Sans', sample: 'Neutral & welcoming', value: 'Open Sans' },
  { label: 'Merriweather', sample: 'Classic newspaper / academic feel', value: 'Merriweather' },
  { label: 'Playfair Display', sample: 'Elegant editorial headings', value: 'Playfair Display' }
];

const RADIUS_OPTIONS = [
  { label: 'Default', previewClass: 'rounded', value: '' },
  { label: 'Square', previewClass: 'rounded-none', value: '0px' },
  { label: 'Slightly Rounded', previewClass: 'rounded-md', value: '6px' },
  { label: 'Soft Rounded', previewClass: 'rounded-xl', value: '12px' },
  { label: 'Pill Shape', previewClass: 'rounded-full', value: '9999px' }
];

export function Theme() {
  const { currentSite } = useSiteStore();
  const [cssVars, setCssVars] = useState({});
  const [design, setDesign] = useState({
    backgroundColor: '',
    textColor: '',
    accentColor: '',
    linkColor: '',
    fontFamily: '',
    buttonRadius: ''
  });
  const [saving, setSaving] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [previewKey, setPreviewKey] = useState(1);
  const addToast = useToastStore((s) => s.addToast);
  const confirm = useConfirm();
  const [loadError, setLoadError] = useState('');
  const [retryKey, setRetryKey] = useState(0);
  const [dirty, setDirty] = useState(false);
  useUnsavedGuard(dirty);
  const editDesign = (fn) => { setDirty(true); setDesign(fn); };
  const editCssVars = (fn) => { setDirty(true); setCssVars(fn); };

  useEffect(() => {
    if (!currentSite) return;
    setLoadError('');
    api.get(`/sites/${currentSite._id}/theme`).then(({ data }) => {
      setCssVars(data.theme?.cssVariables || {});
      setDesign({
        backgroundColor: data.theme?.design?.backgroundColor || '',
        textColor: data.theme?.design?.textColor || '',
        accentColor: data.theme?.design?.accentColor || '',
        linkColor: data.theme?.design?.linkColor || '',
        fontFamily: data.theme?.design?.fontFamily || '',
        buttonRadius: data.theme?.design?.buttonRadius || ''
      });
      setDirty(false);
    }).catch((err) => setLoadError(getErrorMessage(err, 'We could not load your colors and fonts.')));
  }, [currentSite?._id, retryKey]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.patch(`/sites/${currentSite._id}/theme`, { cssVariables: cssVars, design });
      setPreviewKey((k) => k + 1);
      setDirty(false);
      addToast('Design saved and updated across your entire website!', 'success');
    } catch (err) {
      addToast(err.response?.data?.error?.message || 'Could not save design', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    const ok = await confirm({ title: 'Reset the design?', description: 'All colors, fonts, and button shapes go back to the default NKTT design on the live website.', confirmLabel: 'Reset design', destructive: true });
    if (!ok) return;
    let data;
    try {
      ({ data } = await api.post(`/sites/${currentSite._id}/theme/reset`));
    } catch (err) {
      addToast(getErrorMessage(err, 'Could not reset the design.'), 'error');
      return;
    }
    setCssVars(data.theme?.cssVariables || {});
    setDesign({
      backgroundColor: '',
      textColor: '',
      accentColor: '',
      linkColor: '',
      fontFamily: '',
      buttonRadius: ''
    });
    setPreviewKey((k) => k + 1);
    addToast('Reset to default design', 'info');
  };

  const applyPreset = (preset) => {
    editDesign((prev) => ({
      ...prev,
      backgroundColor: preset.backgroundColor,
      textColor: preset.textColor,
      accentColor: preset.accentColor,
      linkColor: preset.linkColor
    }));
  };

  if (loadError) return <ErrorState title="We could not load this page" message={loadError} onRetry={() => setRetryKey((k) => k + 1)} />;
  if (!currentSite) return <div className="text-slate-500">Your website is not set up yet. Please contact the NKTT web administrator.</div>;

  const colorVars = Object.entries(cssVars).filter(
    ([k, v]) => /^#[0-9a-f]{3,8}$/i.test(String(v).trim()) && !k.startsWith('--bs-')
  );

  const previewUrl = `/sites/${currentSite.domain}/?preview=${currentSite.previewToken}`;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Design &amp; Colors</h1>
          <p className="text-sm text-slate-500">
            Pick a look below or choose your own colors, font, and button style — no coding needed.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="w-4 h-4" /> Reset to Default
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700 disabled:opacity-50"
          >
            <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save & Apply'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Easy Zero-Code Controls */}
        <div className="xl:col-span-7 space-y-6">
          {/* 1. One-Click Color Themes */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <div>
              <h2 className="font-bold text-slate-900 text-base">1. Pick a Ready-Made Color Theme</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Click any theme to set matching background, text, button, and link colors automatically.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {COLOR_PRESETS.map((preset) => {
                const isActive =
                  design.backgroundColor === preset.backgroundColor &&
                  design.textColor === preset.textColor &&
                  design.accentColor === preset.accentColor &&
                  design.linkColor === preset.linkColor;
                return (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className={`text-left p-3.5 rounded-xl border transition-all ${
                      isActive
                        ? 'border-brand-600 bg-brand-50/40 ring-2 ring-brand-500/20'
                        : 'border-slate-200 hover:border-slate-300 bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm text-slate-900">{preset.name}</span>
                      {isActive && <Check className="w-4 h-4 text-brand-600 shrink-0" />}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">{preset.desc}</p>
                    {preset.accentColor ? (
                      <div className="flex items-center gap-1.5 mt-2.5">
                        {[preset.backgroundColor, preset.textColor, preset.accentColor, preset.linkColor].map((c, i) => (
                          <span
                            key={i}
                            className="w-5 h-5 rounded-full border border-slate-200"
                            style={{ backgroundColor: c }}
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="mt-2.5 text-[11px] font-medium text-slate-400">Uses the default colors</div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Fine-Tune Individual Colors */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <div>
              <h2 className="font-bold text-slate-900 text-base">2. Customize Individual Colors (Optional)</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Pick a color or click a quick swatch below any item.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[
                { key: 'backgroundColor', label: 'Page Background', help: 'Main background behind your pages' },
                { key: 'textColor', label: 'Main Text', help: 'Paragraphs and body text' },
                { key: 'accentColor', label: 'Buttons & Highlights', help: 'Primary buttons and call-to-actions' },
                { key: 'linkColor', label: 'Clickable Links', help: 'Text links across the website' }
              ].map((item) => (
                <div key={item.key} className="p-3.5 rounded-xl border border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-slate-800">{item.label}</div>
                      <div className="text-[11px] text-slate-400">{item.help}</div>
                    </div>
                    <input
                      type="color"
                      value={design[item.key] || '#ffffff'}
                      onChange={(e) => editDesign((d) => ({ ...d, [item.key]: e.target.value }))}
                      className="w-10 h-9 rounded-lg border border-slate-300 cursor-pointer shrink-0"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-1 pt-1">
                    <div className="flex items-center gap-1">
                      {QUICK_SWATCHES.map((swatch) => (
                        <button
                          key={swatch}
                          type="button"
                          onClick={() => editDesign((d) => ({ ...d, [item.key]: swatch }))}
                          className={`w-5 h-5 rounded-full border ${
                            design[item.key] === swatch ? 'ring-2 ring-brand-500 border-white' : 'border-slate-300'
                          }`}
                          style={{ backgroundColor: swatch }}
                          title={swatch}
                        />
                      ))}
                    </div>
                    {design[item.key] && (
                      <button
                        type="button"
                        onClick={() => editDesign((d) => ({ ...d, [item.key]: '' }))}
                        className="text-[11px] text-slate-400 hover:text-slate-700"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 3. Font & Button Shape */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
            <h2 className="font-bold text-slate-900 text-base">3. Font &amp; Button Style</h2>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">Website Font</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {FONT_OPTIONS.map((f) => {
                  const selected = design.fontFamily === f.value;
                  return (
                    <button
                      key={f.label}
                      type="button"
                      onClick={() => editDesign((d) => ({ ...d, fontFamily: f.value }))}
                      className={`text-left p-3 rounded-xl border transition-colors ${
                        selected
                          ? 'border-brand-600 bg-brand-50/40'
                          : 'border-slate-200 hover:border-slate-300 bg-white'
                      }`}
                    >
                      <div
                        className="font-semibold text-sm text-slate-900"
                        style={f.value ? { fontFamily: `"${f.value}", sans-serif` } : undefined}
                      >
                        {f.label}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{f.sample}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">Button Corner Shape</label>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {RADIUS_OPTIONS.map((r) => {
                  const selected = design.buttonRadius === r.value;
                  return (
                    <button
                      key={r.label}
                      type="button"
                      onClick={() => editDesign((d) => ({ ...d, buttonRadius: r.value }))}
                      className={`p-2.5 rounded-xl border text-center space-y-1.5 ${
                        selected
                          ? 'border-brand-600 bg-brand-50/40'
                          : 'border-slate-200 hover:border-slate-300 bg-white'
                      }`}
                    >
                      <div
                        className={`mx-auto w-14 h-6 bg-slate-800 ${r.previewClass}`}
                      />
                      <div className="text-[11px] font-medium text-slate-700">{r.label}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Optional Advanced Brand Colors (only non-Bootstrap variables) */}
          {colorVars.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowAdvanced((s) => !s)}
                className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-slate-50"
              >
                <div className="flex items-center gap-2">
                  <Palette className="w-4 h-4 text-slate-500" />
                  <div>
                    <div className="text-sm font-bold text-slate-900">Extra Brand Colors ({colorVars.length})</div>
                    <div className="text-xs text-slate-500">Optional fine-tuning for the website colors</div>
                  </div>
                </div>
                {showAdvanced ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
              </button>

              {showAdvanced && (
                <div className="px-6 pb-6 grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-slate-100 pt-4">
                  {colorVars.map(([key, val]) => (
                    <div key={key} className="flex items-center justify-between p-3 rounded-xl border border-slate-200">
                      <span className="text-xs font-medium text-slate-800 capitalize">
                        {key.replace(/^--/, '').replace(/[-_]/g, ' ')}
                      </span>
                      <input
                        type="color"
                        value={val}
                        onChange={(e) => editCssVars((prev) => ({ ...prev, [key]: e.target.value }))}
                        className="w-9 h-7 rounded border cursor-pointer"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Instant Sample Preview + Live Site Preview */}
        <div className="xl:col-span-5 space-y-4 xl:sticky xl:top-6">
          {/* Instant Style Card Preview (updates immediately before saving!) */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 uppercase tracking-wide">Instant Style Preview</span>
              <span className="text-[11px] text-slate-400">Updates as you click</span>
            </div>
            <div
              className="rounded-xl border border-slate-200 p-5 space-y-3 transition-colors"
              style={{
                backgroundColor: design.backgroundColor || '#ffffff',
                color: design.textColor || '#1e293b',
                fontFamily: design.fontFamily ? `"${design.fontFamily}", sans-serif` : undefined
              }}
            >
              <div className="text-lg font-bold">Sample Page Heading</div>
              <p className="text-xs leading-relaxed opacity-85">
                This is how your paragraphs and{' '}
                <span
                  className="underline font-medium"
                  style={{ color: design.linkColor || '#2563eb' }}
                >
                  clickable links
                </span>{' '}
                will look across your website.
              </p>
              <div className="pt-1 flex items-center gap-2">
                <span
                  className="inline-block px-4 py-2 text-xs font-semibold text-white"
                  style={{
                    backgroundColor: design.accentColor || '#991b1b',
                    borderRadius: design.buttonRadius || '8px'
                  }}
                >
                  Sample Button
                </span>
              </div>
            </div>
          </div>

          {/* Live website preview */}
          <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700 uppercase tracking-wide">Your Live Website</span>
              <a
                href={previewUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline"
              >
                Open Full Screen <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <div className="h-[420px] bg-slate-100">
              <iframe
                key={previewKey}
                src={previewUrl}
                title="Theme Live Preview"
                className="w-full h-full border-0"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
