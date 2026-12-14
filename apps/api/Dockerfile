# syntax=docker/dockerfile:1.7
# Build context: repo root (workspaces). One image, two roles: api (default) and worker.
FROM node:24-slim AS build
WORKDIR /repo
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY packages/contracts/package.json packages/contracts/
COPY apps/api/package.json apps/api/
RUN npm ci --workspace @receipts/api --include-workspace-root --no-audit --no-fund
COPY packages packages
COPY apps/api apps/api
RUN npm run build --workspace @receipts/api \
 && npm prune --omit=dev --workspace @receipts/api --include-workspace-root

FROM node:24-slim AS runtime
ENV NODE_ENV=production
RUN apt-get update && apt-get upgrade -y && rm -rf /var/lib/apt/lists/* \
 && npm uninstall -g npm corepack || true
WORKDIR /app
COPY --from=build --chown=node:node /repo/node_modules ./node_modules
COPY --from=build --chown=node:node /repo/apps/api/dist ./dist
COPY --from=build --chown=node:node /repo/apps/api/drizzle ./drizzle
COPY --from=build --chown=node:node /repo/apps/api/package.json ./package.json
# Named volumes copy this directory's owner, so the non-root user can write photos (local blob driver).
RUN mkdir -p /data/receipts && chown node:node /data/receipts
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s CMD node -e "fetch('http://127.0.0.1:3000/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--enable-source-maps", "dist/main.js"]
