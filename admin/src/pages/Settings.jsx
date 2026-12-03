import { useEffect, useState } from 'react';
import { Save, RefreshCw } from 'lucide-react';
import { api } from '../api/client';
import { useSiteStore } from '../store/authStore';
import { useToastStore } from '../components/ui/Toast';

export function Settings() {
  const { currentSite, fetchSites } = useSiteStore();
  const [name, setName] = useState('');
  const [analyticsId, setAnalyticsId] = useState('');
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const addToast = useToastStore((s) => s.addToast);

  useEffect(() => {
    if (!currentSite) return;
    setName(currentSite.name || '');
    setAnalyticsId(currentSite.settings?.analyticsId || '');
    setMaintenanceMode(Boolean(currentSite.settings?.maintenanceMode));
  }, [currentSite?._id]);

  const handleSave = async (e) => {
    e.preventDefault();
    await api.patch(`/sites/${currentSite._id}`, {
      name,
      settings: { analyticsId, maintenanceMode }
    });
    await fetchSites();
    addToast('Settings saved!', 'success');
  };

  const handleResync = async () => {
    if (!window.confirm('Check the original website for updates? Your existing edits will be preserved.')) return;
    await api.post(`/clone/${currentSite._id}/resync`);
    addToast('Re-sync started in background!', 'info');
  };

  if (!currentSite) return <div className="text-slate-500">Select a website first.</div>;

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Website Settings</h1>
        <p className="text-sm text-slate-500">General preferences for {currentSite.name}.</p>
      </div>

      <form onSubmit={handleSave} className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
        <div>
          <label className="block text-sm font-semibold text-slate-700 mb-1">Website Name</label>
          <input value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border text-sm" />
        </div>
        <div>
          <label className="block text-sm font-semibold text-slate-700 mb-1">Google Analytics ID (optional)</label>
          <input value={analyticsId} onChange={(e) => setAnalyticsId(e.target.value)} placeholder="G-XXXXXXXXXX" className="w-full px-3 py-2.5 rounded-xl border text-sm" />
        </div>
        <label className="flex items-center gap-3 text-sm text-slate-700 pt-2">
          <input type="checkbox" checked={maintenanceMode} onChange={(e) => setMaintenanceMode(e.target.checked)} className="w-4 h-4 rounded" />
          Turn on Maintenance Mode (shows a temporary &quot;We&apos;ll be back soon&quot; page to visitors)
        </label>

        <div className="pt-2 flex items-center justify-between">
          <button
            type="button"
            onClick={handleResync}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="w-4 h-4" /> Re-sync Original Site
          </button>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700"
          >
            <Save className="w-4 h-4" /> Save Settings
          </button>
        </div>
      </form>
    </div>
  );
}
