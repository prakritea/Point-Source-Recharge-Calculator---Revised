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
| API integration tests | PARTIAL | Manual smoke test: `/api/health` 200, unauthenticated `/api/sites/latest` 401, authenticated request 503 without database as expected |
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

- `Hr = Net rise × Apportionment / 100`
- `Q = Sy × Hr × A`
- litres and million-litres conversion
- expected result for `Sy=0.0032`, `Net rise=5`, `Apportionment=78`, `Area=282600`
- rejection of:
  - `Sy = 0`
  - `Sy > 1`
  - negative net rise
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

Started the API with `API_KEY=test-secret` and no `DATABASE_URL`:

- `GET /api/health` → `200`
- `GET /api/sites/latest` without a key → `401`
- `GET /api/sites/latest` with `X-API-Key: test-secret` → `503` (database not configured, as expected)

This confirms the shared-key guard works but does not prove user/role/project isolation.

## 5. What the tests do not prove

- that formation reference values are correct or CGWB-approved;
- that apportionment assumptions are scientifically valid;
- that an influence area is hydrogeologically appropriate;
- that monitoring/rainfall correlations imply causation;
- that project totals avoid double-counting;
- that MODFLOW results are calibrated or converged;
- that browser persistence is reliable or secure;
- that the system is multi-user or project-isolated.

## 6. Remaining recommended tests

1. Unit tests for monitoring datum conversion, seasonal aggregation, IQR outliers, and lag correlation.
2. Unit tests for rainfall aggregation precedence and duplicate handling.
3. Remaining GIS geometry tests: invalid coordinates, empty geometry, holes/multi-ring polygons, CRS provenance.
4. Project geometric overlap/double-count tests once structures carry spatial geometry.
5. Component tests for empty-state and demonstration-data warnings.
6. API tests for optional PostGIS CRUD, `API_KEY` enforcement, CORS behavior, and future user/project isolation.
7. MODFLOW bridge tests for unavailable runtime, preview mode, invalid input, non-finite output rejection, and timeout.
8. Accessibility checks for the calculator and workspaces.
9. Visual regression of the result card and data-entry states.
10. End-to-end project lifecycle test with explicit empty start and no synthetic auto-load.

## 7. Test data policy

Test fixtures must be clearly synthetic and must not be copied into operational storage. Demonstration data loaded in the UI is labelled `DEMONSTRATION` and excluded from automatic persistence.

## 8. Verdict

Arithmetic and build integrity pass. Production readiness is **not** established: scientific review, additional tests, data provenance, and project isolation remain outstanding.
