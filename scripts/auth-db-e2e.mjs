#!/usr/bin/env node
// Safe authentication / database end-to-end check.
//
// Creates a DISPOSABLE local PostgreSQL database, applies the non-spatial auth
// portion of db/migrations/002_auth_projects.sql, starts the API on a random
// port, and exercises registration, login, authorization, persistence,
// retrieval, error handling and access restrictions. It never touches an
// existing database and never prints passwords or session tokens.
//
// Spatial site persistence is intentionally NOT tested here because PostGIS is
// not installed in this environment; that is reported as NOT TESTED, not passed.
//
// Usage: node scripts/auth-db-e2e.mjs
// Evidence: scripts/backups/auth_db_e2e_evidence.json

import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Client } = pg;
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const evidencePath = join(here, 'backups', 'auth_db_e2e_evidence.json');

const checks = [];
function record(name, pass, detail = '') {
  checks.push({ name, pass: Boolean(pass), detail: String(detail).slice(0, 300) });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}
function infraFail(message) {
  console.error(`NOT RUN: ${message}`);
  mkdirSync(join(here, 'backups'), { recursive: true });
  writeFileSync(
    evidencePath,
    JSON.stringify(
      {
        runStatus: 'NOT_RUN',
        checkedAt: new Date().toISOString(),
        reason: message,
        postgisAvailable: false,
        spatialPersistence: 'NOT TESTED',
        checks,
      },
      null,
      2
    )
  );
  process.exit(2);
}

function command(bin, args) {
  const result = spawnSync(bin, args, { encoding: 'utf8' });
  return result;
}

const pgReady = command('pg_isready', []);
if (pgReady.status !== 0) infraFail('PostgreSQL is not accepting connections.');

const suffix = randomBytes(6).toString('hex');
const dbName = `wrc_e2e_${suffix}`;
const created = command('createdb', [dbName]);
if (created.status !== 0) infraFail(`Could not create a disposable test database: ${created.stderr.trim()}`);

const adminUser = `e2e_admin_${suffix}`;
const secondUser = `e2e_member_${suffix}`;
const password = randomBytes(18).toString('base64url'); // in-memory only, never logged
const weakPassword = 'short';

const authSchema = readFileSync(join(root, 'db', 'migrations', '002_auth_projects.sql'), 'utf8').split(
  '\nALTER TABLE recharge_sites'
)[0];
const crsMigration = readFileSync(join(root, 'db', 'migrations', '003_crs_provenance.sql'), 'utf8');

let server = null;
let serverOutput = '';
let serverPort = 0;

function startServer(port) {
  server = spawn(join(root, 'node_modules', '.bin', 'tsx'), ['server/index.ts'], {
    cwd: root,
    env: {
      ...process.env,
      DATABASE_URL: `postgresql:///${dbName}`,
      PORT: String(port),
      SESSION_COOKIE_NAME: `e2e_session_${suffix}`,
      CORS_ORIGIN: `http://127.0.0.1:${port}`,
      SECURE_COOKIES: 'false',
      SESSION_DAYS: '1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', (chunk) => {
    serverOutput = (serverOutput + chunk.toString()).slice(-4000);
  });
  server.stderr.on('data', (chunk) => {
    serverOutput = (serverOutput + chunk.toString()).slice(-4000);
  });
}

function stopServer() {
  return new Promise((resolve) => {
    if (!server || server.exitCode !== null) {
      resolve();
      return;
    }
    server.once('exit', () => resolve());
    server.kill('SIGTERM');
    setTimeout(() => {
      if (server && server.exitCode === null) server.kill('SIGKILL');
      resolve();
    }, 5000);
  });
}

async function waitForHealth(base, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${base}/api/health`);
      if (res.ok) return res;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`API did not become healthy. Output: ${serverOutput}`);
}

function cookieOf(res) {
  const list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  const target = list.find((value) => value.startsWith(`e2e_session_${suffix}=`));
  return target ? target.split(';')[0] : null;
}

async function api(base, path, { method = 'GET', body, cookie } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (cookie) headers.cookie = cookie;
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { status: res.status, json, cookie: cookieOf(res) };
}

function expectStatus(result, expected, name) {
  const pass = result.status === expected;
  record(name, pass, `HTTP ${result.status}${pass ? '' : ` (expected ${expected})`}`);
  return pass;
}

let exitCode = 1;
try {
  const client = new Client({ connectionString: `postgresql:///${dbName}` });
  await client.connect();
  await client.query(authSchema);
  record('Disposable database created with auth schema', true, dbName);

  // Migration 003 is non-spatial. Verify it against a stand-in table so its SQL
  // and JSONB round-trip are tested even though PostGIS cannot create the real
  // geometry table here. This is NOT a PostGIS persistence test.
  await client.query('CREATE TABLE recharge_sites (id UUID PRIMARY KEY, project_id UUID, name TEXT)');
  await client.query(crsMigration);
  const crsColumn = await client.query(
    `SELECT data_type FROM information_schema.columns
      WHERE table_name = 'recharge_sites' AND column_name = 'crs_provenance'`
  );
  record(
    'CRS provenance migration applies (non-spatial stand-in)',
    crsColumn.rowCount === 1,
    `type=${crsColumn.rows[0]?.data_type ?? 'missing'}`
  );
  await client.query(
    'INSERT INTO recharge_sites (id, name, crs_provenance) VALUES (gen_random_uuid(), $1, $2::jsonb)',
    ['CRS migration test', JSON.stringify({ epsgCode: '4326', approvalStatus: 'pending' })]
  );
  const crsStored = await client.query(`SELECT crs_provenance->>'epsgCode' AS epsg FROM recharge_sites LIMIT 1`);
  record('CRS provenance JSONB round-trips', crsStored.rows[0]?.epsg === '4326', `epsg=${crsStored.rows[0]?.epsg}`);
  await client.end();

  serverPort = 43000 + Math.floor(Math.random() * 2000);
  startServer(serverPort);
  const base = `http://127.0.0.1:${serverPort}`;
  const health = await waitForHealth(base, 20000);
  const healthJson = await health.json();
  record('Health endpoint responds', health.status === 200, `status=${healthJson.status}`);
  record('Database configured', healthJson.dbConfigured === true, `dbConfigured=${healthJson.dbConfigured}`);
  record(
    'PostGIS availability reported honestly',
    healthJson.postgis === false,
    `postgis=${healthJson.postgis} (spatial site persistence NOT TESTED)`
  );

  let r = await api(base, '/api/auth/me');
  expectStatus(r, 401, 'Unauthenticated /me is rejected');

  r = await api(base, '/api/auth/register', {
    method: 'POST',
    body: { email: adminUser, password: weakPassword, displayName: 'E2E Admin' },
  });
  expectStatus(r, 400, 'Weak password rejected');

  r = await api(base, '/api/auth/register', {
    method: 'POST',
    body: { email: adminUser, password, displayName: 'E2E Admin' },
  });
  expectStatus(r, 201, 'First user registration succeeds');
  record('First user receives admin role', r.json?.user?.role === 'admin', `role=${r.json?.user?.role}`);
  const adminCookie = r.cookie;
  record('Session cookie issued', Boolean(adminCookie));

  r = await api(base, '/api/auth/register', {
    method: 'POST',
    cookie: adminCookie,
    body: { email: adminUser, password, displayName: 'Duplicate' },
  });
  expectStatus(r, 409, 'Duplicate email rejected');

  r = await api(base, '/api/auth/register', {
    method: 'POST',
    cookie: adminCookie,
    body: { email: secondUser, password, displayName: 'E2E Member', role: 'viewer' },
  });
  expectStatus(r, 201, 'Admin can create a second user');
  record('Second user role honoured', r.json?.user?.role === 'viewer', `role=${r.json?.user?.role}`);
  const memberCookie = r.cookie;

  r = await api(base, '/api/auth/login', {
    method: 'POST',
    body: { email: secondUser, password: 'definitely-wrong' },
  });
  expectStatus(r, 401, 'Wrong password rejected');

  r = await api(base, '/api/auth/login', {
    method: 'POST',
    body: { email: secondUser, password },
  });
  expectStatus(r, 200, 'Valid login succeeds');
  const memberLoginCookie = r.cookie ?? memberCookie;

  r = await api(base, '/api/auth/register', {
    method: 'POST',
    cookie: memberLoginCookie,
    body: { email: `e2e_third_${suffix}`, password, displayName: 'E2E Third' },
  });
  expectStatus(r, 403, 'Non-admin cannot create users');

  r = await api(base, '/api/auth/me', { cookie: adminCookie });
  expectStatus(r, 200, 'Authenticated /me succeeds');
  record('Authenticated identity matches', r.json?.user?.email === adminUser, `email=${r.json?.user?.email}`);

  r = await api(base, '/api/projects', { method: 'POST', body: { name: 'E2E Project' } });
  expectStatus(r, 401, 'Project creation requires authentication');

  r = await api(base, '/api/projects', { method: 'POST', cookie: adminCookie, body: { name: 'E2E Project' } });
  expectStatus(r, 201, 'Authenticated project creation succeeds');
  const projectId = r.json?.project?.id;
  record('Project id returned', typeof projectId === 'string', `id=${projectId ? 'present' : 'missing'}`);

  r = await api(base, '/api/projects', { cookie: adminCookie });
  const adminProjects = Array.isArray(r.json?.projects) ? r.json.projects : [];
  record('Owner can retrieve the project', adminProjects.some((p) => p.id === projectId));

  r = await api(base, '/api/projects', { cookie: memberLoginCookie });
  const memberProjects = Array.isArray(r.json?.projects) ? r.json.projects : [];
  record(
    'Non-member cannot see another user project',
    !memberProjects.some((p) => p.id === projectId),
    `visible=${memberProjects.length}`
  );

  if (projectId) {
    r = await api(base, `/api/projects/${projectId}/site`, { cookie: memberLoginCookie });
    expectStatus(r, 403, 'Non-member is denied project site access');
  }
  r = await api(base, '/api/projects/not-a-uuid/site', { cookie: adminCookie });
  expectStatus(r, 400, 'Invalid project id rejected');

  // Persistence across a server restart (sessions and projects live in PostgreSQL).
  await stopServer();
  const secondPort = 45000 + Math.floor(Math.random() * 2000);
  serverPort = secondPort;
  startServer(secondPort);
  const base2 = `http://127.0.0.1:${secondPort}`;
  await waitForHealth(base2, 20000);
  r = await api(base2, '/api/auth/me', { cookie: adminCookie });
  expectStatus(r, 200, 'Session persists across API restart');
  r = await api(base2, '/api/projects', { cookie: adminCookie });
  const persisted = Array.isArray(r.json?.projects) ? r.json.projects : [];
  record('Project persists across API restart', persisted.some((p) => p.id === projectId));

  r = await api(base2, '/api/auth/logout', { method: 'POST', cookie: adminCookie });
  expectStatus(r, 200, 'Logout succeeds');
  r = await api(base2, '/api/auth/me', { cookie: adminCookie });
  expectStatus(r, 401, 'Revoked session is rejected');

  const audit = new Client({ connectionString: `postgresql:///${dbName}` });
  await audit.connect();
  const auditRows = await audit.query('SELECT action, COUNT(*)::int AS count FROM audit_events GROUP BY action');
  const auditMap = Object.fromEntries(auditRows.rows.map((row) => [row.action, row.count]));
  record('Registration audit events recorded', (auditMap['auth.register'] ?? 0) >= 2, JSON.stringify(auditMap));
  record('Login audit event recorded', (auditMap['auth.login'] ?? 0) >= 1);
  record('Project audit event recorded', (auditMap['project.create'] ?? 0) >= 1);
  const userCount = await audit.query('SELECT COUNT(*)::int AS count FROM app_users');
  record('Users persisted in database', userCount.rows[0].count === 2, `users=${userCount.rows[0].count}`);
  await audit.end();

  exitCode = checks.every((check) => check.pass) ? 0 : 1;
} catch (error) {
  record('Unexpected error', false, error instanceof Error ? error.message : String(error));
  exitCode = 1;
} finally {
  await stopServer();
  const dropped = command('dropdb', ['--if-exists', dbName]);
  if (dropped.status !== 0) console.error(`Could not drop test database ${dbName}: ${dropped.stderr.trim()}`);
  mkdirSync(join(here, 'backups'), { recursive: true });
  const passed = checks.filter((check) => check.pass).length;
  writeFileSync(
    evidencePath,
    JSON.stringify(
      {
        runStatus: 'RUN',
        checkedAt: new Date().toISOString(),
        environment: { postgres: 'local disposable database', postgisAvailable: false },
        spatialPersistence: 'NOT TESTED — PostGIS unavailable; site geometry persistence requires ST_* functions',
        crsProvenanceMigration:
          'TESTED against a non-spatial stand-in table; the real PostGIS recharge_sites geometry table was not created',
        summary: { total: checks.length, passed, failed: checks.length - passed },
        checks,
        note: 'No credentials, session tokens, or production data are stored in this evidence file.',
      },
      null,
      2
    )
  );
  console.log(`\n${passed}/${checks.length} checks passed. Evidence: ${evidencePath}`);
}

process.exit(exitCode);
