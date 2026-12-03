import dns from 'dns/promises';
import net from 'net';
import { AppError } from '../../middleware/error.js';

const PRIVATE_V4_RANGES = [
  /^10\./,
  /^127\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^192\.168\./,
  /^0\./,
  /^100\.(6[4-9]|[7-9]\d|1[0-1]\d|12[0-7])\./
];

export function isPrivateIP(ip) {
  if (!ip) return true;
  if (net.isIPv4(ip)) {
    return PRIVATE_V4_RANGES.some((re) => re.test(ip));
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // ULA
    if (lower.startsWith('fe80:')) return true; // Link-local
    if (lower.startsWith('::ffff:')) {
      return isPrivateIP(lower.slice(7));
    }
    return false;
  }
  return true;
}

export async function assertSafeUrl(rawUrl, { allowLocalhostInTest = false } = {}) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new AppError('Please enter a valid website URL (e.g. https://example.com)', 400, 'INVALID_URL');
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new AppError('Only http and https websites can be cloned', 400, 'UNSUPPORTED_PROTOCOL');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!allowLocalhostInTest && (hostname === 'localhost' || hostname.endsWith('.local') || hostname.endsWith('.internal'))) {
    throw new AppError('Local or internal addresses cannot be cloned for security reasons', 400, 'SSRF_BLOCKED');
  }

  if (net.isIP(hostname)) {
    if (!allowLocalhostInTest && isPrivateIP(hostname)) {
      throw new AppError('Private IP addresses cannot be cloned', 400, 'SSRF_BLOCKED');
    }
    return parsed;
  }

  let records;
  try {
    records = await dns.lookup(hostname, { all: true });
  } catch {
    throw new AppError(`Could not resolve domain: ${hostname}`, 400, 'DNS_LOOKUP_FAILED');
  }

  if (!records || records.length === 0) {
    throw new AppError(`Could not resolve domain: ${hostname}`, 400, 'DNS_LOOKUP_FAILED');
  }

  for (const rec of records) {
    if (!allowLocalhostInTest && isPrivateIP(rec.address)) {
      throw new AppError('Target domain resolves to a private network address', 400, 'SSRF_BLOCKED');
    }
  }

  return parsed;
}

export async function safeFetch(url, options = {}) {
  const maxRedirects = options.maxRedirects ?? 5;
  const timeoutMs = options.timeoutMs ?? 20000;
  let currentUrl = url;

  for (let i = 0; i <= maxRedirects; i++) {
    await assertSafeUrl(currentUrl, { allowLocalhostInTest: options.allowLocalhostInTest });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(currentUrl, {
        ...options,
        redirect: 'manual',
        signal: controller.signal
      });
      if ([301, 302, 303, 307, 308].includes(res.status)) {
        const loc = res.headers.get('location');
        if (!loc) return res;
        currentUrl = new URL(loc, currentUrl).toString();
        continue;
      }
      return res;
    } finally {
      clearTimeout(timer);
    }
  }

  throw new AppError('Too many redirects while fetching URL', 400, 'TOO_MANY_REDIRECTS');
}
