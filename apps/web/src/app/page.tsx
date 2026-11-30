import { VERDICT_SCOPE } from '@countersign/shared';
import Link from 'next/link';

export default function Home() {
  return (
    <main className="page">
      <h1>Countersign</h1>
      <p className="lede">
        A trust layer for conversational commerce. A merchant proves who they are, links the agent
        that sells for them, and every buyer can check that proof before paying.
      </p>
      <p className="muted">{VERDICT_SCOPE}</p>
      <p>
        <Link className="button" href="/console">
          Open the merchant console
        </Link>
        <Link className="button secondary" href="/shop">
          Talk to the reference seller
        </Link>
      </p>
    </main>
  );
}
