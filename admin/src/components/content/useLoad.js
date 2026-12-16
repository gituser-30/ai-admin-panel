import { useCallback, useEffect, useRef, useState } from 'react';
import { errorText } from './helpers';

/**
 * Load data with real loading and error states. Out-of-date answers are ignored.
 *   const { data, loading, error, reload, setData } = useLoad(() => api.get(...).then(r => r.data), [siteId]);
 * `loading` is true on the first load and on every reload; `data` keeps the old value while reloading.
 */
export function useLoad(fetcher, deps, { enabled = true } = {}) {
  const [state, setState] = useState({ data: null, loading: enabled, error: null });
  const seq = useRef(0);
  const fetchRef = useRef(fetcher);
  fetchRef.current = fetcher;

  const run = useCallback(async () => {
    const id = ++seq.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await fetchRef.current();
      if (id === seq.current) setState({ data, loading: false, error: null });
    } catch (err) {
      if (id === seq.current) setState((s) => ({ data: s.data, loading: false, error: errorText(err, 'We could not load this.') }));
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      setState({ data: null, loading: false, error: null });
      return undefined;
    }
    run();
    return () => { seq.current += 1; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ...(deps || [])]);

  const setData = useCallback((updater) => {
    setState((s) => ({ ...s, data: typeof updater === 'function' ? updater(s.data) : updater }));
  }, []);

  return { ...state, reload: run, setData };
}
