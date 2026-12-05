import { VERDICT_SCOPE } from '@countersign/shared';
import Link from 'next/link';

const badge = process.env.NEXT_PUBLIC_DEMO_BADGE ?? 'JyP9YGLfHqYxwH3ktm562';
const publicDemo = process.env.NEXT_PUBLIC_PUBLIC_DEMO === '1';

export default function Home() {
  return (
    <main className="page">
      <h1>Countersign</h1>
      <p className="lede">
        A trust layer for conversational commerce. A merchant proves who they are, links the agent
        that sells for them, and every buyer can check that proof before paying.
      </p>
      <p className="muted">{VERDICT_SCOPE}</p>
      {publicDemo ? (
        <p className="muted">
          Public testnet demo. The reference seller is fixture badge{' '}
          <Link href={`/verify/${badge}?channel=web`}>{badge}</Link>. The same badge on{' '}
          <Link href={`/verify/${badge}?channel=whatsapp`}>another channel</Link> is not verified.
        </p>
      ) : null}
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
