# Waterloo Scale — Point Source Recharge Calculator

A Vite + React application for screening the groundwater storage change associated with local artificial-recharge structures such as recharge shafts, check dams, percolation tanks, and recharge pits.

## Interpretation

The calculator computes:

```text
Q = Sy × Hr × A
Hr = net groundwater-level rise × apportionment / 100
```

`Q` is an indicative groundwater storage change under the entered assumptions. It is not measured recharge, a calibrated model result, or proof that a structure caused the observed water-level change. Scientific assumptions require hydrogeological review before operational or regulatory use.

## Quick start

```bash
npm install
npm run dev
```

The frontend runs at `http://localhost:3000`.

Optional PostGIS/API and model bridge:

```bash
cp .env.example .env
npm run db:init
npm run server
```

See `.env.example` for `DATABASE_URL`, session-auth settings (`SESSION_COOKIE_NAME`, `SESSION_DAYS`, `SECURE_COOKIES`), `CORS_ORIGIN`, and MODFLOW settings.

## Commands

```bash
npm test              # arithmetic/unit tests (includes CRS assertions)
npm run lint          # TypeScript check
npm run build         # production build
npm run test:auth-db  # disposable-DB auth/project end-to-end check
npm run benchmark:modflow # records NOT RUN until FloPy + modflow6 exist
npm run server        # optional Express/PostGIS + MODFLOW bridge
```

## Documentation

- `ENGINEERING_AUDIT.md` — audit findings, status, remediation log
- `METHODOLOGY_AND_FORMULAS.md` — formula interpretation and assumptions
- `DATA_DICTIONARY.md` — data model, storage keys, missing fields
- `CGWB_REFERENCE_REGISTER.md` — reference values requiring source verification
- `TEST_REPORT.md` — test coverage and remaining gaps
- `DEPLOYMENT_GUIDE.md` — deployment, security, and backup checklist
- `Dockerfile`, `render.yaml`, `railway.json`, `fly.toml` — one-service container deployment with the MODFLOW bridge
- `HYDROGEOLOGIST_REVIEW_REQUIRED.md` — pending scientific sign-off
- `docs/FINAL_VALIDATION_STATUS.md` — seven-item evidence matrix
- `docs/CRS_PROVENANCE.md` — declared coordinate provenance rules
- `docs/templates/FINAL_VALIDATION_DEPENDENCIES.md` — completion prerequisites
- `docs/templates/HYDROGEOLOGICAL_SIGN_OFF.md` — sign-off record template

## Production status

Not production-ready. **Overall status: PENDING HYDROGEOLOGICAL VALIDATION.** Key remaining items include hydrogeological sign-off, verified CGWB/reference sources, measured rainfall-event data, PostGIS spatial testing, an approved overlap-to-volume rule, CRS provenance approval, and a passed MODFLOW 6 benchmark. Authentication and project isolation passed a 34/34 non-spatial end-to-end check on a disposable local database (including migration 003 against a stand-in table); spatial site persistence remains untested because PostGIS is unavailable.

## Modules added — 2026-12-10

| Module | Location | Status |
|---|---|---|
| Rainfall-event validation + report | `Event Validation` tab; `src/lib/rainfallEvent.ts`; `src/components/RainfallEventValidation.tsx` | Implemented; arithmetic tested; field validation PENDING |
| Hydrograph comparison (nearby/control + rainfall/pumping) | `Hydrograph` tab; `src/lib/hydrograph.ts`; `src/components/HydrographComparison.tsx` | Implemented; arithmetic tested; causation PENDING |
| Combined/overlap area metrics + hydrogeologist review record | `src/lib/project.ts`; `ProjectWorkspace.tsx` | Detection implemented; volumes never auto-adjusted; overlap rule PENDING |
| Pre-populated CGWB verification worksheet | `docs/templates/cgwb_verification_worksheet.csv` | Prepared; **all values UNVERIFIED** |
| MODFLOW benchmark evidence | `scripts/modflow-benchmark.mjs`; `scripts/backups/modflow_benchmark_evidence.json` | **NOT RUN** (FloPy/modflow6 absent) |

## Modules added — 2026-12-11

| Module | Location | Status |
|---|---|---|
| CRS provenance record + editor | `src/types.ts`; `src/components/CrsProvenanceEditor.tsx`; `db/migrations/003_crs_provenance.sql` | Implemented; approval PENDING; PostGIS persistence NOT TESTED |
| Overlap rule record | `overlapRule`/`overlapRuleStatus` in project review | Implemented; volumes never auto-adjusted; rule PENDING |
| Rainfall record source + approval | `eventRecordSource`/`dataApprovalStatus` in event module | Implemented; no real event validated |
| Auth/DB end-to-end check | `scripts/auth-db-e2e.mjs` | 34/34 non-spatial checks passed |
| Final validation matrix | `docs/FINAL_VALIDATION_STATUS.md` | Seven items documented with evidence |

See `START-HERE.md` and the module docs under `docs/` for scope and limitations.
