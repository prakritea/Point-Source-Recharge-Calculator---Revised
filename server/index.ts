import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dbConfigured, pool } from './db.ts';
import {
  type AuthUser,
  authenticateUser,
  createSession,
  createUser,
  ensureProjectAccess,
  getUserForSession,
  normalizeEmail,
  recordAudit,
  revokeSession,
  upsertProject,
  validatePassword,
} from './auth.ts';
import { isValidLatLng, polygonAreaM2 } from '../src/lib/geo.ts';
import type {
  CrsProvenance,
  GeoPolygon,
  GroundwaterMeasurement,
  LatLng,
  MonitoringWell,
  RechargeSite,
} from '../src/types.ts';

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser;
      authToken?: string;
    }
  }
}

const app = express();
const PORT = Number(process.env.PORT ?? 3001);
const SESSION_COOKIE = process.env.SESSION_COOKIE_NAME?.trim() || 'wr_session';
const SECURE_COOKIE = process.env.SECURE_COOKIES === 'true';

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const [rawKey, ...rest] = part.split('=');
    const key = rawKey?.trim();
    if (!key) continue;
    out[key] = decodeURIComponent(rest.join('=').trim());
  }
  return out;
}

function setSessionCookie(res: Response, token: string, expiresAt: string) {
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Expires=${new Date(expiresAt).toUTCString()}`,
  ];
  if (SECURE_COOKIE) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res: Response) {
  const parts = [`${SESSION_COOKIE}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Expires=Thu, 01 Jan 1970 00:00:00 GMT'];
  if (SECURE_COOKIE) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

app.disable('x-powered-by');
app.use(express.json({ limit: '5mb' }));
app.use((req: Request, res: Response, next) => {
  const configured = process.env.CORS_ORIGIN?.trim();
  const origin = configured || req.header('origin') || '*';
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (origin !== '*') res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (req.method === 'OPTIONS') { res.sendStatus(204); return; }
  next();
});

async function attachUser(req: Request, _res: Response, next: NextFunction) {
  try {
    if (!pool) { next(); return; }
    const token = parseCookies(req.header('cookie'))[SESSION_COOKIE];
    if (!token) { next(); return; }
    const user = await getUserForSession(pool, token);
    if (user) { req.authUser = user; req.authToken = token; }
    next();
  } catch (error) { next(error); }
}
app.use(attachUser);

function requireAuth(req: Request, res: Response): req is Request & { authUser: AuthUser } {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return false;
  }
  return true;
}

function requireDb(res: Response): boolean {
  if (!pool) {
    res.status(503).json({ error: 'PostGIS/database is not configured. Set DATABASE_URL and run migrations.' });
    return false;
  }
  return true;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const asUuid = (value: unknown): string => (typeof value === 'string' && UUID_RE.test(value) ? value : randomUUID());

const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));
const MODFLOW_SCRIPT = path.resolve(SERVER_DIR, '../scripts/modflow_model.py');
const PYTHON_BIN = process.env.PYTHON_BIN ?? 'python3';

function runPython(args: string[], input?: string): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(MODFLOW_SCRIPT)) { reject(new Error(`Model runner not found at ${MODFLOW_SCRIPT}.`)); return; }
    const child = spawn(PYTHON_BIN, [MODFLOW_SCRIPT, ...args], { cwd: path.resolve(SERVER_DIR, '..'), env: { ...process.env, PYTHONUNBUFFERED: '1' } });
    let stdout = ''; let stderr = ''; let settled = false;
    const limit = 20 * 1024 * 1024;
    const timer = setTimeout(() => { if (settled) return; settled = true; child.kill('SIGKILL'); reject(new Error('Python model runner timed out after 90 seconds.')); }, 90_000);
    child.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString(); if (stdout.length > limit) child.kill('SIGKILL'); });
    child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString(); if (stderr.length > limit) child.kill('SIGKILL'); });
    child.on('error', (error) => { if (settled) return; settled = true; clearTimeout(timer); reject(error); });
    child.on('close', (code) => { if (settled) return; settled = true; clearTimeout(timer); if (code !== 0) { reject(new Error(stderr.trim() || `Python model runner exited with code ${code}.`)); return; } resolve({ stdout, stderr }); });
    if (input !== undefined) child.stdin.write(input);
    child.stdin.end();
  });
}

const BENCHMARK_EVIDENCE = path.resolve(SERVER_DIR, '../scripts/backups/modflow_benchmark_evidence.json');
function readBenchmarkEvidence(): { benchmarkPassed: boolean; benchmarkCheckedAt: string | null } {
  try {
    const parsed = JSON.parse(fs.readFileSync(BENCHMARK_EVIDENCE, 'utf8')) as {
      passed?: unknown;
      runStatus?: unknown;
      checkedAt?: unknown;
    };
    return {
      benchmarkPassed: parsed.passed === true && parsed.runStatus === 'RUN',
      benchmarkCheckedAt: typeof parsed.checkedAt === 'string' ? parsed.checkedAt : null,
    };
  } catch {
    return { benchmarkPassed: false, benchmarkCheckedAt: null };
  }
}

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}
function parsePolygon(value: unknown): GeoPolygon | null {
  if (!value) return null;
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    return parsed?.type === 'Polygon' && Array.isArray(parsed.coordinates) ? (parsed as GeoPolygon) : null;
  } catch { return null; }
}

function parseCrsProvenance(value: unknown): CrsProvenance | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const text = (key: string) => (typeof raw[key] === 'string' ? (raw[key] as string) : '');
  const validationStatuses = ['unvalidated', 'validated', 'failed'];
  const approvalStatuses = ['pending', 'approved', 'rejected'];
  return {
    declaredCrsName: text('declaredCrsName'),
    epsgCode: text('epsgCode'),
    coordinateUnits: text('coordinateUnits'),
    source: text('source'),
    transformationHistory: text('transformationHistory'),
    geometryValidationStatus: validationStatuses.includes(String(raw.geometryValidationStatus))
      ? (raw.geometryValidationStatus as CrsProvenance['geometryValidationStatus'])
      : 'unvalidated',
    reviewer: text('reviewer'),
    reviewDate: text('reviewDate'),
    approvalStatus: approvalStatuses.includes(String(raw.approvalStatus))
      ? (raw.approvalStatus as CrsProvenance['approvalStatus'])
      : 'pending',
    notes: text('notes'),
  };
}

function mapSite(row: any, wellRows: any[]): RechargeSite {
  const wells: MonitoringWell[] = wellRows.map((well) => ({
    id: well.id,
    name: well.name,
    location: { lat: Number(well.lat), lng: Number(well.lng) },
    depth: well.depth_m === null ? undefined : Number(well.depth_m),
    measurements: Array.isArray(well.measurements)
      ? well.measurements.map((m: any) => ({ id: m.id, date: m.date, waterLevel: Number(m.waterLevel), season: m.season }))
      : [],
  }));
  return {
    id: row.id,
    name: row.name,
    structureLocation: row.lat === null || row.lng === null ? null : { lat: Number(row.lat), lng: Number(row.lng) },
    influencePolygon: parsePolygon(row.polygon),
    crsProvenance: parseCrsProvenance(row.crs_provenance),
    wells,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

async function fetchProjectSite(projectId: string): Promise<RechargeSite | null> {
  if (!pool) return null;
  const siteResult = await pool.query(
    `SELECT s.id, s.name, ST_Y(s.structure_location) AS lat, ST_X(s.structure_location) AS lng,
            ST_AsGeoJSON(s.influence_polygon) AS polygon, s.crs_provenance, s.created_at, s.updated_at
       FROM recharge_sites s WHERE s.project_id = $1 ORDER BY s.updated_at DESC LIMIT 1`,
    [projectId]
  );
  if (siteResult.rowCount === 0) return null;
  const wellsResult = await pool.query(
    `SELECT w.id, w.name, ST_Y(w.location) AS lat, ST_X(w.location) AS lng, w.depth_m,
            COALESCE(json_agg(json_build_object('id', m.id, 'date', to_char(m.measured_on, 'YYYY-MM-DD'), 'waterLevel', m.water_level_m, 'season', m.season) ORDER BY m.measured_on)
              FILTER (WHERE m.id IS NOT NULL), '[]'::json) AS measurements
       FROM monitoring_wells w LEFT JOIN groundwater_measurements m ON m.well_id = w.id
      WHERE w.site_id = $1 GROUP BY w.id, w.name, w.location, w.depth_m ORDER BY w.name`,
    [siteResult.rows[0].id]
  );
  return mapSite(siteResult.rows[0], wellsResult.rows);
}

function validateSitePayload(value: unknown): string | null {
  if (!value || typeof value !== 'object') return 'Invalid site payload.';
  const site = value as Partial<RechargeSite>;
  if (typeof site.name !== 'string' || site.name.trim().length > 200) return 'Site name must be a string of 200 characters or fewer.';
  if (site.structureLocation && !isValidLatLng(site.structureLocation)) return 'Structure location is invalid.';
  if (site.influencePolygon) {
    if (site.influencePolygon.type !== 'Polygon' || polygonAreaM2(site.influencePolygon) === null) {
      return 'Influence polygon is invalid, self-intersecting, or out of bounds.';
    }
  }
  if (site.crsProvenance !== undefined && site.crsProvenance !== null) {
    if (typeof site.crsProvenance !== 'object') return 'CRS provenance must be an object.';
    const crs = site.crsProvenance as unknown as Record<string, unknown>;
    const textKeys = [
      'declaredCrsName',
      'epsgCode',
      'coordinateUnits',
      'source',
      'transformationHistory',
      'reviewer',
      'reviewDate',
      'notes',
    ];
    for (const key of textKeys) {
      const entry = crs[key];
      if (entry !== undefined && (typeof entry !== 'string' || entry.length > 2000)) {
        return `CRS provenance field "${key}" is invalid.`;
      }
    }
    if (
      crs.geometryValidationStatus !== undefined &&
      !['unvalidated', 'validated', 'failed'].includes(String(crs.geometryValidationStatus))
    ) {
      return 'CRS geometry validation status is invalid.';
    }
    if (
      crs.approvalStatus !== undefined &&
      !['pending', 'approved', 'rejected'].includes(String(crs.approvalStatus))
    ) {
      return 'CRS approval status is invalid.';
    }
  }
  if (site.wells !== undefined && !Array.isArray(site.wells)) return 'Wells must be an array.';
  if ((site.wells?.length ?? 0) > 500) return 'A site cannot contain more than 500 wells.';
  let measurementCount = 0;
  for (const well of site.wells ?? []) {
    if (!well || typeof well !== 'object') return 'Invalid well payload.';
    if (typeof well.name !== 'string' || well.name.trim().length > 200) return 'Well name must be a string of 200 characters or fewer.';
    if (well.location && !isValidLatLng(well.location)) return 'A well location is invalid.';
    if (well.depth !== undefined && well.depth !== null && (!Number.isFinite(well.depth) || well.depth < 0)) return 'Well depth must be a non-negative number.';
    if (well.measurements !== undefined && !Array.isArray(well.measurements)) return 'Well measurements must be an array.';
    measurementCount += well.measurements?.length ?? 0;
    if (measurementCount > 50_000) return 'A site cannot contain more than 50,000 measurements.';
    for (const measurement of well.measurements ?? []) {
      if (!measurement || typeof measurement !== 'object') return 'Invalid measurement payload.';
      if (typeof measurement.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(measurement.date)) return 'Measurement dates must use YYYY-MM-DD.';
      if (!Number.isFinite(measurement.waterLevel)) return 'Measurement water level must be a finite number.';
      if (!['pre', 'post', 'other'].includes(measurement.season ?? 'other')) return 'Measurement season must be pre, post, or other.';
    }
  }
  return null;
}

app.get('/api/health', async (_req: Request, res: Response) => {
  let spatial = false;
  if (pool) { try { const result = await pool.query('SELECT postgis_version() AS version'); spatial = Boolean(result.rows[0]?.version); } catch { spatial = false; } }
  res.json({ status: 'ok', dbConfigured, postgis: spatial });
});

// --- Auth ---
app.post('/api/auth/register', async (req: Request, res: Response) => {
  if (!requireDb(res)) return;
  const { email, password, displayName } = (req.body ?? {}) as { email?: string; password?: string; displayName?: string };
  if (typeof email !== 'string' || typeof password !== 'string') { res.status(400).json({ error: 'Email and password are required.' }); return; }
  const passwordError = validatePassword(password);
  if (passwordError) { res.status(400).json({ error: passwordError }); return; }
  try {
    const count = await pool!.query('SELECT COUNT(*)::int AS count FROM app_users');
    const firstUser = Number(count.rows[0]?.count ?? 0) === 0;
    if (!firstUser) {
      if (!requireAuth(req, res)) return;
      if (req.authUser.role !== 'admin') { res.status(403).json({ error: 'Only an administrator can create users.' }); return; }
    }
    const role = firstUser ? 'admin' : ((req.body?.role === 'viewer' || req.body?.role === 'editor' || req.body?.role === 'admin') ? req.body.role : 'editor');
    const user = await createUser(pool!, { email, displayName: typeof displayName === 'string' ? displayName : normalizeEmail(email), password, role });
    const session = await createSession(pool!, user.id);
    await recordAudit(pool!, { actorUserId: user.id, action: 'auth.register', detail: { email: user.email, role: user.role, firstUser } });
    setSessionCookie(res, session.token, session.expiresAt);
    res.status(201).json({ user });
  } catch (error: any) {
    if (String(error?.code) === '23505') { res.status(409).json({ error: 'A user with this email already exists.' }); return; }
    res.status(400).json({ error: error instanceof Error ? error.message : 'Registration failed.' });
  }
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  if (!requireDb(res)) return;
  const { email, password } = (req.body ?? {}) as { email?: string; password?: string };
  if (typeof email !== 'string' || typeof password !== 'string') { res.status(400).json({ error: 'Email and password are required.' }); return; }
  const user = await authenticateUser(pool!, email, password);
  if (!user) { res.status(401).json({ error: 'Invalid email or password.' }); return; }
  const session = await createSession(pool!, user.id);
  await recordAudit(pool!, { actorUserId: user.id, action: 'auth.login', detail: {} });
  setSessionCookie(res, session.token, session.expiresAt);
  res.json({ user });
});

app.post('/api/auth/logout', async (req: Request, res: Response) => {
  if (pool && req.authToken) await revokeSession(pool, req.authToken);
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.get('/api/auth/me', async (req: Request, res: Response) => {
  if (!req.authUser) { res.status(401).json({ error: 'Not authenticated.' }); return; }
  res.json({ user: req.authUser });
});

// --- Projects ---
app.get('/api/projects', async (req: Request, res: Response) => {
  if (!requireDb(res) || !requireAuth(req, res)) return;
  const result = await pool!.query(
    `SELECT p.id, p.name, p.created_at, p.updated_at, pm.role
       FROM projects p JOIN project_members pm ON pm.project_id = p.id
      WHERE pm.user_id = $1 ORDER BY p.updated_at DESC`,
    [req.authUser.id]
  );
  res.json({ projects: result.rows.map((r) => ({ id: r.id, name: r.name, role: r.role, createdAt: toIso(r.created_at), updatedAt: toIso(r.updated_at) })) });
});

app.post('/api/projects', async (req: Request, res: Response) => {
  if (!requireDb(res) || !requireAuth(req, res)) return;
  const name = typeof req.body?.name === 'string' && req.body.name.trim() ? req.body.name.trim().slice(0, 200) : 'Untitled Project';
  const id = typeof req.body?.id === 'string' && UUID_RE.test(req.body.id) ? req.body.id : randomUUID();
  await upsertProject(pool!, { id, name }, req.authUser);
  await recordAudit(pool!, { projectId: id, actorUserId: req.authUser.id, action: 'project.create', detail: { name } });
  res.status(201).json({ project: { id, name } });
});

// --- Project-scoped site (GIS) ---
async function authorizeProject(req: Request, res: Response, required: 'viewer' | 'editor' | 'owner'): Promise<string | null> {
  if (!requireDb(res) || !requireAuth(req, res)) return null;
  const projectId = req.params.projectId;
  if (!UUID_RE.test(projectId)) { res.status(400).json({ error: 'Invalid project id.' }); return null; }
  const ok = await ensureProjectAccess(pool!, projectId, req.authUser, required);
  if (!ok) { res.status(403).json({ error: 'Access denied for this project.' }); return null; }
  return projectId;
}

app.get('/api/projects/:projectId/site', async (req: Request, res: Response) => {
  const projectId = await authorizeProject(req, res, 'viewer');
  if (!projectId) return;
  const site = await fetchProjectSite(projectId);
  res.json({ site });
});

app.put('/api/projects/:projectId/site', async (req: Request, res: Response) => {
  const projectId = await authorizeProject(req, res, 'editor');
  if (!projectId) return;
  const payloadError = validateSitePayload(req.body);
  if (payloadError) { res.status(400).json({ error: payloadError }); return; }
  const site = req.body as RechargeSite;
  const id = typeof site.id === 'string' && UUID_RE.test(site.id) ? site.id : randomUUID();
  const client = await pool!.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO projects (id, name, owner_user_id) VALUES ($1, $2, $3)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, updated_at = now()`,
      [projectId, site.name || 'Project', req.authUser!.id]
    );
    const polygonJson = site.influencePolygon ? JSON.stringify(site.influencePolygon) : null;
    const lat = site.structureLocation?.lat ?? null;
    const lng = site.structureLocation?.lng ?? null;
    const crsProvenanceJson = site.crsProvenance ? JSON.stringify(site.crsProvenance) : null;
    await client.query(
      `INSERT INTO recharge_sites (id, project_id, name, structure_location, influence_polygon, influence_area_m2, crs_provenance, updated_at)
       VALUES ($1,$2,$3,
         CASE WHEN $4::double precision IS NULL OR $5::double precision IS NULL THEN NULL ELSE ST_SetSRID(ST_MakePoint($5,$4),4326) END,
         CASE WHEN $6::text IS NULL THEN NULL ELSE ST_SetSRID(ST_GeomFromGeoJSON($6::text),4326) END,
         CASE WHEN $6::text IS NULL THEN NULL ELSE ST_Area(ST_SetSRID(ST_GeomFromGeoJSON($6::text),4326)::geography) END,
         $7::jsonb,
         now())
       ON CONFLICT (id) DO UPDATE SET
         project_id=EXCLUDED.project_id, name=EXCLUDED.name, structure_location=EXCLUDED.structure_location,
         influence_polygon=EXCLUDED.influence_polygon, influence_area_m2=EXCLUDED.influence_area_m2,
         crs_provenance=EXCLUDED.crs_provenance, updated_at=now()`,
      [id, projectId, site.name || 'Untitled Recharge Site', lat, lng, polygonJson, crsProvenanceJson]
    );
    // Remove other site rows for this project to keep one active site record.
    await client.query('DELETE FROM recharge_sites WHERE project_id = $1 AND id <> $2', [projectId, id]);
    await client.query('DELETE FROM monitoring_wells WHERE site_id = $1', [id]);
    for (const well of site.wells ?? []) {
      const wellId = asUuid(well.id);
      const wellLat = well.location?.lat ?? null;
      const wellLng = well.location?.lng ?? null;
      await client.query(
        `INSERT INTO monitoring_wells (id, site_id, name, location, depth_m)
         VALUES ($1,$2,$3, CASE WHEN $5::double precision IS NULL OR $6::double precision IS NULL THEN NULL ELSE ST_SetSRID(ST_MakePoint($6,$5),4326) END, $4)`,
        [wellId, id, well.name || 'Monitoring Well', well.depth ?? null, wellLat, wellLng]
      );
      for (const measurement of well.measurements ?? []) {
        await client.query(
          `INSERT INTO groundwater_measurements (id, well_id, measured_on, water_level_m, season) VALUES ($1,$2,$3,$4,$5)`,
          [asUuid(measurement.id), wellId, measurement.date, measurement.waterLevel, measurement.season ?? 'other']
        );
      }
    }
    await client.query('COMMIT');
    await recordAudit(pool!, { projectId, actorUserId: req.authUser!.id, action: 'site.save', detail: { siteId: id, wells: site.wells?.length ?? 0 } });
    const saved = await fetchProjectSite(projectId);
    res.json({ site: saved });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('[api] save site failed', error);
    res.status(500).json({ error: 'Failed to save site.' });
  } finally { client.release(); }
});

// --- MODFLOW (auth required when DB configured) ---
app.get('/api/modflow/status', async (_req: Request, res: Response) => {
  const benchmark = readBenchmarkEvidence();
  try {
    const { stdout } = await runPython(['--status']);
    res.json({ ...JSON.parse(stdout), ...benchmark });
  } catch (error) {
    res.json({ pythonAvailable: false, pythonVersion: null, numpyAvailable: false, scipyAvailable: false, flopyAvailable: false, modflow6Available: false, ...benchmark, engineNotes: [error instanceof Error ? error.message : 'Python model runner unavailable.'], checkedAt: new Date().toISOString() });
  }
});

app.post('/api/modflow/run', async (req: Request, res: Response) => {
  if (dbConfigured && !requireAuth(req, res)) return;
  const payload = req.body;
  if (!payload || typeof payload !== 'object') { res.status(400).json({ status: 'error', engine: 'numpy-preview', message: 'Invalid model payload.', elapsedMs: 0, warnings: [] }); return; }
  try {
    const { stdout, stderr } = await runPython(['--input', '-'], JSON.stringify(payload));
    if (stderr.trim()) console.warn('[modflow]', stderr.trim().slice(0, 2000));
    const result = JSON.parse(stdout);
    // Basic shape validation
    if (!result || (result.status !== 'ok' && result.status !== 'error')) { res.status(502).json({ status: 'error', engine: 'numpy-preview', message: 'Model runner returned an invalid response.', elapsedMs: 0, warnings: [] }); return; }
    if (result.status === 'ok' && result.engine !== 'numpy-preview' && result.engine !== 'modflow6') { res.status(502).json({ status: 'error', engine: 'numpy-preview', message: 'Model runner returned an unknown engine.', elapsedMs: 0, warnings: [] }); return; }
    res.status(result?.status === 'error' ? 422 : 200).json(result);
  } catch (error) {
    res.status(500).json({ status: 'error', engine: 'numpy-preview', message: error instanceof Error ? error.message : 'Python groundwater model failed.', elapsedMs: 0, warnings: [] });
  }
});

// Serve built frontend
const distDir = path.resolve(SERVER_DIR, '../dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req: Request, res: Response, next) => { if (req.path.startsWith('/api')) { next(); return; } res.sendFile(path.join(distDir, 'index.html')); });
}

app.listen(PORT, () => {
  console.log(`[api] listening on http://localhost:${PORT}`);
  if (!dbConfigured) console.warn('[api] DATABASE_URL not set — DB-backed auth/project storage disabled.');
  if (dbConfigured && !process.env.CORS_ORIGIN) console.warn('[api] CORS_ORIGIN not set — browser origins are unrestricted.');
});
