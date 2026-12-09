import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mysql from 'mysql2/promise';
import { runCvlNotesBackfill } from '../src/modules/ios/services/ios-customer-notes-backfill.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function loadEnv() {
  const candidates = [path.resolve(__dirname, '../.env'), path.resolve(__dirname, '../../../.env')];
  for (const envPath of candidates) {
    if (fs.existsSync(envPath)) {
      dotenv.config({ path: envPath });
    }
  }
}

function parseCliArgs(argv: string[]) {
  const apply = argv.includes('--apply');
  const dryRun = argv.includes('--dry-run') || !apply;
  const limitArg = argv.find((arg) => arg.startsWith('--limit='));
  const limit = limitArg ? Number(limitArg.split('=')[1]) : undefined;
  return { apply: !dryRun && apply, limit };
}

async function main() {
  loadEnv();
  const dbUrl = process.env.LEGACY_DATABASE_URL;
  if (!dbUrl) {
    throw new Error('LEGACY_DATABASE_URL is required');
  }

  const args = parseCliArgs(process.argv.slice(2));
  const pool = mysql.createPool({
    uri: dbUrl,
    waitForConnections: true,
    connectionLimit: 4,
    connectTimeout: 10_000,
  });

  const hardTimeout = setTimeout(() => {
    console.error('Backfill script timed out after 25s');
    process.exit(1);
  }, 25_000);
  hardTimeout.unref();

  try {
    const summary = await runCvlNotesBackfill(pool, args);
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    await pool.end();
  }
}

const isDirectMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectMain) {
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Backfill failed:', err);
      process.exit(1);
    });
}
