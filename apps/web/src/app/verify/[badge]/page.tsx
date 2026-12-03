import { Suspense } from 'react';
import { VerifyClient } from './verify-client';

export default function VerifyPage() {
  return (
    <Suspense fallback={<main className="page">Checking…</main>}>
      <VerifyClient />
    </Suspense>
  );
}
