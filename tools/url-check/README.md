URL Coverage and SEO Checker for NKTT Migration
Usage: node tools/url-check/check-urls.mjs --base http://localhost:5000 [options]
Options:
  --base <url>        Target server origin to test (required)
  --urls <file>       Path list file (default: tools/url-check/old-urls.txt)
  --concurrency <n>   Concurrent requests (default: 4)
  --json <out.json>   Write full JSON report to file
  --strict            Exit 1 on SEO, link, robots.txt, or sitemap.xml warnings
  --allow-live        Allow running against hosts ending in nktt.edu.in
Exit code is 1 if any old URL fails (or on any warning with --strict).
