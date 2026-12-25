# syntax=docker/dockerfile:1
# Build from the repo root: docker build -f apps/api/Dockerfile --target runtime -t mila-api .
# Works on ARM64 (Oracle Ampere) and x86.
FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
RUN npm install -g pnpm@10.28.0
# Owned by the app user before the shared volume is first mounted.
RUN mkdir -p /data/storage && chown -R node:node /data
WORKDIR /repo

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc tsconfig.base.json ./
COPY packages/shared ./packages/shared
COPY apps/api/package.json ./apps/api/
COPY apps/api/prisma ./apps/api/prisma

# Everything, including the Prisma CLI, seed and bots. Used for migrations and staging tools.
FROM deps AS tooling
RUN pnpm install --frozen-lockfile --filter "@mila/api..."
COPY apps/api ./apps/api
WORKDIR /repo/apps/api
RUN pnpm exec prisma generate && pnpm build
USER node

# The moderators' website, served by the API at /admin.
FROM deps AS admin
COPY apps/admin ./apps/admin
RUN pnpm install --frozen-lockfile --filter "@mila/admin..." && pnpm --filter @mila/admin build

FROM deps AS prod-deps
RUN pnpm install --frozen-lockfile --filter "@mila/api..." && pnpm --filter @mila/api exec prisma generate \
  && cp -r node_modules/.prisma /tmp/prisma-client \
  && rm -rf node_modules apps/api/node_modules packages/shared/node_modules \
  && pnpm install --frozen-lockfile --prod --ignore-scripts --filter "@mila/api..." \
  && rm -rf node_modules/.prisma && cp -r /tmp/prisma-client node_modules/.prisma

FROM base AS runtime
ENV NODE_ENV=production ADMIN_DIR=/repo/apps/admin/dist
COPY --from=prod-deps /repo/node_modules ./node_modules
COPY --from=prod-deps /repo/packages/shared ./packages/shared
COPY --from=prod-deps /repo/apps/api ./apps/api
COPY --from=tooling /repo/apps/api/dist ./apps/api/dist
COPY --from=admin /repo/apps/admin/dist ./apps/admin/dist
WORKDIR /repo/apps/api
USER node
EXPOSE 3000
CMD ["node", "dist/src/main.js"]
