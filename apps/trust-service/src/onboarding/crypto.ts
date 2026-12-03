import { randomBytes, randomUUID } from 'node:crypto';
import {
  TransactionHash,
  VerifiablePresentationV1,
  VerificationAuditRecordV1,
  VerificationRequestV1,
} from '@concordium/web-sdk';
import type { Config } from '../config.ts';
import { createGrpcClient } from '../concordium/grpc.ts';
import { merchantIndividualClaims, merchantProofContext } from '../concordium/proof.ts';
import { loadAnchorAccount } from '../concordium/wallet.ts';
import {
  extractDisclosedAttributes,
  presentationMatchesNonce,
  unwrapPresentation,
} from './disclosed.ts';

export class AnchorUnavailableError extends Error {
  override name = 'AnchorUnavailableError';
  constructor(
    readonly code: 'anchor_unconfigured' | 'anchor_failed',
    message: string,
  ) {
    super(message);
  }
}

export type AnchorResult = {
  requestJson: unknown;
  anchorTxHash: string;
  nonceHex: string;
};

export type VerifyResult =
  | { ok: true; disclosed: Record<string, string>; auditTxHash: string }
  | {
      ok: false;
      reason:
        'presentation_rejected' | 'session_mismatch' | 'node_unavailable' | 'audit_anchor_failed';
    };

export interface OnboardingCrypto {
  anchorProofRequest(input: { connectionId: string }): Promise<AnchorResult>;
  verifyAndAudit(input: {
    requestJson: unknown;
    presentation: unknown;
    nonceHex: string;
  }): Promise<VerifyResult>;
}

function nodeDown(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return /UNAVAILABLE|ECONNRESET|ECONNREFUSED|deadline|timed? ?out|failed to connect|dns/i.test(
    msg,
  );
}

export function createOnboardingCrypto(cfg: Config): OnboardingCrypto {
  const client = createGrpcClient(cfg, 60_000);
  const resourceId = `${cfg.PUBLIC_APP_URL.replace(/\/$/, '')}/console`;

  return {
    async anchorProofRequest({ connectionId }) {
      if (!cfg.ANCHOR_WALLET_EXPORT_PATH) {
        throw new AnchorUnavailableError(
          'anchor_unconfigured',
          'ANCHOR_WALLET_EXPORT_PATH is not set',
        );
      }
      let account;
      try {
        account = loadAnchorAccount(cfg.ANCHOR_WALLET_EXPORT_PATH);
      } catch (e) {
        throw new AnchorUnavailableError('anchor_unconfigured', (e as Error).message);
      }
      const nonce = randomBytes(32);
      const context = merchantProofContext({
        connectionId,
        resourceId,
        contextString: 'Countersign merchant verification',
        nonce,
      });
      try {
        const request = await VerificationRequestV1.createAndAnchor(
          client,
          { sender: account.sender, signer: account.signer },
          { given: context.given, requested: context.requested },
          merchantIndividualClaims(),
          { svc: 'countersign', kind: 'merchant-onboarding' },
        );
        await client.waitForTransactionFinalization(request.transactionRef);
        await VerificationRequestV1.verifyAnchor(request, client);
        return {
          requestJson: request.toJSON(),
          anchorTxHash: TransactionHash.toHexString(request.transactionRef),
          nonceHex: Buffer.from(nonce).toString('hex'),
        };
      } catch (e) {
        if (e instanceof AnchorUnavailableError) throw e;
        throw new AnchorUnavailableError('anchor_failed', (e as Error).message);
      }
    },

    async verifyAndAudit({ requestJson, presentation, nonceHex }) {
      const unwrapped = unwrapPresentation(presentation);
      if (!presentationMatchesNonce(unwrapped, nonceHex)) {
        return { ok: false, reason: 'session_mismatch' };
      }
      try {
        const request = VerificationRequestV1.fromJSON(requestJson as VerificationRequestV1.JSON);
        const vp = VerifiablePresentationV1.fromJSON(unwrapped as VerifiablePresentationV1.JSON);
        const result = await VerifiablePresentationV1.verifyWithNode(vp, client, 'Testnet');
        if (result.type === 'failed') return { ok: false, reason: 'presentation_rejected' };
        if (!cfg.ANCHOR_WALLET_EXPORT_PATH) return { ok: false, reason: 'audit_anchor_failed' };
        const account = loadAnchorAccount(cfg.ANCHOR_WALLET_EXPORT_PATH);
        const audit = await VerificationAuditRecordV1.createAndAnchor(
          randomUUID(),
          request,
          vp,
          client,
          {
            metadata: { sender: account.sender, signer: account.signer },
            info: { svc: 'countersign' },
          },
          { network: 'Testnet' },
        );
        if (audit.type === 'failed') return { ok: false, reason: 'audit_anchor_failed' };
        await client.waitForTransactionFinalization(audit.result.anchorTransactionRef);
        await VerificationAuditRecordV1.verifyAnchor(
          audit.result.record,
          audit.result.anchorTransactionRef,
          client,
        );
        return {
          ok: true,
          disclosed: extractDisclosedAttributes(unwrapped),
          auditTxHash: TransactionHash.toHexString(audit.result.anchorTransactionRef),
        };
      } catch (e) {
        if (nodeDown(e)) return { ok: false, reason: 'node_unavailable' };
        return { ok: false, reason: 'presentation_rejected' };
      }
    },
  };
}
