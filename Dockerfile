# syntax=docker/dockerfile:1
# The whole of MILA in one container, for trying it on a phone (docs/guides/try-on-iphone.md).
# Web app, API, workers, Postgres, Redis, LiveKit and a few fake people behind one web address.
# Staging only: it never holds real users. The Oracle server uses apps/api/Dockerfile and infra/beta instead.
FROM node:22-bookworm AS node
RUN npm install -g pnpm@10.28.0
WORKDIR /repo

FROM node AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc tsconfig.base.json ./
COPY packages/shared ./packages/shared
COPY apps/api/package.json ./apps/api/
COPY apps/api/prisma ./apps/api/prisma

FROM deps AS api
RUN pnpm install --frozen-lockfile --filter "@mila/api..."
COPY apps/api ./apps/api
WORKDIR /repo/apps/api
RUN pnpm exec prisma generate && pnpm exec swc src scripts prisma -d dist

FROM node AS web
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc tsconfig.base.json ./
COPY packages/shared ./packages/shared
COPY apps/mobile/package.json ./apps/mobile/
RUN pnpm install --frozen-lockfile --filter "@mila/mobile..."
COPY apps/mobile ./apps/mobile
# An empty address means "the server this page came from".
ENV EXPO_PUBLIC_MOCK=0 EXPO_PUBLIC_API_URL= EXPO_NO_TELEMETRY=1 EXPO_OFFLINE=1 CI=1
RUN cd apps/mobile && npx expo export --platform web --output-dir /web

# The admin website, served by the API at /admin/.
FROM node AS admin
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc tsconfig.base.json ./
COPY packages/shared ./packages/shared
COPY apps/admin ./apps/admin
RUN pnpm install --frozen-lockfile --filter "@mila/admin..." && pnpm --filter @mila/admin build

FROM postgres:16-bookworm
RUN useradd --system --no-create-home mila
COPY --from=redis:7-bookworm /usr/local/bin/redis-server /usr/local/bin/redis-server
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=livekit/livekit-server:v1.14.1 /livekit-server /usr/local/bin/livekit-server
COPY --from=caddy:2.11.9 /usr/bin/caddy /usr/local/bin/caddy
COPY --from=api /repo /app
COPY --from=web /web /srv/web
COPY --from=admin /repo/apps/admin/dist /srv/admin
COPY apps/mobile/assets/mock /srv/seed-photos
COPY infra/one /srv/one
RUN caddy validate --config /srv/one/Caddyfile --adapter caddyfile
WORKDIR /app/apps/api
EXPOSE 8080 7881
# The Postgres image declares its own data volume and entrypoint; this container keeps its data in /data.
ENTRYPOINT ["node", "/srv/one/start.mjs"]
CMD []
