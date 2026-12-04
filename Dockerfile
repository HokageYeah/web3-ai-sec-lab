# =============================================================================
# Stage 1: Build TypeScript artifacts
# =============================================================================
FROM node:20-slim AS builder

WORKDIR /app

# Build tools for native better-sqlite3 fallback if prebuild is unavailable
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json* ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src
COPY scanners ./scanners
COPY chains ./chains
COPY exchanges ./exchanges
COPY datasets ./datasets
COPY web ./web

RUN npm run build

# =============================================================================
# Stage 2: Production cloud runtime (minimal, non-root)
# =============================================================================
FROM node:20-slim AS runtime

WORKDIR /app

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3080
ENV DATA_DIR=/app/data

RUN useradd --create-home --shell /bin/bash appuser \
    && mkdir -p /app/data \
    && chown -R appuser:appuser /app

COPY --from=builder --chown=appuser:appuser /app/package.json /app/package-lock.json* ./
COPY --from=builder --chown=appuser:appuser /app/node_modules ./node_modules
COPY --from=builder --chown=appuser:appuser /app/dist ./dist
COPY --from=builder --chown=appuser:appuser /app/datasets ./datasets
COPY --from=builder --chown=appuser:appuser /app/web ./web

# Prune devDependencies for leaner production footprint
RUN npm prune --omit=dev

USER appuser

EXPOSE 3080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3080/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/src/server/index.js"]
