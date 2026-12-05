# Merchant console, verify page, shop and receipt page.
# NEXT_PUBLIC_* values are baked in at build time.

FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps ./apps
COPY packages ./packages
RUN pnpm install --frozen-lockfile
ARG NEXT_PUBLIC_TRUST_SERVICE_URL
ARG NEXT_PUBLIC_APP_URL
ARG NEXT_PUBLIC_DEMO_BADGE=JyP9YGLfHqYxwH3ktm562
ARG NEXT_PUBLIC_DEMO_STALL_NAME=Ada Stall
ARG NEXT_PUBLIC_PUBLIC_DEMO=0
ENV NEXT_PUBLIC_TRUST_SERVICE_URL=$NEXT_PUBLIC_TRUST_SERVICE_URL
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL
ENV NEXT_PUBLIC_DEMO_BADGE=$NEXT_PUBLIC_DEMO_BADGE
ENV NEXT_PUBLIC_DEMO_STALL_NAME=$NEXT_PUBLIC_DEMO_STALL_NAME
ENV NEXT_PUBLIC_PUBLIC_DEMO=$NEXT_PUBLIC_PUBLIC_DEMO
ENV NEXT_PUBLIC_ALLOW_DEMO_WALLET=0
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @countersign/web build

FROM node:22-bookworm-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /app/apps/web/public ./apps/web/public
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
