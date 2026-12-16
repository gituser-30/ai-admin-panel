#!/usr/bin/env bash
# One-command local dev: MongoDB (docker) + server (5000) + admin (5173).
# Safe to run repeatedly. Ctrl+C stops server and admin; MongoDB keeps running.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

MONGO_NAME=nktt-mongo
MONGO_VOLUME=nktt-mongo-data
MONGO_PORT=27017

[ -f .env ] || { echo "No .env found. Run: cp .env.example .env"; exit 1; }

# Read MONGO_URI without printing it; only allow localhost / 127.0.0.1.
# A MONGO_URI already set in your shell wins over .env (dotenv never overrides it).
HOST="$(node -e '
  const fs=require("fs");
  const l=fs.readFileSync(".env","utf8").split(/\r?\n/).find(x=>/^\s*MONGO_URI\s*=/.test(x))||"";
  let v=process.env.MONGO_URI||l.replace(/^[^=]*=/,"").trim().replace(/^["\x27]|["\x27]$/g,"");
  const m=v.match(/^mongodb:\/\/(?:[^@\/]*@)?([^:\/,?]+)(?::(\d+))?/);
  if(!m||/^mongodb\+srv/.test(v)||v.includes(",")){process.stdout.write("invalid");process.exit(0)}
  process.stdout.write(m[1]+" "+(m[2]||"27017"));
')"
H="${HOST%% *}"; P="${HOST##* }"
if [ "$H" != "localhost" ] && [ "$H" != "127.0.0.1" ]; then
  echo "Refusing to start: MONGO_URI in .env must point to localhost or 127.0.0.1 (value not shown)."
  exit 1
fi
MONGO_PORT="$P"

# MongoDB container
if docker ps --format '{{.Names}}' | grep -qx "$MONGO_NAME"; then
  echo "MongoDB: $MONGO_NAME already running"
elif docker ps -a --format '{{.Names}}' | grep -qx "$MONGO_NAME"; then
  echo "MongoDB: starting $MONGO_NAME"; docker start "$MONGO_NAME" >/dev/null
else
  echo "MongoDB: creating $MONGO_NAME on 127.0.0.1:$MONGO_PORT"
  docker run -d --name "$MONGO_NAME" --restart unless-stopped \
    -p "127.0.0.1:$MONGO_PORT:27017" -v "$MONGO_VOLUME:/data/db" --memory 1g mongo:7 >/dev/null
fi
printf "Waiting for MongoDB"
for _ in $(seq 1 60); do
  if docker exec "$MONGO_NAME" mongosh --quiet --eval 'db.runCommand({ping:1}).ok' >/dev/null 2>&1; then echo " ok"; break; fi
  printf "."; sleep 1
done
docker exec "$MONGO_NAME" mongosh --quiet --eval 'db.runCommand({ping:1}).ok' >/dev/null 2>&1 || { echo " MongoDB did not become ready"; exit 1; }

# Dependencies
[ -d server/node_modules ] || (cd server && npm ci)
[ -d admin/node_modules ]  || (cd admin && npm ci)
[ -d .playwright-browsers ] || (cd server && npm run install-browsers) || echo "Warning: Playwright browsers not installed (cloning will not work)"

# Admin user (the seed script skips if it already exists)
(cd server && npm run seed)

# Start server and admin
PIDS=()
cleanup() {
  trap - INT TERM EXIT
  echo; echo "Stopping server and admin (MongoDB keeps running)..."
  for p in "${PIDS[@]:-}"; do [ -n "$p" ] && kill -- -"$p" 2>/dev/null || true; done
  wait 2>/dev/null || true
}
trap cleanup INT TERM EXIT

(cd server && exec setsid npm run dev) & PIDS+=($!)
(cd admin  && exec setsid npm run dev) & PIDS+=($!)

echo
echo "Server: http://localhost:5000/api/health"
echo "Admin:  http://localhost:5173"
echo "Press Ctrl+C to stop."
wait -n || true
