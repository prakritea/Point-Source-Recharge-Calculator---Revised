#!/usr/bin/env node
import 'dotenv/config';
import { spawn } from 'node:child_process';

const databaseUrl = process.env.DATABASE_URL;
const file = process.argv[2];
if (!databaseUrl || !file) {
  console.error('Usage: node scripts/db-restore.mjs <backup.dump>');
  process.exit(1);
}

await new Promise((resolve, reject) => {
  const child = spawn('pg_restore', ['--clean', '--if-exists', '--no-owner', '--no-privileges', '--dbname', databaseUrl, file], {
    stdio: 'inherit',
  });
  child.on('error', reject);
  child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`pg_restore exited with code ${code}`))));
});
console.log('restore complete');
