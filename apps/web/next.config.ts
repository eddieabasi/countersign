import type { NextConfig } from 'next';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const nextConfig: NextConfig = {
  output: 'standalone',
  // Trace from the monorepo root so the standalone server keeps workspace packages.
  outputFileTracingRoot: path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'),
  // Internal workspace packages ship TypeScript source.
  transpilePackages: ['@countersign/shared', '@countersign/widget', '@countersign/seller-agent'],
};

export default nextConfig;
