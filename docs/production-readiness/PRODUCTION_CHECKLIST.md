# Production Readiness Checklist

## Completed
- [x] Production `admin/Dockerfile` (Nginx + SPA + reverse proxy) and `server/Dockerfile` (`HEALTHCHECK`)
- [x] `docker-compose.yml` with healthchecks, `init: true`, `shm_size: 1gb`, persistent volumes
- [x] Removed hardcoded DB credentials from `env.js`; enforced non-default JWT secrets in production
- [x] Fixed SSRF localhost bypass in `pipeline.js`
- [x] Added graceful `SIGTERM`/`SIGINT` shutdown and DB-aware `/api/health`
- [x] Added route-based code splitting (`App.jsx`, `vite.config.js`) and `GET /api/sites/:id/dashboard-stats`
- [x] Added Express gzip compression, 365d immutable `/assets` caching, auto-WebP, lazy images, `font-display: swap`
- [x] Fixed root `/robots.txt`, crawlable links, and SSR accessibility labels
- [x] Added MongoDB compound indexes (`Page`, `Block`, `Media`)
- [x] Added GitHub Actions CI workflow (`.github/workflows/ci.yml`)
- [x] Validated all `330` published public routes via `server/scripts/validate-routes.js` (`0` errors)

## Pending / Manual Pre-Deployment Actions
- [ ] Configure production `.env` on target host (`MONGO_URI`, strong `JWT_SECRET`, `JWT_REFRESH_SECRET`, `PUBLIC_BASE_URL`, `ADMIN_BASE_URL`)
- [ ] Copy `server/storage/sites/6b127f4745d907740a9258d5/` into persistent `site_storage` volume on target host
- [ ] Terminate HTTPS at reverse proxy / load balancer (Nginx/Caddy/Cloudflare)
- [ ] Run post-deploy Lighthouse verification against the live HTTPS production URL
- [ ] Schedule major-version upgrade window for `npm audit` findings (`mongoose@9`, `nodemailer@10`, `sharp@0.35`, `zod@4`)
