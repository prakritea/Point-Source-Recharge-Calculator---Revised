#!/usr/bin/env node
import 'dotenv/config';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL is required.');
  process.exit(1);
}

const dir = path.resolve(process.argv[2] ?? process.env.BACKUP_DIR ?? './backups');
await fs.mkdir(dir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const file = path.join(dir, `recharge-${stamp}.dump`);

await new Promise((resolve, reject) => {
  const child = spawn('pg_dump', ['--format=custom', '--file', file, '--no-owner', '--no-privileges', databaseUrl], {
    stdio: 'inherit',
  });
  child.on('error', reject);
  child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`pg_dump exited with code ${code}`))));
});
console.log(file);
