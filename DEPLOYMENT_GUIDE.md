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
| `API_KEY` | Require `X-API-Key` or bearer token on `/api/*` | Strongly recommended |
| `VITE_API_KEY` | Browser build credential matching `API_KEY` | Required when `API_KEY` is set |

`VITE_API_KEY` is embedded in browser JavaScript. It is only a stopgap for trusted/internal deployments; it is not user authentication or per-project authorization.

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

- [ ] Add user authentication and role-based authorization (shared `API_KEY` is only a stopgap).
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
