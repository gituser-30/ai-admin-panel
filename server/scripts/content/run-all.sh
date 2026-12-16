#!/usr/bin/env bash
# Runs every content script in the right order against the database in MONGO_URI (must be local unless --allow-remote).
#   bash scripts/content/run-all.sh [--dry-run] [--skip-www] [--allow-remote]
# --skip-www leaves out everything that talks to www.nktt.edu.in (document download, page import).
set -euo pipefail
cd "$(dirname "$0")/../.."
DRY=""; SKIPWWW=0; REMOTE=""
for a in "$@"; do
  case "$a" in
    --dry-run) DRY="--dry-run" ;;
    --skip-www) SKIPWWW=1 ;;
    --allow-remote) REMOTE="--allow-remote" ;;
    *) echo "unknown flag $a" >&2; exit 2 ;;
  esac
done
run() { echo; echo "== $*"; node "$@"; }

# 1. files first: later steps look at what exists on disk
if [ "$SKIPWWW" = 1 ]; then run scripts/content/repair-files.js $DRY $REMOTE --skip-www; else run scripts/content/repair-files.js $DRY $REMOTE; fi
# 2. pages that exist on the live site but not in the database
if [ "$SKIPWWW" = 0 ]; then run scripts/content/import-missing-pages.js $DRY $REMOTE; fi
# 3. old URLs that no longer have a page, then page hygiene (uses the redirects above)
run scripts/content/redirects.js $DRY $REMOTE
run scripts/content/fix-pages.js $DRY $REMOTE
# 4. pictures loaded from other addresses, then smaller versions of every picture
if [ "$SKIPWWW" = 1 ]; then run scripts/content/localize-images.js $DRY $REMOTE --offline; else run scripts/content/localize-images.js $DRY $REMOTE; fi
if [ -z "$DRY" ]; then for d in storage/sites/*/; do run scripts/optimize-images.js --site-id "$(basename "$d")"; done; fi
# 5. theme css/js, then site-wide settings
run scripts/content/clean-theme-assets.js $DRY $REMOTE
run scripts/content/apply-site-settings.js $DRY $REMOTE
echo; echo "== all content scripts finished"
