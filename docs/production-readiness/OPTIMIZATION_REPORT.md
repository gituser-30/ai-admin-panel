# Optimization Report

**Date:** 2026-12-10

---

## 1. Frontend & Admin Dashboard Optimizations
- **Route-Based Code Splitting ([`admin/src/App.jsx`](../../admin/src/App.jsx), [`admin/vite.config.js`](../../admin/vite.config.js))**:
  - Converted 15 admin pages (`Dashboard`, `CloneWizard`, `PageEditor`, `Collections`, `MediaLibrary`, `Menus`, `Forms`, `Seo`, `Theme`, `History`, `Users`, `AuditLogs`, `Settings`, `Trash`, `Approvals`) to `React.lazy` + `Suspense`.
  - Split `react-vendor` (`180.13 kB` / `59.36 kB` gzip) and `ui-vendor` (`78.18 kB` / `28.27 kB` gzip).
  - Reduced entry chunk (`index.js`) to **`18.56 kB` (`6.23 kB` gzip)** and `Dashboard.js` to **`17.93 kB` (`4.26 kB` gzip)** (down from a single `490.55 kB` monolithic bundle).
- **Dashboard Aggregation API ([`sitesController.js`](../../server/src/controllers/sitesController.js), [`Dashboard.jsx`](../../admin/src/pages/Dashboard.jsx))**:
  - Added `GET /api/sites/:id/dashboard-stats` using MongoDB `countDocuments` + `.limit(3)` projection, eliminating 5 full-collection downloads on every dashboard load.
  - Matched loading skeleton height (`h-36`) to `DonutChart` to eliminate layout shift.

## 2. Public Website Rendering & Asset Delivery
- **Gzip Compression & 1-Year Immutable Caching ([`server/src/app.js`](../../server/src/app.js))**:
  - Added `zlib.gzip` compression middleware for HTML/JSON/text responses `> 1 KB`.
  - Increased `/assets` static cache to `365d` with `immutable: true`.
- **Auto-WebP, Lazy Loading, LCP Priority & CSS Deferral ([`renderPage.js`](../../server/src/services/renderer/renderPage.js))**:
  - Swapped `.png`/`.jpg` `<img>` sources to existing `.webp` siblings on disk.
  - Added `fetchpriority="high"` on the hero/LCP image and `loading="lazy" decoding="async"` on below-the-fold images.
  - Deferred secondary stylesheets (`media="print" onload="this.media='all'"`) and injected `font-display: swap` into `@font-face` rules.

## 3. MongoDB Indexes
- Added compound indexes:
  - `Page`: `{ siteId: 1, deletedAt: 1, status: 1 }` and `{ siteId: 1, updatedAt: -1 }`
  - `Block`: `{ siteId: 1, type: 1 }`
  - `Media`: `{ siteId: 1, originalUrl: 1 }`

## Remaining Limitations
- Cloned third-party JS/CSS bundles from the original site (`www.nktt.edu.in`) still contain unused CSS/JS rules inherent to Bootstrap/FontAwesome; removing them aggressively risks breaking dynamic CMS blocks.
