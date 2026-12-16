import { lazy, Suspense } from 'react';

// Compatibility layer: the old toast API (addToast / useToastStore) on top of sonner.
// sonner is loaded on first use so it stays out of the first page load.
const loadSonner = () => import('sonner');

export function addToast(message, type = 'info') {
  loadSonner().then(({ toast }) => {
    if (type === 'success') toast.success(message);
    else if (type === 'error') toast.error(message, { duration: 9000 });
    else toast(message);
  });
}

const api = {
  addToast,
  removeToast: (id) => loadSonner().then(({ toast }) => toast.dismiss(id))
};

// Old call style: useToastStore((s) => s.addToast) and useToastStore.getState().addToast.
export function useToastStore(selector) {
  return selector ? selector(api) : api;
}
useToastStore.getState = () => api;

const Toaster = lazy(() => import('@/components/ui/sonner').then((m) => ({ default: m.Toaster })));

export function ToastContainer() {
  return (
    <Suspense fallback={null}>
      <Toaster />
    </Suspense>
  );
}
