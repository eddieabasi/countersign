import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { loadConfig } from '../config.ts';
import { DEMO_FIXTURE, seedDemoFixture } from './demo-fixture.ts';
import { DrizzleStore } from './drizzle-store.ts';

if (process.env.DEMO_SEED !== '1') {
  console.log('demo seed skipped');
  process.exit(0);
}

const apiKey = process.env.DEMO_SELLER_API_KEY ?? '';
const url = loadConfig().DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}

const sql = postgres(url, { max: 1 });
try {
  await seedDemoFixture(new DrizzleStore(drizzle(sql)), apiKey);
  console.log(`demo fixture ready for ${DEMO_FIXTURE.badgeId}`);
} finally {
  await sql.end();
}
