import type { PresentationRequest } from '@concordium/verification-web-ui';
import type {
  BrowserWalletConnector,
  WalletConnectionDelegate,
} from '@concordium/wallet-connectors';

type BrowserHandle = {
  requestPresentation: (request: unknown) => Promise<unknown>;
};

let browser: BrowserHandle | null = null;
let walletConnect: {
  sendPresentationRequest: (request: Record<string, unknown>, topic?: string) => Promise<void>;
} | null = null;

type PresentationHandler = (presentation: unknown) => void;
let onPresentation: PresentationHandler | null = null;

export function setPresentationHandler(handler: PresentationHandler | null): void {
  onPresentation = handler;
}

export function accountFromWalletConnect(accounts: string[]): string | undefined {
  for (const raw of accounts) {
    const last = raw.split(':').pop() ?? raw;
    if (/^[1-9A-HJ-NP-Za-km-z]{50}$/.test(last)) return last;
  }
  return undefined;
}

/** Browser Wallet via wallet-connectors 0.9.0. The V1 proof call lives on `.client`. */
export async function connectBrowserWallet(): Promise<{ account: string; connectionId: string }> {
  const { BrowserWalletConnector: Connector } = await import('@concordium/wallet-connectors');
  let account: string | undefined;
  const delegate: WalletConnectionDelegate = {
    onChainChanged() {},
    onAccountChanged(_connection, address) {
      account = address;
    },
    onConnected(_connection, address) {
      account = address;
    },
    onDisconnected() {
      account = undefined;
      browser = null;
    },
  };
  const connector: BrowserWalletConnector = await Connector.create(delegate);
  await connector.connect();
  if (!account) throw new Error('Browser Wallet did not return an account');
  const connected = account;
  browser = {
    requestPresentation: (request) =>
      connector.client.requestVerifiablePresentationV1(
        request as Parameters<typeof connector.client.requestVerifiablePresentationV1>[0],
      ),
  };
  return { account: connected, connectionId: crypto.randomUUID() };
}

export async function requestBrowserPresentation(request: unknown): Promise<unknown> {
  if (!browser)
    throw new Error('Browser Wallet is not connected. Connect it again from the first step.');
  const presentation = await browser.requestPresentation(request);
  if (
    presentation &&
    typeof presentation === 'object' &&
    'toJSON' in presentation &&
    typeof presentation.toJSON === 'function'
  ) {
    return presentation.toJSON();
  }
  return presentation;
}

/** WalletConnect proof UI from @concordium/verification-web-ui 0.2.1. */
export async function openWalletConnect(projectId: string): Promise<void> {
  const { ConcordiumVerificationWebUI } = await import('@concordium/verification-web-ui');
  const sdk = new ConcordiumVerificationWebUI({
    network: 'testnet',
    projectId,
    metadata: {
      name: 'Countersign',
      description: 'Merchant verification for Countersign',
      url: window.location.origin,
      icons: [`${window.location.origin}/favicon.ico`],
    },
  });
  walletConnect = {
    // The SDK's published type asks for `{ challenge }`, but 0.2.1 forwards the object
    // as the `request_verifiable_presentation_v1` params. The anchored V1 request is that object.
    sendPresentationRequest: (request, topic) =>
      sdk.sendPresentationRequest(request as PresentationRequest, topic),
  };
  await sdk.renderUIModals();
}

export async function sendWalletConnectPresentation(
  request: unknown,
  topic: string,
): Promise<void> {
  if (!walletConnect) {
    throw new Error('The phone session is gone. Connect WalletConnect again.');
  }
  const body =
    request && typeof request === 'object' ? (request as Record<string, unknown>) : { request };
  await walletConnect.sendPresentationRequest(body, topic);
}

export function handleWalletConnectEvent(detail: { type?: string; data?: unknown }): void {
  if (detail.type === 'presentation_received') onPresentation?.(detail.data);
}

export const DEMO_ACCOUNT = '3TX4WjjGZmeKHTZwsp8J9ZLXRBRC3HCTMcHCwND73ctwRscJoU';
