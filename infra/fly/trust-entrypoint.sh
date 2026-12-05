#!/bin/sh
# Redis is the verdict cache only. Postgres is Fly Managed Postgres (DATABASE_URL).
set -eu

redis-server \
  --bind 127.0.0.1 \
  --port 6379 \
  --protected-mode yes \
  --save "" \
  --appendonly no \
  --dir /tmp \
  --daemonize yes \
  --logfile ""

i=0
until redis-cli ping 2>/dev/null | grep -q PONG; do
  i=$((i + 1))
  if [ "$i" -gt 50 ]; then
    echo "redis did not start" >&2
    exit 1
  fi
  sleep 0.2
done

cd /app
attempt=0
until ./node_modules/.bin/tsx apps/trust-service/src/db/migrate.ts; do
  attempt=$((attempt + 1))
  if [ "$attempt" -gt 15 ]; then
    echo "database migration failed" >&2
    exit 1
  fi
  echo "waiting for postgres"
  sleep 2
done

if [ "${DEMO_SEED:-}" = "1" ]; then
  ./node_modules/.bin/tsx apps/trust-service/src/db/seed-demo.ts
fi

exec ./node_modules/.bin/tsx apps/trust-service/src/index.ts
