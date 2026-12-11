# Test Report

**Product:** Point Source Recharge Calculator (Waterloo Scale)  
**Date:** 2026-12-11  
**Environment:** local macOS workspace; Node v22.21.1; Vite 6; TypeScript 5.8; local PostgreSQL 14.23 (no PostGIS)

## 1. Commands executed

```bash
npm test
npm run lint
npm run build
node scripts/auth-db-e2e.mjs
node scripts/modflow-benchmark.mjs
```

## 2. Results

| Command | Result | Notes |
|---|---|---|
| `npm test` | PASS | `recharge, geometry, project, monitoring, rainfall-event, hydrograph, and CRS tests passed` |
| `npm run lint` | PASS | `tsc --noEmit` completed with no errors |
| `npm run build` | PASS | Vite production build completed |
| `node scripts/auth-db-e2e.mjs` | PASS | 34/34 checks on a disposable local database; non-spatial only (includes migration 003 stand-in) |
| `node scripts/modflow-benchmark.mjs` | NOT RUN | Exit 2; FloPy and `modflow6` absent; evidence recorded |
| Browser end-to-end tests | NOT RUN | No Playwright/Cypress suite configured |
| PostGIS spatial persistence | NOT TESTED | PostGIS unavailable; migration 001 cannot complete |

Build output observed:

- `dist/index.html`
- `dist/assets/index-*.css`
- `dist/assets/index-*.js`
- `dist/assets/xlsx-*.js`
- Vite warning: main and xlsx chunks exceed 500 kB after minification.

## 3. Automated test coverage added

File: `scripts/recharge.test.ts`  
Runner: `tsx`  
Script: `npm test`

Covered:

- `Hr = Δh × assumed contribution / 100`
- `Q = Sy × Hr × A`
- litres and million-litres conversion
- review example: `Sy=0.10`, `Δh=2 m`, contribution `25%`, area `10,000 m²` → `500 m³` / `500,000 L`
- decimal contribution retention: `25.5%` → `510 m³` (not silently reduced to `25%`)
- negative water-level change → negative storage change (decline), not zero recharge
- rejection of:
  - `Sy = 0`
  - `Sy > 1`
  - apportionment > 100
  - area = 0
- behaviour at the legacy `49,514,571 m²` area value (it produces a much larger result; it is not silently substituted by `282600` in the pure calculation module)
- valid polygon acceptance and area calculation
- self-intersecting “bow-tie” polygon rejection
- rejection of self-intersecting polygons by `polygonAreaM2()`
- project aggregation total calculation
- duplicate structure-row warning
- fractional-count warning
- monitoring duplicate-date detection
- monitoring observation-gap detection over 90 days
- CRS provenance completeness/approval warnings and GeoJSON export
- rainfall-event record source and data approval status

## 4. API smoke test

`node scripts/auth-db-e2e.mjs` creates a disposable local PostgreSQL database,
applies the non-spatial auth schema, starts the API on a random port, and removes
the database afterwards. **34/34 checks passed**:

- health/database status and honest `postgis: false`;
- unauthenticated `/me` rejection, weak-password rejection;
- first-user admin bootstrap, duplicate email `409`, non-admin creation `403`;
- login success/failure, `/me`, logout and session revocation;
- project creation/listing and cross-user project isolation `403`;
- invalid project id `400`, missing authentication `401`;
- session and project persistence across API restart;
- audit events and user count;
- migration 003 applies and JSONB round-trips on a non-spatial stand-in table.

Evidence: `scripts/backups/auth_db_e2e_evidence.json` (no credentials or session
tokens). **Spatial site GET/PUT is NOT TESTED** because PostGIS is unavailable.

## 5. What the tests do not prove

- that formation reference values are correct or CGWB-approved;
- that apportionment assumptions are scientifically valid;
- that an influence area is hydrogeologically appropriate;
- that monitoring/rainfall correlations imply causation;
- that project totals avoid double-counting (project totals are explicitly marked provisional);
- that MODFLOW results are calibrated, benchmarked, or converged (Model Lab displays `Local setup required`);
- that browser persistence is reliable or secure;
- that PostGIS spatial persistence works in this environment;
- that any rainfall event is scientifically validated or any overlap rule is approved.

## 6. Remaining recommended tests

1. Unit tests for monitoring datum conversion, seasonal aggregation, IQR outliers, and lag correlation.
2. Unit tests for rainfall aggregation precedence and duplicate handling.
3. Remaining GIS geometry tests: invalid coordinates, empty geometry, holes/multi-ring polygons.
4. Project geometric overlap detection is implemented for structures with attached influence polygons (pairwise Turf intersection area) and covered by an automated test. Volumes are not auto-adjusted; the UI marks totals provisional until review. Remaining: how overlapping area should map to volume (hydrogeologist rule).
5. Component tests for empty-state and demonstration-data warnings.
6. PostGIS spatial CRUD tests (site GET/PUT and migration 001/003), plus CORS behavior and CSRF/rate-limit safeguards.
7. MODFLOW bridge tests for unavailable runtime, preview mode, invalid input, non-finite output rejection, and timeout.
8. Accessibility checks for the calculator and workspaces.
9. Visual regression of the result card and data-entry states.
10. End-to-end project lifecycle test with explicit empty start and no synthetic auto-load.

## 7. Test data policy

Test fixtures must be clearly synthetic and must not be copied into operational storage. Demonstration data loaded in the UI is labelled `DEMONSTRATION` and excluded from automatic persistence.

## 8. Verdict

Arithmetic and build integrity pass. Production readiness is **not** established: scientific review, additional tests, data provenance, and project isolation remain outstanding.

## 9. Phase 2–9 additions — 2026-12-10

New automated coverage in `scripts/recharge.test.ts`:

| Area | Assertions |
|---|---|
| Rainfall-event water balance | rainfall inflow (mm × m² × runoff), measured inflow, metered volume, net bore entry, theoretical acceptance, site/control rises, storage change, decline, missing meter, reversed meter, overflow-not-recorded, review status, report contents |
| Hydrograph comparison | pre/post averages, depth vs elevation rise, control-adjusted rise, rainfall/pumping window sums, missing control/event flags, CSV parsing |
| Project overlap metrics | combined mapped area, pairwise overlap area, potential double-count area, unmapped count |

Commands run after the additions:

```bash
npm run lint   # TypeScript typecheck — pass
npm test       # arithmetic/unit tests — pass
npm run build  # production build — pass
```

These tests verify arithmetic and parsing only. They do **not** validate hydrogeological assumptions, CGWB sources,
field data or MODFLOW. The MODFLOW 6 execution benchmark additionally ran and returned **NOT RUN** (exit code 2) because
FloPy and `modflow6` are absent; evidence is in `scripts/backups/modflow_benchmark_evidence.json`.

## 10. Final audit additions — 2026-12-11

| Area | Result |
|---|---|
| CRS provenance | Explicit fields, editor UI, GeoJSON export, JSONB migration; **approval pending**; spatial persistence NOT TESTED |
| Overlap rule record | `overlapRule` + `overlapRuleStatus` stored; volumes never auto-adjusted; **rule not approved** |
| Rainfall record source/approval | Source required for `ready_for_review`; pending/rejected approval flagged; **no real event validated** |
| Auth/DB end-to-end | 34/34 non-spatial checks passed; evidence stored |
| MODFLOW benchmark | NOT RUN; evidence stored |
| Hydrogeological sign-off | Dependencies and template defined; **no sign-off provided** |

Commands re-run after these changes:

```bash
npm run lint   # pass
npm test       # pass, including CRS assertions
npm run build  # pass
```

Full seven-item evidence matrix: `docs/FINAL_VALIDATION_STATUS.md`.
