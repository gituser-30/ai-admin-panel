# Running the NKTT website in production

Three containers, started by `docker compose` from the repository root:

| Service | What it does | Port (host loopback only) |
| --- | --- | --- |
| `server` | Public website at `/`, the admin API at `/api`, files at `/assets` | 5000 |
| `admin` | Admin panel (nginx); passes `/api`, `/assets`, `/sites` on to `server` | 5173 |
| `mongo` | Database (profile `local-db`); not reachable from outside the compose network | none |

The host's Caddy serves `www.<domain>` from `server` and `admin.<domain>` from `admin`
(`deploy/Caddyfile.nktt`). On a host where Caddy runs in Docker on a shared network called `web`,
add `deploy/compose.oracle.yml` (see `COMPOSE_FILE` in `deploy/env.production.example`).

## First start

1. `cp deploy/env.production.example .env.production`, `chmod 600 .env.production`, then fill it in.
   Make the two JWT secrets with `openssl rand -hex 32` (different values).
2. `docker compose --env-file .env.production up -d --build`
3. Load the content (database dump and the `storage` folder), see "Content" below.
4. `curl -s http://127.0.0.1:5000/api/health` must answer `"ok":true`.

## Content

Pages live in MongoDB; pictures and documents in the `site_storage` volume (`/app/storage`).
Prepare both on a workstation, never on the live database:

1. Restore a fresh dump of the source database into a local MongoDB database named `nktt`
   (the name the server uses; `mongorestore --nsFrom '<source>.*' --nsTo 'nktt.*'`).
2. In `server/`: `MONGO_URI=mongodb://127.0.0.1:27017/nktt bash scripts/content/run-all.sh`
   (re-runnable; it restores missing files, imports missing pages, adds redirects for old
   addresses, brings externally hosted pictures into storage and makes smaller versions of them).
3. `mongodump --db nktt --archive --gzip > content.archive.gz` and
   `tar -czf storage.tar.gz -C server/storage --exclude='*/raw' --exclude='*/screenshots' .`
4. On the server, load them with `deploy/restore.sh` (it asks for confirmation and replaces
   what is there): put both files in one folder named `mongo.archive.gz` and `storage.tar.gz`.

## Backups and rollback

- `deploy/backup.sh` (nightly from cron) writes a database dump and a storage archive with
  checksums to `BACKUP_DIR` and keeps 14 days. Copy them off the server as well.
- `deploy/restore.sh <backup folder>` puts both back. Restart `server` afterwards.
- Code rollback: images are tagged per release (`IMAGE_TAG`); start the previous tag.

## Notes

- Website cloning is off (`CLONE_ENABLED=false`); the image has no browser.
- The server keeps rendered pages, the trimmed stylesheets and picture sizes in memory and
  under `storage/sites/<id>/derived`, so the first visit to a page after a restart is slower.
