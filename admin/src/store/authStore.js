import { create } from 'zustand';
import { api } from '../api/client';

export const useAuthStore = create((set) => ({
  user: null,
  loading: true,
  error: null,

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
    set({ user: data.user, loading: false });
    return data.user;
  },

  logout: async () => {
    await api.post('/auth/logout').catch(() => {});
    set({ user: null });
  }
}));

export const useSiteStore = create((set) => ({
  sites: [],
  currentSite: null,
  loading: false,

  fetchSites: async () => {
    set({ loading: true });
    try {
      const { data } = await api.get('/sites');
      set((state) => ({
        sites: data.sites || [],
        currentSite:
          state.currentSite && data.sites?.some((s) => s._id === state.currentSite._id)
            ? data.sites.find((s) => s._id === state.currentSite._id)
            : data.sites?.[0] || null,
        loading: false
      }));
    } catch {
      set({ loading: false });
    }
  },

  setCurrentSite: (site) => set({ currentSite: site })
}));
