import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { loadConfig } from '../config.ts';

const MIGRATIONS = ['001_init.sql'];

const url = loadConfig().DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}

const sql = postgres(url, { max: 1 });
const dir = dirname(fileURLToPath(import.meta.url));

await sql`
  CREATE TABLE IF NOT EXISTS schema_migrations (
    id text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
  )
`;

for (const name of MIGRATIONS) {
  const [applied] = await sql<{ id: string }[]>`
    SELECT id FROM schema_migrations WHERE id = ${name}
  `;
  if (applied) {
    console.log(`skip ${name}`);
    continue;
  }
  const body = readFileSync(join(dir, 'sql', name), 'utf8');
  await sql.begin(async (tx) => {
    await tx.unsafe(body);
    await tx`INSERT INTO schema_migrations (id) VALUES (${name})`;
  });
  console.log(`applied ${name}`);
}

await sql.end();
