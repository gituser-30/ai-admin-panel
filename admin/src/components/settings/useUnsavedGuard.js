import { useEffect } from 'react';

// Warns before closing or reloading the tab while there are unsaved changes.
// (The app uses BrowserRouter, so in-app links cannot be blocked from here.)
export function useUnsavedGuard(dirty) {
  useEffect(() => {
    if (!dirty) return undefined;
    const handler = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);
}
