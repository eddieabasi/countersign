import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { LinkAgentSchema, ProofRequestSchema, ProofVerifySchema } from '@countersign/shared';
import type { Config } from '../config.ts';
import { canonicalAccount } from '../concordium/accounts.ts';
import type { CardFetchResult } from '../concordium/card.ts';
import { newId, mintSecret, sha256Hex } from '../db/secrets.ts';
import type { Store } from '../db/types.ts';
import type { RegistrySource } from '../registry/source.ts';
import { AnchorUnavailableError, type OnboardingCrypto } from './crypto.ts';
import { inspectAgent, issueArtifacts } from './inspect.ts';

export type OnboardingDeps = {
  store: Store | null;
  crypto: OnboardingCrypto | null;
  registry: RegistrySource | null;
  fetchCard: (uri: string) => Promise<CardFetchResult>;
};

function trusted(cfg: Config) {
  return { index: cfg.CIS8004_CONTRACT_INDEX, subindex: cfg.CIS8004_CONTRACT_SUBINDEX };
}

function bearer(header: string | undefined): string | null {
  if (!header) return null;
  const match = /^Bearer (.+)$/.exec(header.trim());
  return match?.[1]?.trim() || null;
}

function isUnique(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code: unknown }).code === '23505'
  );
}

export function registerOnboardingRoutes(
  app: FastifyInstance,
  cfg: Config,
  deps: OnboardingDeps,
): void {
  app.post('/merchants/proof-request', async (req, reply) => {
    if (!deps.store || !deps.crypto) {
      return reply.code(503).send({ error: 'store_unconfigured' });
    }
    const body = ProofRequestSchema.safeParse(req.body);
    if (!body.success) {
      return reply.code(400).send({ error: 'invalid_body', detail: z.prettifyError(body.error) });
    }
    let wallet: string;
    try {
      wallet = canonicalAccount(body.data.walletAccount);
    } catch {
      return reply.code(400).send({ error: 'invalid_account' });
    }
    let anchored;
    try {
      anchored = await deps.crypto.anchorProofRequest({ connectionId: body.data.connectionId });
    } catch (e) {
      if (e instanceof AnchorUnavailableError) {
        return reply.code(503).send({ error: e.code, detail: e.message });
      }
      throw e;
    }
    const sessionId = newId();
    const expiresAt = new Date(Date.now() + cfg.PROOF_SESSION_TTL_SECONDS * 1000);
    await deps.store.insertSession({
      id: sessionId,
      walletAccount: wallet,
      connectionId: body.data.connectionId,
      nonceHex: anchored.nonceHex,
      requestJson: anchored.requestJson,
      anchorTxHash: anchored.anchorTxHash,
      status: 'pending',
      expiresAt,
      consoleTokenHash: null,
      consoleTokenExpiresAt: null,
      merchantId: null,
      createdAt: new Date(),
    });
    return reply.code(201).send({
      sessionId,
      expiresAt: expiresAt.toISOString(),
      request: anchored.requestJson,
    });
  });

  app.post('/merchants/proof-verify', async (req, reply) => {
    if (!deps.store || !deps.crypto) {
      return reply.code(503).send({ error: 'store_unconfigured' });
    }
    const body = ProofVerifySchema.safeParse(req.body);
    if (!body.success) {
      return reply.code(400).send({ error: 'invalid_body', detail: z.prettifyError(body.error) });
    }
    const session = await deps.store.getSession(body.data.sessionId);
    if (!session) return reply.code(404).send({ error: 'session_not_found' });
    if (session.status === 'verified')
      return reply.code(409).send({ error: 'session_not_pending' });
    if (session.expiresAt.getTime() <= Date.now()) {
      return reply.code(410).send({ error: 'session_expired' });
    }
    if (!(await deps.store.claimSession(session.id))) {
      return reply.code(409).send({ error: 'session_not_pending' });
    }

    const result = await deps.crypto.verifyAndAudit({
      requestJson: session.requestJson,
      presentation: body.data.presentation,
      nonceHex: session.nonceHex,
    });
    if (!result.ok) {
      await deps.store.releaseSession(session.id);
      const status =
        result.reason === 'node_unavailable' || result.reason === 'audit_anchor_failed' ? 503 : 422;
      return reply.code(status).send({ error: result.reason });
    }

    const now = new Date();
    let merchant;
    try {
      merchant = await deps.store.upsertMerchant({
        id: newId(),
        displayName: body.data.displayName,
        walletAccount: session.walletAccount,
        verificationMethod: 'individual',
        disclosedAttributes: result.disclosed,
        verifiedAt: now,
        auditRecordRef: result.auditTxHash,
      });
    } catch (error) {
      await deps.store.releaseSession(session.id);
      throw error;
    }
    const secret = mintSecret('cs_sess');
    const tokenExpires = new Date(Date.now() + cfg.CONSOLE_TOKEN_TTL_SECONDS * 1000);
    const finished = await deps.store.finishSession(session.id, {
      consoleTokenHash: secret.hash,
      consoleTokenExpiresAt: tokenExpires,
      merchantId: merchant.id,
    });
    if (!finished) {
      await deps.store.releaseSession(session.id);
      return reply.code(409).send({ error: 'session_not_pending' });
    }
    const country = result.disclosed['countryOfResidence'];
    return reply.send({
      merchant: {
        id: merchant.id,
        displayName: merchant.displayName,
        walletAccount: merchant.walletAccount,
        ...(country ? { country } : {}),
        verifiedAt: merchant.verifiedAt.toISOString(),
        verificationMethod: 'individual' as const,
      },
      sessionToken: secret.token,
    });
  });

  app.get('/registry/agents', async (req, reply) => {
    const query = z
      .object({
        badge: z.string().trim().min(1),
        wallet: z.string().trim().min(1).optional(),
      })
      .safeParse(req.query);
    if (!query.success) {
      return reply.code(400).send({ error: 'invalid_query', detail: z.prettifyError(query.error) });
    }
    if (!deps.registry) {
      return reply.send({
        readyToLink: false,
        reasons: ['registry_unavailable'],
        checks: [{ id: 'found', ok: false, detail: 'registry is not configured' }],
      });
    }
    const inspection = await inspectAgent({
      badgeInput: query.data.badge,
      trusted: trusted(cfg),
      ...(query.data.wallet ? { merchantWallet: query.data.wallet } : {}),
      registry: deps.registry,
      fetchCard: deps.fetchCard,
    });
    const { httpStatus: _status, ...body } = inspection;
    return reply.send(body);
  });

  app.post('/agents', async (req, reply) => {
    if (!deps.store || !deps.registry) {
      return reply.code(503).send({ error: 'store_unconfigured' });
    }
    const token = bearer(req.headers.authorization);
    if (!token) return reply.code(401).send({ error: 'missing_token' });
    const session = await deps.store.getSessionByTokenHash(sha256Hex(token));
    if (!session || session.status !== 'verified' || !session.merchantId) {
      return reply.code(401).send({ error: 'invalid_token' });
    }
    if (!session.consoleTokenExpiresAt || session.consoleTokenExpiresAt.getTime() <= Date.now()) {
      return reply.code(401).send({ error: 'token_expired' });
    }
    const merchant = await deps.store.getMerchant(session.merchantId);
    if (!merchant) return reply.code(401).send({ error: 'invalid_token' });

    const body = LinkAgentSchema.safeParse(req.body);
    if (!body.success) {
      return reply.code(400).send({ error: 'invalid_body', detail: z.prettifyError(body.error) });
    }
    if (new Set(body.data.channels).size !== body.data.channels.length) {
      return reply.code(400).send({ error: 'duplicate_channels' });
    }

    const inspection = await inspectAgent({
      badgeInput: body.data.badge,
      trusted: trusted(cfg),
      merchantWallet: merchant.walletAccount,
      registry: deps.registry,
      fetchCard: deps.fetchCard,
    });
    if (!inspection.readyToLink || !inspection.badge || !inspection.agent?.cardUri) {
      return reply.code(inspection.httpStatus).send({
        error: inspection.reasons[0] ?? 'not_linked',
        reasons: inspection.reasons,
        checks: inspection.checks,
      });
    }

    const existing = await deps.store.getAgentByBadge(inspection.badge);
    if (existing) {
      const artifacts = issueArtifacts(
        cfg.PUBLIC_APP_URL,
        inspection.badge,
        existing.channels,
        cfg.TRUST_SERVICE_PUBLIC_URL,
      );
      return reply.code(409).send({
        error: 'already_linked',
        verifyUrl: artifacts.verifyUrl,
        sameMerchant: existing.merchantId === merchant.id,
      });
    }

    const createdAt = new Date();
    const agentId = newId();
    try {
      await deps.store.insertAgent({
        id: agentId,
        merchantId: merchant.id,
        badgeId: inspection.badge,
        agentCardUri: inspection.agent.cardUri,
        channels: body.data.channels,
        status: 'active',
        createdAt,
      });
    } catch (e) {
      if (isUnique(e)) return reply.code(409).send({ error: 'already_linked' });
      throw e;
    }
    const apiKey = mintSecret('cs_test');
    await deps.store.insertApiKey({
      id: newId(),
      agentId,
      merchantId: merchant.id,
      keyHash: apiKey.hash,
      prefix: apiKey.prefix,
      createdAt,
    });
    const artifacts = issueArtifacts(
      cfg.PUBLIC_APP_URL,
      inspection.badge,
      body.data.channels,
      cfg.TRUST_SERVICE_PUBLIC_URL,
    );
    return reply.code(201).send({
      agent: {
        id: agentId,
        badgeId: inspection.badge,
        channels: body.data.channels,
        status: 'active' as const,
        agentCardUri: inspection.agent.cardUri,
        createdAt: createdAt.toISOString(),
      },
      verifyUrl: artifacts.verifyUrl,
      widgetSnippet: artifacts.widgetSnippet,
      apiKey: apiKey.token,
    });
  });
}
