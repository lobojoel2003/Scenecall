# syntax=docker/dockerfile:1.7
# Scenecall web app (AGPL-3.0): SvelteKit on Node with adapter-node.

# The bundle and its dependencies are plain JavaScript, so build once on the native platform.
FROM --platform=$BUILDPLATFORM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:22-alpine
ARG VERSION=dev
ARG BUILD_NUMBER=dev
ARG COMMIT=unknown
LABEL org.opencontainers.image.title="scenecall-web" \
      org.opencontainers.image.description="Scenecall: rehearsal schedule solver for community theater" \
      org.opencontainers.image.source="https://github.com/lobojoel2003/Scenecall" \
      org.opencontainers.image.licenses="AGPL-3.0-only" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.revision="${COMMIT}"
ENV NODE_ENV=production \
    PORT=3000 \
    MIGRATIONS_DIR=/app/migrations \
    SCENECALL_BUILD_NUMBER=${BUILD_NUMBER} \
    SCENECALL_COMMIT=${COMMIT}
WORKDIR /app
COPY --from=build --chown=node:node /app/build ./build
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/package.json ./package.json
COPY --chown=node:node migrations ./migrations
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=4s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" > /dev/null || exit 1
CMD ["node", "build"]
