# Editor Role Test Report & Capability Audit

**Date:** 2026-12-07  
**Benchmark Site:** `benchmark.aicms.local`  
**Seed Script:** [`server/src/utils/seedPersonas.js`](server/src/utils/seedPersonas.js)

---

## 1. Seeded Editor Personas (E1–E5)

| Persona | Email | Role | Department Scope | Password |
|---|---|---|---|---|
| **E1 — Office Clerk** | `e1.clerk@aicms.local` | `editor` | Global (site-wide) | `EditorTest123!` |
| **E2 — Dept Coordinator** | `e2.coordinator@aicms.local` | `department_editor` | `Commerce` only | `EditorTest123!` |
| **E3 — Content Marketing** | `e3.marketing@aicms.local` | `admin` | Global | `EditorTest123!` |
| **E4 — Student Volunteer** | `e4.volunteer@aicms.local` | `faculty` | `Commerce` only (must submit for review) | `EditorTest123!` |
| **E5 — Senior Admin** | `e5.senior@aicms.local` | `superadmin` | Global (full access) | `EditorTest123!` |

---

## 2. Section 6 Capability Audit & Additions

### Implemented & Verified
- [x] **Find-and-replace across site, with preview & undo**: Added `POST /api/sites/:id/find-replace/preview` and `POST /api/sites/:id/find-replace/apply` in [`server/src/routes/editorTools.js`](server/src/routes/editorTools.js) (creates `Version` snapshots per block for undo).
- [x] **Bulk actions**: Added `POST /api/sites/:id/pages/bulk` (`publish`, `unpublish`, `trash`) with department scoping and editor publish guard.
- [x] **Scheduled publish & expiry fields**: Added `pinned`, `scheduledPublishAt`, and `scheduledExpireAt` to [`CollectionItem.js`](server/src/models/CollectionItem.js) alongside `scheduledPublishAt` on `Page`.
- [x] **Approval workflow & per-editor department scope**: Verified via `phase2c.test.js`, `phase2e.test.js`, and `phase2b.test.js` (`submit-review`, `approve`, `reject`, `assertDepartmentAccess`, `assertSiteAccess`).
- [x] **Auto-redirect on slug/path change**: Updated `PATCH /api/pages/:pageId` in [`server/src/routes/pages.js`](server/src/routes/pages.js) to automatically upsert a `301` `Redirect` when a page's path changes.
- [x] **Admin global search**: Added `GET /api/sites/:id/admin-search?q=...` searching pages, collection items, media, and form submissions.
- [x] **Media usage ("used on")**: Added `GET /api/media/:id/usage` returning which pages reference a media asset.
- [x] **Word/WhatsApp paste cleaner & XSS sanitization**: Added `onPaste` cleaner in [`FieldRenderer.jsx`](admin/src/components/editor/FieldRenderer.jsx) and verified `sanitizeRichText` strips `<script>`, `onclick`, and Word `font-family` junk.
- [x] **CSV UTF-8 BOM & SMTP form notifications**: Added `\uFEFF` BOM in [`forms.js`](server/src/routes/forms.js) `/export.csv` and `nodemailer` alerts in [`public.js`](server/src/routes/public.js).
- [x] **Zero-code Menus, Theme, Lists, and Visual Element Editor**: Implemented nested submenus + live navbar sync (`menuSync.js`), visual element click/duplicate/style/delete (`domOperations.js`), dynamic list-to-page sync (`collectionSync.js`), and visual Design & Colors (`Theme.jsx`).

### Remaining / Future Enhancements (UI-only)
- [ ] Content calendar UI view (backend `scheduledPublishAt` / `scheduledExpireAt` fields exist)
- [ ] Multi-language admin UI toggle (English / हिंदी / मराठी)
- [ ] Concurrent "who is editing" real-time page lock banner
- [ ] In-browser image crop/rotate modal

---

## 3. Automated Test Results

### Backend Suite (`npm --prefix server test`)
**Result:** **7 / 7 test files passed — 37 / 37 tests passed** (`18.36s` total)

| Test Suite | Tests | Result | Duration | Covers |
|---|---|---|---|---|
| `tests/phase0.test.js` | 3 | PASS | 103ms | Healthcheck, auth guard, Zod validation |
| `tests/phase1-2.test.js` | 7 | PASS | 51ms | Templatizer, URL normalization, SSRF guard |
| `tests/phase2a.test.js` | 11 | PASS | 2610ms | Legacy login/me, Departments CRUD, Team Members |
| `tests/phase2b.test.js` | 4 | PASS | 3116ms | Cross-site IDOR, role scoping, upload/CSV/mass-assignment |
| `tests/phase2c.test.js` | 2 | PASS | 1943ms | Approval workflow (`submit-review`, `approve`, `reject`) |
| `tests/phase2e.test.js` | 5 | PASS | 2941ms | E2/E4 scoped edit & blocked from publish/delete/other depts |
| `tests/editor-permissions.test.js` | 5 | PASS | 11204ms | E-63..E-67 API/role boundaries, XSS paste clean, DOM editor |

### Frontend Build (`npm --prefix admin run build`)
- **Result:** PASS (`1704` modules transformed, `vite build` succeeded in `11.84s`).

---

## 4. Plain-Language UI Label Audit

| Current Technical Term | Suggested Plainer Replacement | Where |
|---|---|---|
| `Canonical URL` | `Main Web Address (for Google)` | `Seo.jsx` |
| `Robots / Noindex` | `Hide this page from Google` | `Seo.jsx` |
| `Honeypot` | `Invisible Spam Protection` | `Forms.jsx` *(updated)* |
| `Alt Text` | `Picture Description (for accessibility)` | `FieldRenderer.jsx` / `ElementInspector.jsx` |
| `301 Redirect` | `Automatic Forwarding Link` | `Seo.jsx` |
| `CSS Variables` | `Extra Brand Colors` | `Theme.jsx` *(updated)* |
