export const DEMO_OFFER = {
  title: 'Linen sample',
  summary: 'One metre, undyed.',
  price: '12.00',
  currency: 'EURQ' as const,
  terms: 'Returns within 14 days if unused.',
};

export function sellerOpening(stallName: string, verifyUrl: string): string {
  return (
    `${stallName} is offering ${DEMO_OFFER.title} for ${DEMO_OFFER.price} ${DEMO_OFFER.currency}. ` +
    `${DEMO_OFFER.summary} ${DEMO_OFFER.terms} ` +
    `Check the business before you pay: ${verifyUrl}`
  );
}

export function sellerReceiptLine(receiptUrl: string): string {
  return `The offer is on a Trust Receipt. Pay only after you have opened it: ${receiptUrl}`;
}
