import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Config } from '../config.ts';
import { sha256Hex } from '../db/secrets.ts';
import type { OnboardingDeps } from '../onboarding/routes.ts';
import type { MockProtocolLevelLocks } from '../payments/mock-escrow.ts';
import type { ReceiptAnchorer } from './anchorer.ts';
import { checkoutReceipt, createReceipt, loadPublicReceipt } from './service.ts';

const Offer = z.object({
  title: z.string().trim().min(1).max(160),
  summary: z.string().trim().max(500).optional(),
});

const CreateBody = z.object({
  buyerRef: z.string().trim().min(1).max(200),
  offer: Offer,
  price: z.string().regex(/^\d+(\.\d{1,6})?$/),
  currency: z.enum(['EURQ', 'CCD']),
  terms: z.string().trim().min(1).max(2000),
});

function bearer(header: string | undefined): string | null {
  if (!header) return null;
  const match = /^Bearer (.+)$/.exec(header.trim());
  return match?.[1]?.trim() || null;
}

function statusOf(error: unknown): { statusCode: number; error: string } | null {
  if (error instanceof Error && 'statusCode' in error) {
    const statusCode = (error as { statusCode: unknown }).statusCode;
    if (typeof statusCode === 'number') return { statusCode, error: error.message };
  }
  return null;
}

export function registerReceiptRoutes(
  app: FastifyInstance,
  cfg: Config,
  deps: OnboardingDeps & { anchorer: ReceiptAnchorer | null; escrow: MockProtocolLevelLocks },
): void {
  app.post('/receipts', async (req, reply) => {
    if (!deps.store) return reply.code(503).send({ error: 'store_unconfigured' });
    const token = bearer(req.headers.authorization);
    if (!token) return reply.code(401).send({ error: 'unauthorized' });
    const body = CreateBody.safeParse(req.body);
    if (!body.success) {
      return reply.code(400).send({ error: 'invalid_body', detail: z.prettifyError(body.error) });
    }
    if (body.data.price === '0' || /^0(\.0+)?$/.test(body.data.price)) {
      return reply.code(400).send({ error: 'invalid_body', detail: 'price must be positive' });
    }
    const key = await deps.store.getApiKeyByHash(sha256Hex(token));
    if (!key) return reply.code(401).send({ error: 'unauthorized' });
    const agent = await deps.store.getAgent(key.agentId);
    if (!agent) return reply.code(401).send({ error: 'unauthorized' });
    try {
      const receipt = await createReceipt({
        store: deps.store,
        cfg,
        anchorer: deps.anchorer,
        agent,
        input: body.data,
      });
      return reply.code(201).send({
        ...receipt,
        receiptUrl: `${cfg.PUBLIC_APP_URL.replace(/\/$/, '')}/receipts/${receipt.id}`,
      });
    } catch (error) {
      const mapped = statusOf(error);
      if (mapped) return reply.code(mapped.statusCode).send({ error: mapped.error });
      throw error;
    }
  });

  app.get('/receipts/:id', async (req, reply) => {
    if (!deps.store) return reply.code(503).send({ error: 'store_unconfigured' });
    const params = z.object({ id: z.string().min(1) }).safeParse(req.params);
    if (!params.success) return reply.code(400).send({ error: 'invalid_id' });
    const receipt = await loadPublicReceipt(deps.store, params.data.id);
    if (!receipt) return reply.code(404).send({ error: 'not_found' });
    return reply.send(receipt);
  });

  app.post('/receipts/:id/checkout', async (req, reply) => {
    if (!deps.store) return reply.code(503).send({ error: 'store_unconfigured' });
    const token = bearer(req.headers.authorization);
    if (!token) return reply.code(401).send({ error: 'unauthorized' });
    const params = z.object({ id: z.string().min(1) }).safeParse(req.params);
    if (!params.success) return reply.code(400).send({ error: 'invalid_id' });
    const key = await deps.store.getApiKeyByHash(sha256Hex(token));
    if (!key) return reply.code(401).send({ error: 'unauthorized' });
    const agent = await deps.store.getAgent(key.agentId);
    if (!agent) return reply.code(401).send({ error: 'unauthorized' });
    try {
      const result = await checkoutReceipt({
        store: deps.store,
        escrow: deps.escrow,
        receiptId: params.data.id,
        agent,
      });
      return reply.send({
        ...result.receipt,
        escrow: {
          adapter: 'mock-protocol-level-locks' as const,
          escrowId: result.escrowId,
          status: 'held' as const,
        },
        x402: result.x402,
      });
    } catch (error) {
      const mapped = statusOf(error);
      if (mapped) return reply.code(mapped.statusCode).send({ error: mapped.error });
      throw error;
    }
  });
}
