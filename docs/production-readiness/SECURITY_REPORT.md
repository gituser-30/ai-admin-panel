# Security Report

**Date:** 2026-12-10

---

## 1. Vulnerabilities Identified & Remediated
1. **Hardcoded Database Credentials (`Critical`)**: Removed hardcoded MongoDB Atlas URI default from `server/src/config/env.js`; enforced non-default `JWT_SECRET` and `JWT_REFRESH_SECRET` in `NODE_ENV=production`.
2. **SSRF Localhost Bypass (`Critical`)**: Restricted `allowLocalhostInTest` in `server/src/services/clone/pipeline.js` to `NODE_ENV !== 'production'`.
3. **Security Headers (`Medium`)**: Configured Helmet in `server/src/app.js` with `hsts` (production), `frameguard: { action: 'sameorigin' }`, `crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }`, and `referrerPolicy: { policy: 'strict-origin-when-cross-origin' }`.
4. **HTML Sanitization & XSS (`High`)**: Verified `sanitizeRichText` strips `<script>`, inline event handlers (`onclick`), and Word `mso-*` markup; verified `Pages` / `Block` / `Collection` / `Form` RBAC & department scoping via `phase2b.test.js`, `phase2e.test.js`, and `editor-permissions.test.js`.
5. **CSV Formula Injection (`Medium`)**: Verified `sanitizeCsvCell` + UTF-8 BOM in `server/src/routes/forms.js`.

## 2. Dependency Audit (`npm audit --omit=dev --audit-level=high`)
- **Server (`server/`)**: `14` advisories (`9 moderate, 3 high, 2 critical` — `mongodb`, `nodemailer`, `sharp`, `zod`, `cheerio`, `archiver`). All require major-version upgrades (`mongoose@9`, `nodemailer@10`, `cheerio@0.22`, `zod@4`). Not auto-forced to avoid breaking changes.
- **Admin (`admin/`)**: `3 high` advisories (`ws` via `socket.io-client`).

## 3. Manual Pre-Production Security Checklist
- [ ] Rotate any MongoDB Atlas / JWT credentials previously used in development `.env`.
- [ ] Set `COOKIE_SECURE=auto` behind an HTTPS-terminating reverse proxy.
- [ ] Schedule a controlled major-dependency upgrade window for `mongoose`, `nodemailer`, `sharp`, and `zod`.
