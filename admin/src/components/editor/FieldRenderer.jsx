import { useState } from 'react';
import { Sparkles, Image as ImageIcon, Check, X } from 'lucide-react';
import { api } from '../../api/client';
import { useToastStore } from '../ui/Toast';

export function FieldRenderer({ field, value, onChange, pages = [], siteId }) {
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSuggestion, setAiSuggestion] = useState(null);
  const addToast = useToastStore((s) => s.addToast);

  const runAiImprove = async (action) => {
    const text = typeof value === 'string' ? value : '';
    if (!text.trim()) return;
    setAiLoading(true);
    try {
      const { data } = await api.post('/ai/improve-text', { text, action });
      if (data.result?.suggestion) {
        setAiSuggestion(data.result.suggestion);
      }
    } catch (err) {
      addToast(err.response?.data?.error?.message || 'AI helper unavailable', 'error');
    } finally {
      setAiLoading(false);
    }
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !siteId) return;
    const formData = new FormData();
    formData.append('file', file);
    try {
      const { data } = await api.post(`/sites/${siteId}/media`, formData);
      onChange({ ...(value || {}), url: data.media.url });
      addToast('Picture uploaded!', 'success');
    } catch (err) {
      addToast(err.response?.data?.error?.message || 'Upload failed', 'error');
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="block text-xs font-semibold text-slate-700">{field.label}</label>
        {(field.type === 'text' || field.type === 'textarea') && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={aiLoading}
              onClick={() => runAiImprove('improve')}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-violet-600 hover:text-violet-700 px-1.5 py-0.5 rounded bg-violet-50"
            >
              <Sparkles className="w-3 h-3" />
              {aiLoading ? 'Thinking...' : 'Improve'}
            </button>
          </div>
        )}
      </div>

      {field.helpText && <p className="text-[11px] text-slate-400">{field.helpText}</p>}

      {aiSuggestion && (
        <div className="p-2.5 rounded-xl bg-violet-50 border border-violet-200 text-xs space-y-2">
          <div className="font-semibold text-violet-900">AI Suggestion:</div>
          <div className="text-slate-800">{aiSuggestion}</div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                onChange(aiSuggestion);
                setAiSuggestion(null);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-600 text-white font-medium"
            >
              <Check className="w-3 h-3" /> Accept
            </button>
            <button
              type="button"
              onClick={() => setAiSuggestion(null)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border text-slate-600"
            >
              <X className="w-3 h-3" /> Reject
            </button>
          </div>
        </div>
      )}

      {field.type === 'text' && (
        <input
          type="text"
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value)}
          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
        />
      )}

      {(field.type === 'textarea' || field.type === 'richtext') && (
        <textarea
          rows={3}
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value)}
          onPaste={(e) => {
            const html = e.clipboardData?.getData('text/html');
            const plain = e.clipboardData?.getData('text/plain');
            if (html && plain && /mso-|class="?Mso|font-family:/i.test(html)) {
              e.preventDefault();
              const cleaned = plain.replace(/\r\n/g, '\n').trim();
              onChange((value ? `${value}\n` : '') + cleaned);
            }
          }}
          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
        />
      )}

      {field.type === 'image' && (
        <div className="space-y-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
          {value?.url ? (
            <img src={value.url} alt={value.alt || ''} className="w-full h-28 object-cover rounded-lg border" />
          ) : (
            <div className="w-full h-24 rounded-lg border border-dashed border-slate-300 flex items-center justify-center text-slate-400">
              <ImageIcon className="w-6 h-6" />
            </div>
          )}
          <label className="block w-full text-center py-1.5 px-3 rounded-lg bg-white border border-slate-300 text-xs font-medium text-slate-700 cursor-pointer hover:bg-slate-100">
            Replace Picture
            <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
          </label>
          <input
            type="text"
            value={value?.alt || ''}
            onChange={(e) => onChange({ ...(value || {}), alt: e.target.value })}
            placeholder="Describe this picture (alt text)"
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
          />
        </div>
      )}

      {(field.type === 'link' || field.type === 'button') && (
        <div className="space-y-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
          <input
            type="text"
            value={value?.label ?? ''}
            onChange={(e) => onChange({ ...(value || {}), label: e.target.value })}
            placeholder="Button / link text"
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
          />
          <select
            value={pages.some((p) => p.path === value?.url) ? value?.url : '__custom__'}
            onChange={(e) => {
              if (e.target.value !== '__custom__') {
                onChange({ ...(value || {}), url: e.target.value });
              }
            }}
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
          >
            <option value="__custom__">Custom web address / email / phone</option>
            {pages.map((p) => (
              <option key={p._id} value={p.path}>
                Page: {p.title} ({p.path})
              </option>
            ))}
          </select>
          <input
            type="text"
            value={value?.url ?? ''}
            onChange={(e) => onChange({ ...(value || {}), url: e.target.value })}
            placeholder="https://... or /about or mailto:..."
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
          />
        </div>
      )}

      {(field.type === 'boolean' || field.type === 'toggle') && (
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={Boolean(value)}
            onChange={(e) => onChange(e.target.checked)}
            className="w-4 h-4 rounded text-brand-600"
          />
          Enabled
        </label>
      )}

      {field.type === 'color' && (
        <input
          type="color"
          value={value || '#000000'}
          onChange={(e) => onChange(e.target.value)}
          className="w-12 h-9 rounded border border-slate-300 cursor-pointer"
        />
      )}
    </div>
  );
}
