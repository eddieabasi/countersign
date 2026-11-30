import cors from '@fastify/cors';
import Fastify, { type FastifyInstance } from 'fastify';
import { VERDICT_SCOPE } from '@countersign/shared';
import type { Config } from './config.ts';
import { registerOnboardingRoutes, type OnboardingDeps } from './onboarding/routes.ts';
import { MockProtocolLevelLocks } from './payments/mock-escrow.ts';
import type { ReceiptAnchorer } from './receipts/anchorer.ts';
import { registerReceiptRoutes } from './receipts/routes.ts';
import { registerMcpRoutes } from './verify/mcp.ts';
import { registerVerifyRoutes } from './verify/routes.ts';
import { noopCache, type VerdictCache } from './verify/verdict.ts';
import type { HealthState } from './runtime.ts';

export type ServerDeps = OnboardingDeps & {
  postgres: () => Promise<HealthState>;
  redis: () => Promise<HealthState>;
  cache: VerdictCache;
  anchorer: ReceiptAnchorer | null;
  escrow: MockProtocolLevelLocks;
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
  cache: noopCache,
  anchorer: null,
  escrow: new MockProtocolLevelLocks(),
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

  // Reflect the caller's origin. The widget runs on merchant sites, which are not known ahead.
  // Writes still require the console bearer token.
  await app.register(cors, {
    origin: true,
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
  registerVerifyRoutes(app, cfg, resolved);
  registerReceiptRoutes(app, cfg, resolved);
  registerMcpRoutes(app, cfg, resolved);
  return app;
}
