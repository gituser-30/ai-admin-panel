FROM node:22-bookworm-slim AS deps

WORKDIR /app

COPY package.json package-lock.json ./

ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
RUN npm ci --omit=dev \
  && rm -rf \
    node_modules/playwright \
    node_modules/playwright-core \
    node_modules/pixelmatch \
    node_modules/pngjs \
    node_modules/.bin/playwright* \
  && npm cache clean --force

FROM node:22-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends tini ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

ENV NODE_ENV=production \
  NODE_OPTIONS="--max-old-space-size=512" \
  CLONE_ENABLED=false \
  PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1

COPY --from=deps /app/node_modules ./node_modules
COPY package.json package-lock.json ./
COPY src ./src
COPY scripts ./scripts

RUN mkdir -p /app/storage && chown -R node:node /app/storage

USER node

# Verify sharp and native libvips load cleanly in the final runtime stage
RUN node -e "import('sharp').then(s => s.default({ create: { width: 1, height: 1, channels: 3, background: { r: 0, g: 0, b: 0 } } }).png().toBuffer()).then(() => console.log('sharp ok'))"

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:5000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "src/server.js"]
