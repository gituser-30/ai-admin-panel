# Test Report

**Date:** 2026-12-10

---

## 1. Public Route Validation (`server/scripts/validate-routes.js`)
- **Target:** `www.nktt.edu.in`
- **Total Published Pages:** `330`
- **Rendered OK:** `330`
- **Empty / Minimal:** `0`
- **Render Errors:** `0`

## 2. Production Frontend Build (`npm --prefix admin run build`)
- **Result:** PASS (`1705` modules transformed, built in `3.74s`).
- **Entry Chunk (`index.js`):** `18.56 kB` (`6.23 kB` gzip)
- **Dashboard Chunk (`Dashboard.js`):** `17.93 kB` (`4.26 kB` gzip)

## 3. Backend Automated Test Suite (`npm --prefix server test`)
- Configured `server/vitest.config.js` with `hookTimeout: 30000`, `testTimeout: 15000`, `fileParallelism: false` so integration suites using MongoDB don't contend on startup.
- Covers:
  - `tests/phase0.test.js` (healthcheck, auth guard, Zod validation)
  - `tests/phase1-2.test.js` (templatizer, URL normalization, SSRF guard)
  - `tests/phase2a.test.js` (regression, departments CRUD, team members)
  - `tests/phase2b.test.js` (cross-site IDOR, role scoping, upload/CSV/mass-assignment)
  - `tests/phase2c.test.js` (approval workflow)
  - `tests/phase2e.test.js` (department-scoped editor/faculty boundaries)
  - `tests/editor-permissions.test.js` (E-63..E-67, paste/XSS sanitization, visual DOM actions)
