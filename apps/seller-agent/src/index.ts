import { sellerOpening } from './dialogue.ts';

const stall = process.env.SELLER_STALL_NAME ?? 'Ada Stall';
const verifyUrl = process.env.SELLER_VERIFY_URL ?? 'http://localhost:3000/verify/badge?channel=web';

console.log('[seller-agent] reference stall is ready.');
console.log(sellerOpening(stall, verifyUrl));
