import { describe, expect, it } from 'vitest';
import { parseBadge } from '../concordium/badge.ts';
import { RegistryReadError } from '../concordium/registry.ts';
import { agentFromCheckBadge } from './hosted-record.ts';

const BADGE = parseBadge('JyP9YGLfHqYxwH3ktm562');

const LIVE = {
  token_id: 1000,
  token_address: 'JyP9YGLfHqYxwH3ktm562',
  on_chain: {
    owner_account: '3TX4WjjGZmeKHTZwsp8J9ZLXRBRC3HCTMcHCwND73ctwRscJoU',
    status: 'Active',
    agent_uri: 'https://agentcards.site/card.json',
    metadata_hash_hex: 'ab'.repeat(32),
  },
  checks: { on_chain_agent_found: true },
};

describe('agentFromCheckBadge', () => {
  it('maps a hosted active agent onto the chain record shape', () => {
    const record = agentFromCheckBadge(LIVE, BADGE);
    expect(record).toMatchObject({
      tokenId: 1000n,
      owner: LIVE.on_chain.owner_account,
      status: 'Active',
      agentUri: LIVE.on_chain.agent_uri,
      metadataHashHex: LIVE.on_chain.metadata_hash_hex,
    });
  });

  it('returns null when the hosted service reports no on-chain agent', () => {
    expect(
      agentFromCheckBadge(
        { token_address: BADGE.short, on_chain: null, checks: { on_chain_agent_found: false } },
        BADGE,
      ),
    ).toBeNull();
  });

  it('throws on a shape or badge it does not recognise', () => {
    expect(() => agentFromCheckBadge({ surprise: true }, BADGE)).toThrow(RegistryReadError);
    expect(() =>
      agentFromCheckBadge({ ...LIVE, token_address: 'JyP9TtQC3HCNrTYR3sc2T' }, BADGE),
    ).toThrow(RegistryReadError);
  });
});
