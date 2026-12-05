# Trust service for the public testnet demo. Redis stays on this machine.
# Postgres is injected as DATABASE_URL (Fly Managed Postgres).

FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps ./apps
COPY packages ./packages
RUN pnpm install --frozen-lockfile

FROM node:22-bookworm-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates redis-server redis-tools tini \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app /app
COPY infra/fly/trust-entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh
ENV NODE_ENV=production
ENV NODE_OPTIONS=--dns-result-order=ipv4first
ENV REDIS_URL=redis://127.0.0.1:6379
EXPOSE 4000
ENTRYPOINT ["/usr/bin/tini", "--", "/entrypoint.sh"]
