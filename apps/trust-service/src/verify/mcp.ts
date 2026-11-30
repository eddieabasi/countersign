import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Config } from '../config.ts';
import type { OnboardingDeps } from '../onboarding/routes.ts';
import { cachedVerdict, type VerdictCache } from './verdict.ts';

const PROTOCOL = '2025-11-25';

type Rpc = {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: { name?: string; arguments?: Record<string, unknown> };
};

const TOOL = {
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

function rpcError(id: Rpc['id'], code: number, message: string) {
  return { jsonrpc: '2.0' as const, id: id ?? null, error: { code, message } };
}

export function registerMcpRoutes(
  app: FastifyInstance,
  cfg: Config,
  deps: OnboardingDeps & { cache: VerdictCache },
): void {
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
          serverInfo: { name: 'countersign', version: '0.2.0' },
        },
      });
    }
    if (body.method === 'ping') {
      return reply.send({ jsonrpc: '2.0', id: body.id, result: {} });
    }
    if (body.method === 'tools/list') {
      return reply.send({ jsonrpc: '2.0', id: body.id, result: { tools: [TOOL] } });
    }
    if (body.method === 'tools/call') {
      return callTool(cfg, deps, body, reply);
    }
    return reply.send(rpcError(body.id, -32601, `Method not found: ${body.method}`));
  });
}

async function callTool(
  cfg: Config,
  deps: OnboardingDeps & { cache: VerdictCache },
  body: Rpc,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const name = body.params?.name;
  const args = body.params?.arguments ?? {};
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
  return reply.send({
    jsonrpc: '2.0',
    id: body.id,
    result: {
      content: [{ type: 'text', text: JSON.stringify(verdict) }],
      structuredContent: verdict,
      isError: false,
    },
  });
}
