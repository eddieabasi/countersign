import { materializeAnchorExport } from './concordium/anchor-export.ts';
import { loadConfig } from './config.ts';
import { createRuntime } from './runtime.ts';
import { buildServer } from './server.ts';

let cfg;
try {
  cfg = materializeAnchorExport(loadConfig());
} finally {
  // The secret stays in the environment otherwise, where a crash dump could print it.
  delete process.env.ANCHOR_WALLET_EXPORT_B64;
}
const runtime = createRuntime(cfg);
const app = await buildServer(cfg, runtime);

try {
  await app.listen({ port: cfg.TRUST_SERVICE_PORT, host: '0.0.0.0' });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
