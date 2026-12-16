# Content scripts

Idempotent, re-runnable scripts that bring a freshly loaded NKTT database (and `server/storage`) into shape. Run them again after every content reload.
All of them use the database in `MONGO_URI` (default `mongodb://127.0.0.1:27017/nktt_dev`) and **refuse a non-localhost URI unless `--allow-remote`**. Each takes `--dry-run` and prints a one-line `summary`.

    bash scripts/content/run-all.sh [--dry-run] [--skip-www]

| Script | What it does |
| --- | --- |
| `repair-files.js` | Finds `/assets/<siteId>/...` files referenced by published pages, the site and its css that are missing on disk; copies the same-named file from another site folder, else fetches `originalUrl`, checks type/size, writes atomically. Saves documents hosted on www.nktt.edu.in under `sites/<siteId>/files/<url path>`. Unfetched list: `.tmp/repair-files-unfetched.txt`. Live site: GET only, one at a time, 1.5 s apart, stops after 5 consecutive errors. |
| `import-missing-pages.js` | Imports pages that are on the live site but not in the DB through the clone pipeline's own steps, one page at a time (no screenshots/diff, reuses the global header, Groq key blanked). Confirms HTTP 200 first, checks title and word overlap afterwards. |
| `redirects.js` | 301 Redirect rows for old URLs with no page (list of "guess" rows to review is printed). Soft-deletes the pages that are only a copy of the home page. |
| `fix-pages.js` | `/https://...` paths, case/trailing-slash duplicates, blank titles; reports broken internal links to `.tmp/broken-links.json` and adds `/public/x -> /x` redirects. |
| `clean-theme-assets.js` | One ThemeAsset row per (type, originalUrl) whose file exists, ordered like the live home page, `site.theme` ids re-linked. Admin css is kept because the live contact page links it. |
| `apply-site-settings.js` | Site name, analytics/GTM ids, Search Console token, `settings.organization` (with `settings.organizationSources` saying where each fact came from). Disables the cloned Google tag scripts so tags are not emitted twice. |

Notes
- Pages, blocks and ThemeAssets carry the `siteId` of whichever clone run made them; only rows of the live Site are changed (stale pages of other site ids are reported, never edited). `repair-files.js` also covers those stale pages' files (default; `--site-only` to skip).
- Playwright's installed browser may be older than the package: `import-missing-pages.js` falls back to any installed headless shell.
- Tests: `npx vitest run tests/content-scripts.test.js`.
