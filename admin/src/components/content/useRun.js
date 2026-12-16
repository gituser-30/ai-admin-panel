import { useCallback, useState } from 'react';
import { addToast } from '@/components/ui/Toast';
import { errorText } from './helpers';

/**
 * Run a write request. While it runs, `isBusy(key)` is true so the button can be disabled.
 *   const { run, isBusy } = useRun();
 *   const { ok, data } = await run('publish:' + id, () => api.post(...), { success: 'Page is live', error: 'Could not publish' });
 */
export function useRun() {
  const [busy, setBusy] = useState({});

  const run = useCallback(async (key, fn, { success, error, successType = 'success' } = {}) => {
    setBusy((b) => ({ ...b, [key]: true }));
    try {
      const data = await fn();
      if (success) addToast(typeof success === 'function' ? success(data) : success, successType);
      return { ok: true, data };
    } catch (err) {
      const message = errorText(err, error);
      addToast(message, 'error');
      return { ok: false, error: err, message };
    } finally {
      setBusy((b) => {
        const { [key]: _gone, ...rest } = b;
        return rest;
      });
    }
  }, []);

  const isBusy = useCallback((key) => Boolean(busy[key]), [busy]);
  const anyBusy = Object.keys(busy).length > 0;
  return { run, isBusy, anyBusy };
}
