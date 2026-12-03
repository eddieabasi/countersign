import {
  CONCORDIUM_MAINNET_CAIP2,
  CONCORDIUM_TESTNET_CAIP2,
  getDefaultAsset,
} from '@x402/concordium';

export type X402Requirement = {
  x402Version: 2;
  scheme: 'exact';
  network: string;
  asset: string;
  assetSymbol: string;
  decimals: number;
  amount: string;
  payTo: string;
  receiptId: string;
  /** Currency on the offer. The SDK's testnet default asset may differ. */
  commercialCurrency: string;
};

/**
 * A testnet payment requirement. `@x402/concordium@2.30.0` ships USDR as the only default
 * stablecoin. EURQ is accepted as the commercial price and is not sent as an asset id the
 * SDK does not know. Mainnet CAIP-2 is never returned.
 */
export function x402Requirement(input: {
  receiptId: string;
  price: string;
  currency: string;
  payTo: string;
}): X402Requirement {
  if (CONCORDIUM_TESTNET_CAIP2 === CONCORDIUM_MAINNET_CAIP2) {
    throw new Error('x402 testnet and mainnet identifiers must differ');
  }
  const asset = getDefaultAsset(CONCORDIUM_TESTNET_CAIP2);
  return {
    x402Version: 2,
    scheme: 'exact',
    network: CONCORDIUM_TESTNET_CAIP2,
    asset: asset.asset,
    assetSymbol: asset.symbol,
    decimals: asset.decimals,
    amount: input.price,
    payTo: input.payTo,
    receiptId: input.receiptId,
    commercialCurrency: input.currency,
  };
}
