# Deployment Guide

**Product:** Point Source Recharge Calculator (Waterloo Scale)  
**Last updated:** 2026-12-09

## 1. Architecture

- Frontend: Vite + React 19 + TypeScript + Tailwind CSS v4.
- Optional API: Express server in `server/index.ts`.
- Optional database: PostgreSQL with PostGIS (`db/schema.sql`).
- Optional numerical bridge: local Python process via `scripts/modflow_model.py`.
- Default persistence: browser `localStorage` for each module.

## 2. Local development

```bash
npm install
npm run dev
```

Default frontend: `http://localhost:3000`.

Optional API:

```bash
DATABASE_URL=postgres://user:password@localhost:5432/waterloo \
PGSSL=false \
npm run server
```

Vite proxies `/api` to `http://localhost:3001`.

## 3. Environment variables

See `.env.example` for the current set. Expected variables include:

| Variable | Purpose | Required |
|---|---|---|
| `DATABASE_URL` | PostgreSQL/PostGIS connection | Only for API/database features |
| `PGSSL` | Enable SSL for PostgreSQL | Depends on host |
| `PG_POOL_MAX` | PostgreSQL pool size | Optional |
| `PORT` | API port (default 3001) | Optional |
| `CORS_ORIGIN` | Restrict CORS | Recommended in production |
| `SESSION_COOKIE_NAME` | HttpOnly session cookie name (default `wr_session`) | Optional |
| `SESSION_DAYS` | Session lifetime in days (default 14) | Optional |
| `SECURE_COOKIES` | Set `true` behind HTTPS | Required in production |

Authentication uses HttpOnly cookie sessions. There is no browser-embedded API key. User roles and project membership are enforced by the API; admin bootstrap, password reset, email verification, and rate limiting remain product/security decisions.

Never commit real credentials or `.env` values.

## 4. Database

```bash
npm run db:init
```

`db/schema.sql` creates PostGIS extension and tables for recharge sites, monitoring wells, and groundwater measurements.

Current limitations:

- optional shared API key only; no user accounts or role-based authorization;
- no user/tenant/project isolation;
- no migration framework;
- no automatic backup;
- full-replace site updates;
- CORS defaults may be permissive;
- no audit log;
- no rate limiting.

Do not expose the API publicly until role-based authorization, tenant isolation, backups, and rate limiting are implemented.

## 5. Production build

```bash
npm run lint
npm test
npm run build
npm run preview
```

Deploy the generated `dist/` directory to a static host if only frontend features are used.

If using the API, the Express server can serve the built frontend and API endpoints, but review `server/index.ts` for static-path assumptions and security headers before deployment.

### Container deployment (Render / Railway / Fly.io)

`Dockerfile` deploys the frontend and model API as one service:

- builds `dist/` with `npm run lint`, `npm test`, and `npm run build`;
- installs Python, NumPy, SciPy, FloPy, and the `mf6` executable;
- runs `npm run benchmark:modflow` during image build and fails the build if the real MODFLOW 6 benchmark does not pass;
- starts Express with `npm start`, serving both `/` and `/api` on `PORT` (default `3001`).

Platform files are included: `render.yaml`, `railway.json`, and `fly.toml`. The Render blueprint uses the free web-service plan; free services sleep after 15 idle minutes and wake in about a minute. Set `CORS_ORIGIN` to the deployed HTTPS origin after the first deploy. No `VITE_API_URL` is needed because the browser calls same-origin `/api`.

Verify locally before pushing:

```bash
docker build -t point-source-recharge-calculator .
docker run --rm -p 3001:3001 point-source-recharge-calculator
curl http://localhost:3001/api/modflow/status
```

The status response must show `pythonAvailable`, `numpyAvailable`, `scipyAvailable`, `flopyAvailable`, `modflow6Available`, and `benchmarkPassed` as `true`.

For Fly.io, edit `app` in `fly.toml`, then run `fly deploy`. For Render, create a Blueprint from `render.yaml`. For Railway, create a service from the repository and use the included `railway.json`.

This deployment intentionally omits PostGIS/auth. Before exposing `/api/modflow/run` to untrusted users, add rate limiting/queuing; the current runner has a 90-second timeout but no public request queue.

## 6. MODFLOW bridge

The API can invoke `scripts/modflow_model.py`.

Requirements:

```bash
python3 -m pip install -r scripts/requirements-modflow.txt
```

MODFLOW 6 executable must be available for actual MODFLOW runs. Without it, the script may fall back to a NumPy/SciPy preview solver.

Operational rules:

- show `NOT CONFIGURED`, `PREVIEW`, or `MODFLOW 6` clearly in the UI;
- never label preview results as calibrated MODFLOW 6;
- record engine version, executable path, run time, convergence, and mass balance;
- enforce resource limits and a queue before exposing to multiple users.

## 7. Persistence and backup

Browser `localStorage` is not a production backup. For professional use:

- export project data regularly;
- maintain versioned backups;
- store approved project files in a controlled document system;
- record data provenance and reviewer approval.

If the PostGIS API is used, schedule tested database backups and restoration drills.

## 8. Security checklist before public deployment

- [ ] Complete admin bootstrap, password reset, email verification, CSRF, and rate limiting for the session-auth model.
- [ ] Add project/tenant isolation.
- [ ] Restrict CORS to trusted origins.
- [ ] Add rate limiting; request-size limit is currently 5 MB.
- [ ] Validate and sanitize all import files (server validates site/well/measurement payloads; browser import files still need a complete review).
- [x] Add basic security headers and disable `x-powered-by`.
- [ ] Review file upload and GeoJSON/Excel parsing limits.
- [ ] Add audit logging.
- [ ] Move secrets to a managed secret store.
- [ ] Add HTTPS/TLS termination.
- [ ] Add dependency vulnerability scanning.
- [ ] Add backup and restore tests.

## 9. Scientific release checklist

- [ ] Verify every CGWB/reference value in `CGWB_REFERENCE_REGISTER.md`.
- [ ] Review `METHODOLOGY_AND_FORMULAS.md`.
- [ ] Confirm user-facing terminology does not over-claim recharge.
- [ ] Confirm demonstration data is excluded from reports.
- [ ] Have a qualified hydrogeologist approve release.
- [ ] Record reviewer name and date in `HYDROGEOLOGIST_REVIEW_REQUIRED.md`.

## 10. Rollback

- Keep the previous `dist/` build artifact.
- Keep database migration/backup snapshots.
- Record the deployed commit hash.
- Do not overwrite the only copy of project data during deployment.
