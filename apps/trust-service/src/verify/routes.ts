import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Config } from '../config.ts';
import { newId } from '../db/secrets.ts';
import type { OnboardingDeps } from '../onboarding/routes.ts';
import { cachedVerdict, type VerdictCache } from './verdict.ts';

const ReportBody = z.object({
  badge: z.string().trim().min(1).max(160),
  reason: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .refine((value) => {
      for (let i = 0; i < value.length; i += 1) {
        if (value.charCodeAt(i) < 32) return false;
      }
      return true;
    }, 'reason has control characters'),
});

export function registerVerifyRoutes(
  app: FastifyInstance,
  cfg: Config,
  deps: OnboardingDeps & { cache: VerdictCache },
): void {
  const trusted = { index: cfg.CIS8004_CONTRACT_INDEX, subindex: cfg.CIS8004_CONTRACT_SUBINDEX };

  app.get('/verify/:badge', async (req, reply) => {
    const params = z.object({ badge: z.string().min(1) }).safeParse(req.params);
    const query = z.object({ channel: z.string().optional() }).safeParse(req.query);
    if (!params.success) {
      return reply.code(400).send({ error: 'invalid_badge' });
    }
    const channel = query.success ? query.data.channel : undefined;
    const verdict = await cachedVerdict({
      badgeInput: params.data.badge,
      ...(channel ? { channel } : {}),
      trusted,
      registry: deps.registry,
      store: deps.store,
      fetchCard: deps.fetchCard,
      cache: deps.cache,
      ttlSeconds: cfg.VERDICT_CACHE_TTL_SECONDS,
    });
    return reply
      .header('cache-control', `public, max-age=${cfg.VERDICT_CACHE_TTL_SECONDS}`)
      .send(verdict);
  });

  app.post('/reports', async (req, reply) => {
    if (!deps.store) return reply.code(503).send({ error: 'store_unconfigured' });
    const body = ReportBody.safeParse(req.body);
    if (!body.success) {
      return reply.code(400).send({ error: 'invalid_body', detail: z.prettifyError(body.error) });
    }
    const agent = await deps.store.getAgentByBadge(body.data.badge.trim());
    if (!agent) return reply.code(404).send({ error: 'not_found' });
    const id = newId();
    await deps.store.insertReport({
      id,
      agentId: agent.id,
      reason: body.data.reason,
      status: 'open',
      createdAt: new Date(),
    });
    return reply.code(201).send({ id, status: 'open' as const });
  });
}
