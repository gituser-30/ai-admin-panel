import { getErrorMessage } from '@/api/client';
import { addToast } from '@/components/ui/Toast';

export { getErrorMessage };

// Run an async action; show a toast on success or failure. Returns { ok, data }.
export async function runAction(promise, { success, error } = {}) {
  try {
    const data = await promise;
    if (success) addToast(success, 'success');
    return { ok: true, data };
  } catch (err) {
    addToast(getErrorMessage(err, error), 'error');
    return { ok: false, error: err };
  }
}
