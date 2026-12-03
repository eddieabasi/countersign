import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Config } from '../config.ts';
import { sha256Hex } from '../db/secrets.ts';
import type { OnboardingDeps } from '../onboarding/routes.ts';
import type { MockProtocolLevelLocks } from '../payments/mock-escrow.ts';
import type { ReceiptAnchorer } from '../receipts/anchorer.ts';
import { createReceipt, loadPublicReceipt } from '../receipts/service.ts';
import { cachedVerdict, type VerdictCache } from './verdict.ts';

const PROTOCOL = '2025-11-25';

type Rpc = {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: { name?: string; arguments?: Record<string, unknown> };
};

type McpDeps = OnboardingDeps & {
  cache: VerdictCache;
  anchorer: ReceiptAnchorer | null;
  escrow: MockProtocolLevelLocks;
};

const VERIFY_TOOL = {
  name: 'verify_agent',
  description:
    'Check whether a verified, accountable business stands behind a Concordium agent badge. ' +
    'Pass channel when you know where the badge is being presented (web, whatsapp, instagram, email, domain). ' +
    'Anything other than VERIFIED means do not pay and do not hand over data.',
  inputSchema: {
    type: 'object',
    properties: {
      badge: { type: 'string', description: 'Concordium badge, short form or CAIP-19.' },
      channel: {
        type: 'string',
        description: 'Channel the badge is being presented on.',
      },
    },
    required: ['badge'],
    additionalProperties: false,
  },
};

const CREATE_RECEIPT_TOOL = {
  name: 'create_receipt',
  description:
    'Anchor a Trust Receipt for an offer from the agent that owns the API key. ' +
    'The buyer reference is hashed and not stored. A pending anchor means the chain write did not complete.',
  inputSchema: {
    type: 'object',
    properties: {
      apiKey: { type: 'string' },
      buyerRef: { type: 'string' },
      offerTitle: { type: 'string' },
      offerSummary: { type: 'string' },
      price: { type: 'string' },
      currency: { type: 'string', enum: ['EURQ', 'CCD'] },
      terms: { type: 'string' },
    },
    required: ['apiKey', 'buyerRef', 'offerTitle', 'price', 'currency', 'terms'],
    additionalProperties: false,
  },
};

const GET_RECEIPT_TOOL = {
  name: 'get_receipt',
  description:
    'Fetch a Trust Receipt and its anchor for a dispute. Public. No buyer reference is returned.',
  inputSchema: {
    type: 'object',
    properties: { id: { type: 'string' } },
    required: ['id'],
    additionalProperties: false,
  },
};

const TOOLS = [VERIFY_TOOL, CREATE_RECEIPT_TOOL, GET_RECEIPT_TOOL];

function rpcError(id: Rpc['id'], code: number, message: string) {
  return { jsonrpc: '2.0' as const, id: id ?? null, error: { code, message } };
}

export function registerMcpRoutes(app: FastifyInstance, cfg: Config, deps: McpDeps): void {
  app.get('/mcp', async (_req, reply) => {
    return reply.code(405).header('allow', 'POST').send({ error: 'method_not_allowed' });
  });

  app.post('/mcp', async (req, reply) => {
    const body = req.body as Rpc | undefined;
    if (!body || body.jsonrpc !== '2.0' || typeof body.method !== 'string') {
      return reply.code(400).send(rpcError(null, -32600, 'Invalid Request'));
    }
    if (body.id === undefined) return reply.code(202).send();

    if (body.method === 'initialize') {
      return reply.send({
        jsonrpc: '2.0',
        id: body.id,
        result: {
          protocolVersion: PROTOCOL,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'countersign', version: '0.3.0' },
        },
      });
    }
    if (body.method === 'ping') {
      return reply.send({ jsonrpc: '2.0', id: body.id, result: {} });
    }
    if (body.method === 'tools/list') {
      return reply.send({ jsonrpc: '2.0', id: body.id, result: { tools: TOOLS } });
    }
    if (body.method === 'tools/call') {
      return callTool(cfg, deps, body, reply);
    }
    return reply.send(rpcError(body.id, -32601, `Method not found: ${body.method}`));
  });
}

function toolError(id: Rpc['id'], text: string) {
  return {
    jsonrpc: '2.0' as const,
    id,
    result: { content: [{ type: 'text' as const, text }], isError: true },
  };
}

function toolOk(id: Rpc['id'], value: unknown) {
  return {
    jsonrpc: '2.0' as const,
    id,
    result: {
      content: [{ type: 'text' as const, text: JSON.stringify(value) }],
      structuredContent: value,
      isError: false,
    },
  };
}

async function callTool(
  cfg: Config,
  deps: McpDeps,
  body: Rpc,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const name = body.params?.name;
  const args = body.params?.arguments ?? {};
  if (name === 'create_receipt') return createReceiptTool(cfg, deps, body, args, reply);
  if (name === 'get_receipt') return getReceiptTool(deps, body, args, reply);
  if (name !== 'verify_agent') {
    return reply.send({
      jsonrpc: '2.0',
      id: body.id,
      result: {
        content: [{ type: 'text', text: `Unknown tool: ${String(name)}` }],
        isError: true,
      },
    });
  }
  const badge = typeof args['badge'] === 'string' ? args['badge'] : '';
  const channel = typeof args['channel'] === 'string' ? args['channel'] : undefined;
  if (!badge.trim()) {
    return reply.send({
      jsonrpc: '2.0',
      id: body.id,
      result: {
        content: [{ type: 'text', text: 'badge is required' }],
        isError: true,
      },
    });
  }
  const verdict = await cachedVerdict({
    badgeInput: badge,
    ...(channel ? { channel } : {}),
    trusted: { index: cfg.CIS8004_CONTRACT_INDEX, subindex: cfg.CIS8004_CONTRACT_SUBINDEX },
    registry: deps.registry,
    store: deps.store,
    fetchCard: deps.fetchCard,
    cache: deps.cache,
    ttlSeconds: cfg.VERDICT_CACHE_TTL_SECONDS,
  });
  return reply.send(toolOk(body.id, verdict));
}

async function createReceiptTool(
  cfg: Config,
  deps: McpDeps,
  body: Rpc,
  args: Record<string, unknown>,
  reply: FastifyReply,
): Promise<FastifyReply> {
  if (!deps.store) return reply.send(toolError(body.id, 'store_unconfigured'));
  const apiKey = typeof args['apiKey'] === 'string' ? args['apiKey'] : '';
  const buyerRef = typeof args['buyerRef'] === 'string' ? args['buyerRef'] : '';
  const offerTitle = typeof args['offerTitle'] === 'string' ? args['offerTitle'] : '';
  const price = typeof args['price'] === 'string' ? args['price'] : '';
  const currency = args['currency'] === 'CCD' ? 'CCD' : args['currency'] === 'EURQ' ? 'EURQ' : '';
  const terms = typeof args['terms'] === 'string' ? args['terms'] : '';
  if (!apiKey || !buyerRef || !offerTitle || !price || !currency || !terms) {
    return reply.send(
      toolError(body.id, 'apiKey, buyerRef, offerTitle, price, currency and terms are required'),
    );
  }
  const key = await deps.store.getApiKeyByHash(sha256Hex(apiKey));
  if (!key) return reply.send(toolError(body.id, 'unauthorized'));
  const agent = await deps.store.getAgent(key.agentId);
  if (!agent) return reply.send(toolError(body.id, 'unauthorized'));
  try {
    const summary = typeof args['offerSummary'] === 'string' ? args['offerSummary'] : undefined;
    const receipt = await createReceipt({
      store: deps.store,
      cfg,
      anchorer: deps.anchorer,
      agent,
      input: {
        buyerRef,
        offer: summary ? { title: offerTitle, summary } : { title: offerTitle },
        price,
        currency,
        terms,
      },
    });
    return reply.send(toolOk(body.id, receipt));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'create_receipt failed';
    return reply.send(toolError(body.id, message));
  }
}

async function getReceiptTool(
  deps: McpDeps,
  body: Rpc,
  args: Record<string, unknown>,
  reply: FastifyReply,
): Promise<FastifyReply> {
  if (!deps.store) return reply.send(toolError(body.id, 'store_unconfigured'));
  const id = typeof args['id'] === 'string' ? args['id'] : '';
  if (!id) return reply.send(toolError(body.id, 'id is required'));
  const receipt = await loadPublicReceipt(deps.store, id);
  if (!receipt) return reply.send(toolError(body.id, 'not_found'));
  return reply.send(toolOk(body.id, receipt));
}
