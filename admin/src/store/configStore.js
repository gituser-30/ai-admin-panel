import { create } from 'zustand';
import { api } from '@/api/client';

// Public server config. A failed request means cloning stays OFF.
export const useConfigStore = create((set, get) => ({
  loaded: false,
  cloneEnabled: false,
  siteDomain: '',
  siteUrl: '',

  loadConfig: async () => {
    if (get().loaded) return;
    try {
      const { data } = await api.get('/config');
      set({
        loaded: true,
        cloneEnabled: data?.cloneEnabled === true,
        siteDomain: data?.siteDomain || '',
        siteUrl: data?.siteUrl || ''
      });
    } catch {
      set({ loaded: true, cloneEnabled: false });
    }
  }
}));

export function useFeature(name) {
  const cloneEnabled = useConfigStore((s) => s.cloneEnabled);
  if (name === 'clone') return cloneEnabled;
  return false;
}

export function siteViewUrl(config, site) {
  if (config?.siteUrl) return config.siteUrl;
  const domain = site?.domain || config?.siteDomain;
  return domain ? `/sites/${domain}/` : '';
}
