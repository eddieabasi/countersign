import cors from '@fastify/cors';
import Fastify, { type FastifyInstance } from 'fastify';
import { VERDICT_SCOPE } from '@countersign/shared';
import type { Config } from './config.ts';
import { registerOnboardingRoutes, type OnboardingDeps } from './onboarding/routes.ts';
import type { HealthState } from './runtime.ts';

export type ServerDeps = OnboardingDeps & {
  postgres: () => Promise<HealthState>;
  redis: () => Promise<HealthState>;
};

function unconfigured(): Promise<HealthState> {
  return Promise.resolve('unconfigured');
}

const emptyDeps = (): ServerDeps => ({
  store: null,
  crypto: null,
  registry: null,
  fetchCard: () => Promise.resolve({ ok: false, error: 'no card fetcher' }),
  postgres: unconfigured,
  redis: unconfigured,
});

export async function buildServer(
  cfg: Config,
  deps: Partial<ServerDeps> = {},
): Promise<FastifyInstance> {
  const resolved: ServerDeps = { ...emptyDeps(), ...deps };
  const app = Fastify({
    logger: process.env.VITEST ? false : { level: process.env.LOG_LEVEL ?? 'info' },
    bodyLimit: 256 * 1024,
  });

  const origins = Array.from(
    new Set([cfg.PUBLIC_APP_URL, 'http://localhost:3000', 'http://127.0.0.1:3000']),
  );
  await app.register(cors, {
    origin: origins,
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['content-type', 'authorization', 'accept'],
  });

  app.get('/healthz', async (_req, reply) => {
    const [postgres, redis] = await Promise.all([resolved.postgres(), resolved.redis()]);
    const ok = postgres === 'up' && redis === 'up';
    return reply.code(ok ? 200 : 503).send({
      ok,
      network: cfg.CONCORDIUM_NETWORK,
      registry: {
        cis8004: `${cfg.CIS8004_CONTRACT_INDEX},${cfg.CIS8004_CONTRACT_SUBINDEX}`,
        cis8: `${cfg.CIS8_CONTRACT_INDEX},${cfg.CIS8_CONTRACT_SUBINDEX}`,
        source: cfg.REGISTRY_SOURCE,
      },
      postgres,
      redis,
      scope: VERDICT_SCOPE,
    });
  });

  registerOnboardingRoutes(app, cfg, resolved);
  return app;
}
