import { useEffect, useState } from 'react';

const GENERIC_FORBIDDEN = 'You do not have permission to do this. Please ask a site administrator if you need access.';

/** Plain-words message for a failed request. Always a string. */
export function errorText(err, fallback = 'Something went wrong. Please try again.') {
  const status = err?.response?.status;
  const serverMessage = err?.response?.data?.error?.message || err?.response?.data?.message;
  if (!err?.response) {
    if (err?.code === 'ERR_CANCELED') return fallback;
    return 'We could not reach the server. Please check your internet connection and try again.';
  }
  if (status === 403) {
    return serverMessage && !/^forbidden$/i.test(serverMessage) ? serverMessage : GENERIC_FORBIDDEN;
  }
  if (status === 413) return serverMessage || 'This file is too big. The limit is 15 MB.';
  if (status === 429) return 'Too many requests. Please wait a minute and try again.';
  if (status >= 500) return serverMessage && status !== 500 ? serverMessage : 'The server had a problem. Please try again in a moment.';
  return serverMessage || fallback;
}

/** Returns `value` after it has stopped changing for `delay` ms. */
export function useDebounced(value, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return debounced;
}

export function formatDate(value) {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function formatBytes(n) {
  if (!n && n !== 0) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function slugify(text) {
  return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
