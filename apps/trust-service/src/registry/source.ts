import { ContractAddress } from '@concordium/web-sdk';
import type { ParsedBadge } from '../concordium/badge.ts';
import { HostedRegistryClient } from '../concordium/hosted-registry.ts';
import { RegistryReadError, readAgentOnChain, type AgentRecord } from '../concordium/registry.ts';
import { createGrpcClient } from '../concordium/grpc.ts';
import type { Config } from '../config.ts';
import { agentFromCheckBadge } from './hosted-record.ts';

export interface RegistrySource {
  readAgent(badge: ParsedBadge): Promise<AgentRecord | null>;
}

export function createRegistrySource(cfg: Config): RegistrySource {
  if (cfg.REGISTRY_SOURCE === 'hosted') {
    const client = new HostedRegistryClient(cfg.AGENT_REGISTRY_API_URL);
    return {
      async readAgent(badge) {
        let body: unknown;
        try {
          body = await client.checkBadge(badge.short);
        } catch (e) {
          throw new RegistryReadError(`hosted registry read failed: ${(e as Error).message}`);
        }
        return agentFromCheckBadge(body, badge);
      },
    };
  }

  const grpc = createGrpcClient(cfg);
  const contract = ContractAddress.create(
    cfg.CIS8004_CONTRACT_INDEX,
    cfg.CIS8004_CONTRACT_SUBINDEX,
  );
  return {
    readAgent(badge) {
      return readAgentOnChain(grpc, contract, badge.tokenId);
    },
  };
}
