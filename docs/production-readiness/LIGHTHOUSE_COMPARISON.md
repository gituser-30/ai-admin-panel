# Lighthouse Comparison & Analysis

**Note:** Baseline Lighthouse reports were captured against the Vite **development** server (`localhost:5173`), which serves unminified/uncompressed dev bundles. Final production verification must be run against the **production build** (`nginx` / `vite preview` + `NODE_ENV=production`).

---

## 1. Baseline Scores (Provided)

| Target | Performance | Accessibility | Best Practices | SEO | FCP | LCP | CLS | Payload |
|---|---|---|---|---|---|---|---|---|
| **Public Website (Desktop)** | 87 | 83 | 92 | 85 | 1.3s | 2.0s | 0.005 | 25,706 KiB |
| **Public Website (Mobile)** | 56 | 80 | 92 | 85 | 6.4s | 15.2s | 0.006 | 25,706 KiB |
| **Admin Dashboard (Mobile)** | 45 | 89 | 92 | 92 | 13.8s | 25.8s | 0.212 | 5,051 KiB |

---

## 2. Implemented Changes Targeting Each Metric
- **Admin Dashboard (`45` Mobile Perf → Optimized Production Build)**:
  - Route-based `React.lazy` code splitting reduced entry JS from `490.55 kB` (or `~5 MB` dev) to **`18.56 kB` (`6.23 kB` gzip)** + `Dashboard.js` **`17.93 kB` (`4.26 kB` gzip)**.
  - Replaced 5 full-collection downloads with 1 lightweight `GET /api/sites/:id/dashboard-stats` call.
  - Added `noindex, nofollow`, `<meta name="description">`, `aria-label` on site `<select>`, and explicit logo `width`/`height` + `h-36` skeleton.
- **Public Website (`56` Mobile / `87` Desktop → Optimized SSR + Caching)**:
  - Added Express `zlib.gzip` compression + `365d immutable` caching on `/assets`.
  - Auto-swapped `.png`/`.jpg` to `.webp`, added `fetchpriority="high"` on LCP image + `loading="lazy"` on below-the-fold images.
  - Deferred non-critical stylesheets and added `font-display: swap`.
  - Fixed root `/robots.txt`, crawlable links (`javascript:` → `#top`), and SSR `aria-label` / `alt=""` attributes.
