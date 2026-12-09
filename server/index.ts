import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dbConfigured, pool } from './db.ts';
import { isValidLatLng, polygonAreaM2 } from '../src/lib/geo.ts';
import type {
  GeoPolygon,
  GroundwaterMeasurement,
  LatLng,
  MonitoringWell,
  RechargeSite,
} from '../src/types.ts';

const app = express();
const PORT = Number(process.env.PORT ?? 3001);
const API_KEY = process.env.API_KEY?.trim() ?? '';

function secureEquals(provided: string, expected: string): boolean {
  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);
  return (
    providedBuffer.length === expectedBuffer.length &&
    timingSafeEqual(providedBuffer, expectedBuffer)
  );
}

app.disable('x-powered-by');
app.use(express.json({ limit: '5mb' }));
app.use((req: Request, res: Response, next) => {
  res.setHeader('Access-Control-Allow-Origin', process.env.CORS_ORIGIN ?? '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-API-Key');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});
app.use('/api', (req: Request, res: Response, next) => {
  if (!API_KEY || req.path === '/health') {
    next();
    return;
  }
  const bearer = req.header('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
  const provided = req.header('x-api-key') ?? bearer ?? '';
  if (!secureEquals(provided, API_KEY)) {
    res.setHeader('WWW-Authenticate', 'Bearer');
    res.status(401).json({ error: 'Unauthorized.' });
    return;
  }
  next();
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SERVER_DIR = path.dirname(fileURLToPath(import.meta.url));
const MODFLOW_SCRIPT = path.resolve(SERVER_DIR, '../scripts/modflow_model.py');
const PYTHON_BIN = process.env.PYTHON_BIN ?? 'python3';

function runPython(args: string[], input?: string): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(MODFLOW_SCRIPT)) {
      reject(new Error(`Model runner not found at ${MODFLOW_SCRIPT}.`));
      return;
    }
    const child = spawn(PYTHON_BIN, [MODFLOW_SCRIPT, ...args], {
      cwd: path.resolve(SERVER_DIR, '..'),
      env: { ...process.env, PYTHONUNBUFFERED: '1' },
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const limit = 20 * 1024 * 1024;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill('SIGKILL');
      reject(new Error('Python model runner timed out after 90 seconds.'));
    }, 90_000);
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
      if (stdout.length > limit) child.kill('SIGKILL');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
      if (stderr.length > limit) child.kill('SIGKILL');
    });
    child.on('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code !== 0) {
        reject(new Error(stderr.trim() || `Python model runner exited with code ${code}.`));
        return;
      }
      resolve({ stdout, stderr });
    });
    if (input !== undefined) {
      child.stdin.write(input);
    }
    child.stdin.end();
  });
}

function offlineModelStatus(message: string) {
  return {
    pythonAvailable: false,
    pythonVersion: null,
    numpyAvailable: false,
    scipyAvailable: false,
    flopyAvailable: false,
    modflow6Available: false,
    engineNotes: [message],
    checkedAt: new Date().toISOString(),
  };
}
const asUuid = (value: unknown): string => (typeof value === 'string' && UUID_RE.test(value) ? value : randomUUID());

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
  } catch {
    return null;
  }
}

function mapSite(row: any, wellRows: any[]): RechargeSite {
  const wells: MonitoringWell[] = wellRows.map((well) => {
    const location: LatLng = { lat: Number(well.lat), lng: Number(well.lng) };
    const measurements: GroundwaterMeasurement[] = Array.isArray(well.measurements)
      ? well.measurements.map((m: any) => ({
          id: m.id,
          date: m.date,
          waterLevel: Number(m.waterLevel),
          season: m.season,
        }))
      : [];
    return {
      id: well.id,
      name: well.name,
      location,
      depth: well.depth_m === null ? undefined : Number(well.depth_m),
      measurements,
    };
  });

  return {
    id: row.id,
    name: row.name,
    structureLocation:
      row.lat === null || row.lng === null
        ? null
        : { lat: Number(row.lat), lng: Number(row.lng) },
    influencePolygon: parsePolygon(row.polygon),
    wells,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

async function fetchSite(id: string): Promise<RechargeSite | null> {
  if (!pool) return null;
  const siteResult = await pool.query(
    `SELECT id, name,
            ST_Y(structure_location) AS lat,
            ST_X(structure_location) AS lng,
            ST_AsGeoJSON(influence_polygon) AS polygon,
            created_at, updated_at
       FROM recharge_sites
      WHERE id = $1`,
    [id]
  );
  if (siteResult.rowCount === 0) return null;

  const wellsResult = await pool.query(
    `SELECT w.id, w.name,
            ST_Y(w.location) AS lat,
            ST_X(w.location) AS lng,
            w.depth_m,
            COALESCE(
              json_agg(
                json_build_object(
                  'id', m.id,
                  'date', to_char(m.measured_on, 'YYYY-MM-DD'),
                  'waterLevel', m.water_level_m,
                  'season', m.season
                )
                ORDER BY m.measured_on
              ) FILTER (WHERE m.id IS NOT NULL),
              '[]'::json
            ) AS measurements
       FROM monitoring_wells w
       LEFT JOIN groundwater_measurements m ON m.well_id = w.id
      WHERE w.site_id = $1
      GROUP BY w.id, w.name, w.location, w.depth_m
      ORDER BY w.name`,
    [id]
  );

  return mapSite(siteResult.rows[0], wellsResult.rows);
}

function validateSitePayload(value: unknown): string | null {
  if (!value || typeof value !== 'object') return 'Invalid site payload.';
  const site = value as Partial<RechargeSite>;
  if (typeof site.name !== 'string' || site.name.trim().length > 200) {
    return 'Site name must be a string of 200 characters or fewer.';
  }
  if (site.structureLocation && !isValidLatLng(site.structureLocation)) {
    return 'Structure location is invalid.';
  }
  if (site.influencePolygon) {
    if (site.influencePolygon.type !== 'Polygon' || polygonAreaM2(site.influencePolygon) === null) {
      return 'Influence polygon is invalid, self-intersecting, or out of bounds.';
    }
  }
  if (site.wells !== undefined && !Array.isArray(site.wells)) return 'Wells must be an array.';
  if ((site.wells?.length ?? 0) > 500) return 'A site cannot contain more than 500 wells.';

  let measurementCount = 0;
  for (const well of site.wells ?? []) {
    if (!well || typeof well !== 'object') return 'Invalid well payload.';
    if (typeof well.name !== 'string' || well.name.trim().length > 200) {
      return 'Well name must be a string of 200 characters or fewer.';
    }
    if (well.location && !isValidLatLng(well.location)) return 'A well location is invalid.';
    if (well.depth !== undefined && well.depth !== null && (!Number.isFinite(well.depth) || well.depth < 0)) {
      return 'Well depth must be a non-negative number.';
    }
    if (well.measurements !== undefined && !Array.isArray(well.measurements)) {
      return 'Well measurements must be an array.';
    }
    measurementCount += well.measurements?.length ?? 0;
    if (measurementCount > 50_000) return 'A site cannot contain more than 50,000 measurements.';
    for (const measurement of well.measurements ?? []) {
      if (!measurement || typeof measurement !== 'object') return 'Invalid measurement payload.';
      if (typeof measurement.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(measurement.date)) {
        return 'Measurement dates must use YYYY-MM-DD.';
      }
      if (!Number.isFinite(measurement.waterLevel)) return 'Measurement water level must be a finite number.';
      if (!['pre', 'post', 'other'].includes(measurement.season ?? 'other')) {
        return 'Measurement season must be pre, post, or other.';
      }
    }
  }
  return null;
}

function requireDb(res: Response): boolean {
  if (!pool) {
    res.status(503).json({
      error:
        'PostGIS is not configured. Set DATABASE_URL and run db/schema.sql to enable spatial persistence.',
    });
    return false;
  }
  return true;
}

app.get('/api/health', async (_req: Request, res: Response) => {
  let spatial = false;
  if (pool) {
    try {
      const result = await pool.query('SELECT postgis_version() AS version');
      spatial = Boolean(result.rows[0]?.version);
    } catch {
      spatial = false;
    }
  }
  res.json({ status: 'ok', dbConfigured, postgis: spatial });
});

app.get('/api/sites/latest', async (_req: Request, res: Response) => {
  if (!requireDb(res)) return;
  try {
    const result = await pool!.query(
      'SELECT id FROM recharge_sites ORDER BY updated_at DESC LIMIT 1'
    );
    if (result.rowCount === 0) {
      res.json({ site: null });
      return;
    }
    const site = await fetchSite(result.rows[0].id);
    res.json({ site });
  } catch (error) {
    console.error('[api] latest site failed', error);
    res.status(500).json({ error: 'Failed to load site.' });
  }
});

app.get('/api/sites/:id', async (req: Request, res: Response) => {
  if (!requireDb(res)) return;
  if (!UUID_RE.test(req.params.id)) {
    res.status(400).json({ error: 'Invalid site id.' });
    return;
  }
  try {
    const site = await fetchSite(req.params.id);
    if (!site) {
      res.status(404).json({ error: 'Site not found.' });
      return;
    }
    res.json({ site });
  } catch (error) {
    console.error('[api] get site failed', error);
    res.status(500).json({ error: 'Failed to load site.' });
  }
});

app.put('/api/sites/:id', async (req: Request, res: Response) => {
  if (!requireDb(res)) return;
  const id = req.params.id;
  if (!UUID_RE.test(id)) {
    res.status(400).json({ error: 'Invalid site id.' });
    return;
  }
  const payloadError = validateSitePayload(req.body);
  if (payloadError) {
    res.status(400).json({ error: payloadError });
    return;
  }
  const site = req.body as RechargeSite;

  const client = await pool!.connect();
  try {
    await client.query('BEGIN');
    const polygonJson = site.influencePolygon ? JSON.stringify(site.influencePolygon) : null;
    const lat = site.structureLocation?.lat ?? null;
    const lng = site.structureLocation?.lng ?? null;

    await client.query(
      `INSERT INTO recharge_sites
         (id, name, structure_location, influence_polygon, influence_area_m2, updated_at)
       VALUES (
         $1,
         $2,
         CASE WHEN $3::double precision IS NULL OR $4::double precision IS NULL
              THEN NULL
              ELSE ST_SetSRID(ST_MakePoint($4, $3), 4326) END,
         CASE WHEN $5::text IS NULL
              THEN NULL
              ELSE ST_SetSRID(ST_GeomFromGeoJSON($5::text), 4326) END,
         CASE WHEN $5::text IS NULL
              THEN NULL
              ELSE ST_Area(ST_SetSRID(ST_GeomFromGeoJSON($5::text), 4326)::geography) END,
         now()
       )
       ON CONFLICT (id) DO UPDATE SET
         name = EXCLUDED.name,
         structure_location = EXCLUDED.structure_location,
         influence_polygon = EXCLUDED.influence_polygon,
         influence_area_m2 = EXCLUDED.influence_area_m2,
         updated_at = now()`,
      [id, site.name || 'Untitled Recharge Site', lat, lng, polygonJson]
    );

    await client.query('DELETE FROM monitoring_wells WHERE site_id = $1', [id]);

    for (const well of site.wells ?? []) {
      const wellId = asUuid(well.id);
      const wellLat = well.location?.lat ?? null;
      const wellLng = well.location?.lng ?? null;
      await client.query(
        `INSERT INTO monitoring_wells (id, site_id, name, location, depth_m)
         VALUES (
           $1, $2, $3,
           CASE WHEN $5::double precision IS NULL OR $6::double precision IS NULL
                THEN NULL
                ELSE ST_SetSRID(ST_MakePoint($6, $5), 4326) END,
           $4
         )`,
        [wellId, id, well.name || 'Monitoring Well', well.depth ?? null, wellLat, wellLng]
      );

      for (const measurement of well.measurements ?? []) {
        await client.query(
          `INSERT INTO groundwater_measurements (id, well_id, measured_on, water_level_m, season)
           VALUES ($1, $2, $3, $4, $5)`,
          [
            asUuid(measurement.id),
            wellId,
            measurement.date,
            measurement.waterLevel,
            measurement.season ?? 'other',
          ]
        );
      }
    }

    await client.query('COMMIT');
    const saved = await fetchSite(id);
    res.json({ site: saved });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('[api] save site failed', error);
    res.status(500).json({ error: 'Failed to save site.' });
  } finally {
    client.release();
  }
});

app.delete('/api/sites/:id', async (req: Request, res: Response) => {
  if (!requireDb(res)) return;
  if (!UUID_RE.test(req.params.id)) {
    res.status(400).json({ error: 'Invalid site id.' });
    return;
  }
  try {
    await pool!.query('DELETE FROM recharge_sites WHERE id = $1', [req.params.id]);
    res.json({ ok: true });
  } catch (error) {
    console.error('[api] delete site failed', error);
    res.status(500).json({ error: 'Failed to delete site.' });
  }
});

app.get('/api/sites/:id/wells-in-area', async (req: Request, res: Response) => {
  if (!requireDb(res)) return;
  if (!UUID_RE.test(req.params.id)) {
    res.status(400).json({ error: 'Invalid site id.' });
    return;
  }
  try {
    const result = await pool!.query(
      'SELECT * FROM wells_in_influence_area WHERE site_id = $1 ORDER BY well_name',
      [req.params.id]
    );
    res.json({ wells: result.rows });
  } catch (error) {
    console.error('[api] wells-in-area failed', error);
    res.status(500).json({ error: 'Spatial query failed.' });
  }
});

app.get('/api/sites/:id/geojson', async (req: Request, res: Response) => {
  if (!requireDb(res)) return;
  if (!UUID_RE.test(req.params.id)) {
    res.status(400).json({ error: 'Invalid site id.' });
    return;
  }
  try {
    const site = await fetchSite(req.params.id);
    if (!site) {
      res.status(404).json({ error: 'Site not found.' });
      return;
    }
    const features: any[] = [];
    if (site.influencePolygon) {
      features.push({
        type: 'Feature',
        properties: { kind: 'recharge-influence', siteId: site.id, name: site.name },
        geometry: site.influencePolygon,
      });
    }
    if (site.structureLocation) {
      features.push({
        type: 'Feature',
        properties: { kind: 'recharge-structure', siteId: site.id, name: site.name },
        geometry: {
          type: 'Point',
          coordinates: [site.structureLocation.lng, site.structureLocation.lat],
        },
      });
    }
    site.wells.forEach((well) => {
      features.push({
        type: 'Feature',
        properties: {
          kind: 'monitoring-well',
          wellId: well.id,
          name: well.name,
          depth: well.depth ?? null,
          measurements: well.measurements,
        },
        geometry: { type: 'Point', coordinates: [well.location.lng, well.location.lat] },
      });
    });
    res.json({ type: 'FeatureCollection', features });
  } catch (error) {
    console.error('[api] geojson failed', error);
    res.status(500).json({ error: 'Failed to build GeoJSON.' });
  }
});

app.get('/api/modflow/status', async (_req: Request, res: Response) => {
  try {
    const { stdout } = await runPython(['--status']);
    const payload = JSON.parse(stdout);
    res.json(payload);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Python model runner unavailable.';
    console.error('[api] modflow status failed', error);
    res.json(offlineModelStatus(message));
  }
});

function modflowResultError(result: any): string | null {
  if (!result || typeof result !== 'object') return 'Model runner returned an invalid response.';
  if (result.status !== 'ok' && result.status !== 'error') return 'Model runner returned an unknown status.';
  if (result.status === 'error') return null;
  if (result.engine !== 'numpy-preview' && result.engine !== 'modflow6') {
    return 'Model runner returned an unknown engine.';
  }
  if (!Array.isArray(result.heads) || result.heads.length === 0) return 'Model runner returned no heads.';
  if (result.heads.length > 200 || result.heads.some((row: unknown) => !Array.isArray(row) || row.length > 200)) {
    return 'Model runner returned an oversized head grid.';
  }
  if (result.heads.some((row: unknown[]) => row.some((value) => !Number.isFinite(Number(value))))) {
    return 'Model runner returned non-finite heads.';
  }
  if (!Array.isArray(result.timeseries) || result.timeseries.length === 0) {
    return 'Model runner returned no observation timeseries.';
  }
  if (result.timeseries.length > 5000) return 'Model runner returned an oversized timeseries.';
  if (result.timeseries.some((point: any) => !Number.isFinite(Number(point?.head)))) {
    return 'Model runner returned non-finite timeseries values.';
  }
  const summary = result.summary;
  const requiredSummary = [
    'initialHeadM',
    'minHeadM',
    'maxHeadM',
    'finalObservationHeadM',
    'maxDrawdownM',
    'rechargeVolumeM3',
    'pumpingVolumeM3',
  ];
  if (!summary || requiredSummary.some((key) => !Number.isFinite(Number(summary[key])))) {
    return 'Model runner returned an incomplete summary.';
  }
  return null;
}

app.post('/api/modflow/run', async (req: Request, res: Response) => {
  const payload = req.body;
  if (!payload || typeof payload !== 'object') {
    res.status(400).json({
      status: 'error',
      engine: 'numpy-preview',
      message: 'Invalid model payload.',
      elapsedMs: 0,
      warnings: [],
    });
    return;
  }
  try {
    const { stdout, stderr } = await runPython(['--input', '-'], JSON.stringify(payload));
    if (stderr.trim()) {
      console.warn('[modflow]', stderr.trim().slice(0, 2000));
    }
    const result = JSON.parse(stdout);
    const validationError = modflowResultError(result);
    if (validationError) {
      res.status(502).json({
        status: 'error',
        engine: 'numpy-preview',
        message: validationError,
        elapsedMs: 0,
        warnings: [],
      });
      return;
    }
    res.status(result?.status === 'error' ? 422 : 200).json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Python groundwater model failed.';
    console.error('[api] modflow run failed', error);
    res.status(500).json({
      status: 'error',
      engine: 'numpy-preview',
      message,
      elapsedMs: 0,
      warnings: [],
    });
  }
});

// Serve the built frontend when available (production).
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, '../dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req: Request, res: Response, next) => {
    if (req.path.startsWith('/api')) {
      next();
      return;
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`[api] Groundwater GIS API listening on http://localhost:${PORT}`);
  if (!dbConfigured) {
    console.warn('[api] DATABASE_URL not set — spatial persistence disabled (localStorage fallback).');
  }
  if (!API_KEY) {
    console.warn('[api] API_KEY not set — API authentication disabled. Set API_KEY before exposing this server.');
  }
  if (!process.env.CORS_ORIGIN) {
    console.warn('[api] CORS_ORIGIN not set — browser origins are unrestricted. Set CORS_ORIGIN in production.');
  }
});
