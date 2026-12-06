/**
 * Run async worker over items with bounded concurrency, preserving output order.
 */
export async function mapWithConcurrency(items, concurrency, worker) {
  const limit = Math.max(1, Math.min(concurrency, items.length || 1));
  const results = new Array(items.length);
  let nextIndex = 0;

  async function runWorker() {
    while (true) {
      const idx = nextIndex++;
      if (idx >= items.length) return;
      results[idx] = await worker(items[idx], idx);
    }
  }

  await Promise.all(Array.from({ length: limit }, () => runWorker()));
  return results;
}

/**
 * Navigate without stalling 30s on sites with persistent analytics/websocket connections.
 * Waits for 'load' (fallback 'domcontentloaded'), then gives 'networkidle' up to 1.5s to settle.
 */
export async function navigateFast(page, url, timeoutMs = 15000) {
  let resp = null;
  try {
    resp = await page.goto(url, { waitUntil: 'load', timeout: timeoutMs });
  } catch {
    resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: timeoutMs }).catch(() => null);
  }
  await page.waitForLoadState('networkidle', { timeout: 1500 }).catch(() => {});
  return resp;
}
