import { drizzle } from 'drizzle-orm/postgres-js';
import { Redis } from 'ioredis';
import postgres from 'postgres';
import { fetchCardSha256 } from './concordium/card.ts';
import type { Config } from './config.ts';
import { DrizzleStore } from './db/drizzle-store.ts';
import type { Store } from './db/types.ts';
import { createOnboardingCrypto } from './onboarding/crypto.ts';
import type { OnboardingDeps } from './onboarding/routes.ts';
import { MockProtocolLevelLocks } from './payments/mock-escrow.ts';
import { createReceiptAnchorer } from './receipts/anchorer.ts';
import { createRegistrySource } from './registry/source.ts';
import { noopCache, type VerdictCache } from './verify/verdict.ts';

export type HealthState = 'up' | 'down' | 'unconfigured';

export type Runtime = OnboardingDeps & {
  postgres: () => Promise<HealthState>;
  redis: () => Promise<HealthState>;
  cache: VerdictCache;
  anchorer: ReturnType<typeof createReceiptAnchorer>;
  escrow: MockProtocolLevelLocks;
};

export function createRuntime(cfg: Config): Runtime {
  const store = cfg.DATABASE_URL ? connectStore(cfg.DATABASE_URL) : null;
  const redis = cfg.REDIS_URL ? connectRedis(cfg.REDIS_URL) : null;
  return {
    store: store?.store ?? null,
    crypto: createOnboardingCrypto(cfg),
    registry: createRegistrySource(cfg),
    fetchCard: fetchCardSha256,
    postgres: async () => {
      if (!store) return 'unconfigured';
      try {
        await store.ping();
        return 'up';
      } catch {
        return 'down';
      }
    },
    redis: async () => {
      if (!redis) return 'unconfigured';
      try {
        const pong = await redis.ping();
        return pong === 'PONG' ? 'up' : 'down';
      } catch {
        return 'down';
      }
    },
    cache: redis ? redisVerdictCache(redis) : noopCache,
    anchorer: createReceiptAnchorer(cfg),
    escrow: new MockProtocolLevelLocks(),
  };
}

function connectStore(url: string): { store: Store; ping: () => Promise<void> } {
  const sql = postgres(url, { max: 5, connect_timeout: 5 });
  const db = drizzle(sql);
  return {
    store: new DrizzleStore(db),
    ping: async () => {
      await sql`select 1`;
    },
  };
}

function redisVerdictCache(redis: Redis): VerdictCache {
  return {
    get: (key) => redis.get(key),
    set: async (key, value, ttlSeconds) => {
      await redis.set(key, value, 'EX', ttlSeconds);
    },
  };
}

function connectRedis(url: string): Redis {
  const redis = new Redis(url, {
    lazyConnect: true,
    maxRetriesPerRequest: 1,
    connectTimeout: 2_000,
    enableOfflineQueue: false,
  });
  redis.on('error', () => {
    // Health reports `down`. An unhandled error event would crash the process.
  });
  return redis;
}
