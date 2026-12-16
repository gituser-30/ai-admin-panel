import { create } from 'zustand';
import { api, setSessionExpiredHandler } from '@/api/client';

export const useAuthStore = create((set) => ({
  user: null,
  loading: true,
  error: null,
  sessionExpired: false,

  checkAuth: async () => {
    set({ loading: true });
    try {
      const { data } = await api.get('/auth/me');
      set({ user: data.user, loading: false, error: null });
    } catch {
      set({ user: null, loading: false });
    }
  },

  login: async (email, password) => {
    set({ error: null });
    const { data } = await api.post('/auth/login', { email, password });
    useSiteStore.getState().reset();
    set({ user: data.user, loading: false, sessionExpired: false });
    return data.user;
  },

  // Called when the session cannot be renewed.
  expire: () => {
    useSiteStore.getState().reset();
    set({ user: null, loading: false, sessionExpired: true });
  },

  logout: async () => {
    await api.post('/auth/logout').catch(() => {});
    useSiteStore.getState().reset();
    set({ user: null, sessionExpired: false });
  }
}));

let sitesPromise = null;

// One site is expected. The first site is selected automatically.
export const useSiteStore = create((set) => ({
  sites: [],
  currentSite: null,
  loading: false,
  loaded: false,
  error: false,

  fetchSites: async (force = false) => {
    if (sitesPromise && !force) return sitesPromise;
    set({ loading: true, error: false });
    sitesPromise = (async () => {
      try {
        const { data } = await api.get('/sites');
        set((state) => ({
          sites: data.sites || [],
          currentSite:
            state.currentSite && data.sites?.some((s) => s._id === state.currentSite._id)
              ? data.sites.find((s) => s._id === state.currentSite._id)
              : data.sites?.[0] || null,
          loading: false,
          loaded: true,
          error: false
        }));
      } catch {
        set({ loading: false, loaded: true, error: true });
      } finally {
        sitesPromise = null;
      }
    })();
    return sitesPromise;
  },

  setCurrentSite: (site) => set({ currentSite: site }),

  reset: () => {
    sitesPromise = null;
    set({ sites: [], currentSite: null, loading: false, loaded: false, error: false });
  }
}));

setSessionExpiredHandler(() => {
  if (useAuthStore.getState().user) useAuthStore.getState().expire();
});
