import { useEffect, useState } from 'react';
import { RotateCcw, Save } from 'lucide-react';
import { api } from '../api/client';
import { useSiteStore } from '../store/authStore';
import { useToastStore } from '../components/ui/Toast';

const FONT_OPTIONS = [
  { label: 'Keep Original Font', value: '' },
  { label: 'Inter (Clean Modern)', value: 'Inter' },
  { label: 'Poppins (Friendly Geometric)', value: 'Poppins' },
  { label: 'Roboto (Classic Sans)', value: 'Roboto' },
  { label: 'Open Sans (Readable)', value: 'Open Sans' },
  { label: 'Merriweather (Editorial Serif)', value: 'Merriweather' },
  { label: 'Playfair Display (Elegant Serif)', value: 'Playfair Display' }
];

const RADIUS_OPTIONS = [
  { label: 'Keep Original', value: '' },
  { label: 'Sharp Corners', value: '0px' },
  { label: 'Slightly Rounded', value: '6px' },
  { label: 'Soft Rounded', value: '12px' },
  { label: 'Pill Buttons', value: '9999px' }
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
  const addToast = useToastStore((s) => s.addToast);

  useEffect(() => {
    if (!currentSite) return;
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
    });
  }, [currentSite?._id]);

  const handleSave = async () => {
    await api.patch(`/sites/${currentSite._id}/theme`, { cssVariables: cssVars, design });
    addToast('Design updated across your whole website!', 'success');
  };

  const handleReset = async () => {
    if (!window.confirm('Reset all colors, fonts, and button styles back to the original website design?')) return;
    const { data } = await api.post(`/sites/${currentSite._id}/theme/reset`);
    setCssVars(data.theme?.cssVariables || {});
    setDesign({
      backgroundColor: '',
      textColor: '',
      accentColor: '',
      linkColor: '',
      fontFamily: '',
      buttonRadius: ''
    });
    addToast('Reset to original design', 'info');
  };

  if (!currentSite) return <div className="text-slate-500">Select a website first.</div>;

  const colorVars = Object.entries(cssVars).filter(([, v]) => /^#[0-9a-f]{3,8}$/i.test(String(v).trim()));

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Design & Colors</h1>
          <p className="text-sm text-slate-500">Customize your website&apos;s colors, fonts, and button shapes without touching code.</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium hover:bg-slate-50"
          >
            <RotateCcw className="w-4 h-4" /> Reset Original
          </button>
          <button
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700"
          >
            <Save className="w-4 h-4" /> Save Design
          </button>
        </div>
      </div>

      {/* Universal Design Controls */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
        <h2 className="font-bold text-slate-900 text-sm">Site-Wide Style Controls</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {[
            { key: 'backgroundColor', label: 'Page Background Color' },
            { key: 'textColor', label: 'Main Text Color' },
            { key: 'accentColor', label: 'Button & Accent Color' },
            { key: 'linkColor', label: 'Link Color' }
          ].map((item) => (
            <div key={item.key} className="flex items-center justify-between p-3 rounded-xl border border-slate-200">
              <div>
                <div className="text-sm font-medium text-slate-800">{item.label}</div>
                <div className="text-xs text-slate-400">{design[item.key] || 'Original'}</div>
              </div>
              <div className="flex items-center gap-2">
                {design[item.key] && (
                  <button
                    type="button"
                    onClick={() => setDesign((d) => ({ ...d, [item.key]: '' }))}
                    className="text-xs text-slate-400 hover:text-slate-700"
                  >
                    Clear
                  </button>
                )}
                <input
                  type="color"
                  value={design[item.key] || '#ffffff'}
                  onChange={(e) => setDesign((d) => ({ ...d, [item.key]: e.target.value }))}
                  className="w-10 h-8 rounded border cursor-pointer"
                />
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Website Font</label>
            <select
              value={design.fontFamily}
              onChange={(e) => setDesign((d) => ({ ...d, fontFamily: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
            >
              {FONT_OPTIONS.map((f) => (
                <option key={f.label} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Button Shape</label>
            <select
              value={design.buttonRadius}
              onChange={(e) => setDesign((d) => ({ ...d, buttonRadius: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
            >
              {RADIUS_OPTIONS.map((r) => (
                <option key={r.label} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Detected Theme Variables */}
      {colorVars.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <h2 className="font-bold text-slate-900 text-sm">Original Theme Palette</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {colorVars.map(([key, val]) => (
              <div key={key} className="flex items-center justify-between p-3 rounded-xl border border-slate-200">
                <span className="text-sm font-medium text-slate-800">{key.replace(/^--/, '').replace(/-/g, ' ')}</span>
                <input
                  type="color"
                  value={val}
                  onChange={(e) => setCssVars((prev) => ({ ...prev, [key]: e.target.value }))}
                  className="w-10 h-8 rounded border cursor-pointer"
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
