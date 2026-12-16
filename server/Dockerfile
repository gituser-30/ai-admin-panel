# Dependencies are fetched on the build machine for the target processor, so an arm64
# image can be built on an x86 laptop without emulation (and natively on the Oracle server).
FROM --platform=$BUILDPLATFORM node:22-bookworm-slim AS deps
ARG TARGETARCH

WORKDIR /app

COPY package.json package-lock.json ./

ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
RUN npm ci --omit=dev --os=linux --libc=glibc --cpu="$([ "$TARGETARCH" = amd64 ] && echo x64 || echo "$TARGETARCH")" \
  && rm -rf \
    node_modules/playwright \
    node_modules/playwright-core \
    node_modules/pixelmatch \
    node_modules/pngjs \
    node_modules/.bin/playwright* \
  && npm cache clean --force \
  && mkdir -p /empty-storage

FROM node:22-bookworm-slim

WORKDIR /app

ENV NODE_ENV=production \
  NODE_OPTIONS="--max-old-space-size=512" \
  CLONE_ENABLED=false \
  PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1

COPY --from=deps /app/node_modules ./node_modules
COPY package.json package-lock.json ./
COPY src ./src
COPY scripts ./scripts

COPY --from=deps --chown=node:node /empty-storage ./storage

USER node

EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:5000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]

# compose sets "init: true" to pass signals on and reap processes
CMD ["node", "src/server.js"]
