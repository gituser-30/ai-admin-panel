# Complete Project Audit Report

**Project:** NKTT College Website & Content Management System (CMS)  
**Audit Date:** 2026-12-10

---

## Prioritized Findings

| Severity | Area | Finding | Root Cause | Affected Files |
|---|---|---|---|---|
| **Critical** | Security | Hardcoded MongoDB Atlas credentials as default in env schema | Leftover dev connection string in `env.js` | `server/src/config/env.js` |
| **Critical** | Security | SSRF localhost bypass in clone pipeline | `pipeline.js` lacked `NODE_ENV !== 'production'` check | `server/src/services/clone/pipeline.js` |
| **High** | Performance | Admin Dashboard fetched all 310+ full `Page` docs + all `Media`, `Collection`, `Form` docs on load | Client-side counting in `Dashboard.jsx` | `admin/src/pages/Dashboard.jsx`, `server/src/controllers/sitesController.js` |
| **High** | Performance | No route-based code splitting in Admin React app | Eager imports of `PageEditor`, `CloneWizard`, etc. | `admin/src/App.jsx`, `admin/vite.config.js` |
| **High** | Performance | Public site served uncompressed HTML/JSON and 7-day cache on content-hashed assets | No Express gzip middleware; short `maxAge: '7d'` | `server/src/app.js` |
| **High** | Performance | Public site served `.png`/`.jpg` instead of `.webp`, no `loading="lazy"` or `fetchpriority="high"`, and blocking secondary CSS | `renderPage.js` did not swap to `.webp` or defer non-core CSS | `server/src/services/renderer/renderPage.js` |
| **High** | SEO | Root `/robots.txt` returned HTML (`17 errors` in Lighthouse); `javascript:` links flagged non-crawlable | Only `/sites/:domain/robots.txt` existed | `server/src/app.js`, `admin/public/robots.txt`, `server/src/services/renderer/renderPage.js` |
| **Medium** | Accessibility | Icon-only buttons/links, `.modal` dialogs, and `<select>` in `Layout.jsx` lacked accessible names | Missing `aria-label` / `alt` attributes | `server/src/services/renderer/renderPage.js`, `admin/src/components/Layout.jsx` |
| **Medium** | Reliability | No `SIGTERM`/`SIGINT` graceful shutdown; `health` did not check DB state; `admin/Dockerfile` ran Vite dev server | Incomplete production container setup | `server/src/server.js`, `admin/Dockerfile`, `admin/nginx.conf`, `docker-compose.yml` |
| **Medium** | Database | Missing compound indexes for common `Page`, `Block`, `Media` queries | Single-field indexes only | `server/src/models/Page.js`, `Block.js`, `Media.js` |
