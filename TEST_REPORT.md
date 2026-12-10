# Test Report

**Product:** Point Source Recharge Calculator (Waterloo Scale)  
**Date:** 2026-12-09  
**Environment:** local macOS workspace; Node/npm via `npm`; Vite 6; TypeScript 5.8

## 1. Commands executed

```bash
npm test
npm run lint
npm run build
```

## 2. Results

| Command | Result | Notes |
|---|---|---|
| `npm test` | PASS | `recharge, geometry, project, and monitoring tests passed` |
| `npm run lint` | PASS | `tsc --noEmit` completed with no errors |
| `npm run build` | PASS | Vite production build completed |
| Browser end-to-end tests | NOT RUN | No Playwright/Cypress suite configured |
| API integration tests | NOT RE-RUN | Session-auth/project API has not been re-smoked in this pass; prior shared-key smoke test is obsolete |
| MODFLOW/FloPy integration tests | NOT RUN | Runtime dependency not verified in this pass |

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

## 4. API smoke test

Not re-run after the session-auth/project-scoping rewrite. The earlier shared-key smoke test is obsolete. Until a new smoke test is recorded, user/role/project isolation remains **unverified**.

## 5. What the tests do not prove

- that formation reference values are correct or CGWB-approved;
- that apportionment assumptions are scientifically valid;
- that an influence area is hydrogeologically appropriate;
- that monitoring/rainfall correlations imply causation;
- that project totals avoid double-counting (project totals are explicitly marked provisional);
- that MODFLOW results are calibrated, benchmarked, or converged (Model Lab displays `Local setup required`);
- that browser persistence is reliable or secure;
- that the system is multi-user or project-isolated.

## 6. Remaining recommended tests

1. Unit tests for monitoring datum conversion, seasonal aggregation, IQR outliers, and lag correlation.
2. Unit tests for rainfall aggregation precedence and duplicate handling.
3. Remaining GIS geometry tests: invalid coordinates, empty geometry, holes/multi-ring polygons, CRS provenance.
4. Project geometric overlap detection is implemented for structures with attached influence polygons (pairwise Turf intersection area) and covered by an automated test. Volumes are not auto-adjusted; the UI marks totals provisional until review. Remaining: how overlapping area should map to volume (hydrogeologist rule).
5. Component tests for empty-state and demonstration-data warnings.
6. API tests for optional PostGIS CRUD, session authentication, role/project isolation, CORS behavior, and CSRF/rate-limit safeguards.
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
