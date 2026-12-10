# Production Deployment Guide

## 1. System Requirements
- Node.js `>= 20.x` (verified on `v22.17.1`) or Docker Engine + Docker Compose v2
- MongoDB `7+` (or MongoDB Atlas)
- Redis `7+` (optional; falls back to in-process queue if `REDIS_URL` is omitted)
- Persistent storage volume mounted at `/app/storage` (or `server/storage`)

## 2. Environment Variables (`.env`)
Copy `.env.example` to `.env` and configure:
- `NODE_ENV=production`
- `MONGO_URI=<your-mongodb-connection-string>`
- `JWT_SECRET=<random-32+-char-secret>`
- `JWT_REFRESH_SECRET=<random-32+-char-secret>`
- `PUBLIC_BASE_URL=https://yourdomain.com`
- `ADMIN_BASE_URL=https://admin.yourdomain.com`
- `COOKIE_SECURE=auto` (requires HTTPS in production; set `false` only for local HTTP Docker testing)
- `REDIS_URL=redis://redis:6379` (optional)

## 3. Docker Compose Production Deployment
```bash
docker compose up -d --build
docker compose exec server npm run seed
```
- `admin` container builds static assets with Vite and serves via Nginx (`admin/nginx.conf`) with SPA fallback, gzip, and reverse proxying for `/api/`, `/socket.io/`, `/assets/`, and `/sites/`.
- `server` container runs `node src/server.js` with `init: true`, `shm_size: 1gb`, Playwright browsers, and `/api/health` Docker healthcheck.

## 4. Non-Docker Build & Start Commands
```bash
# Frontend
cd admin && npm ci && npm run build

# Backend
cd server && npm ci --omit=dev && npm run seed && npm start
```

## 5. Backups & Rollback
- **Database Backup**: `mongodump --uri="$MONGO_URI" --out=./backup-$(date +%F)`
- **Media Backup**: Archive `site_storage` volume (`/app/storage/sites`).
- **Rollback**: Restore previous Docker image tag / `git checkout <tag>` and run `mongorestore` if schema/data rollback is needed.

## 6. Post-Deployment Smoke Checks
1. `GET /api/health` returns `200 OK` with `"db": "connected"`.
2. `GET /robots.txt` returns `200 OK` (`User-agent: *`).
3. `GET /sites/www.nktt.edu.in/` renders homepage with images, dropdowns, and search working.
4. `node server/scripts/validate-routes.js www.nktt.edu.in` confirms all published routes render without errors.
