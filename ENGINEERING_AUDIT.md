# Engineering Audit — Waterloo Scale Point Source Recharge Calculator

**Audit date:** 2026-12-09  
**Auditor:** automated code audit (repo inspection)  
**Repo:** `Point-Source-Recharge-Calculator-complete--main` (Vite + React 19 + TypeScript frontend; optional Express/PostGIS API; optional Python MODFLOW bridge)  
**Scope:** full repository static audit (frontend, backend, scripts, schema, persistence, calculations). No UI redesign performed. No formulas changed silently.

> **Status note:** Sections 1–8 preserve the pre-remediation audit findings and line references. Current remediation state is tracked in §10 Status summary and §11 Remediation log.

## 1. Executive summary (critical findings)

1. **Fabricated/sample data is auto-loaded into operational workspaces.** Monitoring and Rainfall workspaces initialize to synthetic datasets when no localStorage exists and immediately persist them (`src/components/MonitoringWorkspace.tsx:129-145`, `src/components/RainfallWorkspace.tsx:109-133`). Rainfall also auto-loads a synthetic groundwater dataset in-memory when no saved monitoring exists (`src/components/RainfallWorkspace.tsx:123-129`). Project and Scenario workspaces initialize to sample projects/scenarios (`src/components/ProjectWorkspace.tsx:47`, `src/components/ScenarioSimulator.tsx:53-55`). Sample generators exist in `src/lib/monitoring.ts:159-237`, `src/lib/rainfall.ts:128-194`, `src/lib/project.ts:126-164`, `src/lib/scenarios.ts:88-100`.
2. **Default calculator values are hardcoded sample values.** `src/App.tsx:40-43,167-171,290,368,514,683` hardcodes Sy=0.0032, net rise=5 m, apportionment=78%, area=282600 m² and labels them “Sample parameters loaded”.
3. **Reported “282,600 m² vs 49,514,571 m²” discrepancy (investigated).** No `49514571` value exists anywhere in source (repo-wide search). The only hardcoded `282600` values are calculator/scenario/aquifer defaults and the sample notice (`src/App.tsx:43,170,290,368,683`, `src/lib/scenarios.ts:65`, `src/lib/aquifer.ts:95,165`). The live calculator uses `areaInfluenceInput` state (`src/App.tsx:78-82,643-646`) and GIS can overwrite it with the drawn polygon area (`src/components/MappingWorkspace.tsx:121-123,346-349` -> `src/App.tsx:374-376` rounds to integer). **Conclusion:** the 49,514,571 m² figure is not produced by current source code; likely stale UI/build/browser state, a previously drawn polygon area, or an old deployment. The real defect is that sample defaults and GIS-overridden values can be confused with project data; this must be made explicit.
4. **Recharge equation is implemented consistently but terminology is over-claimed.** `Q = Sy * (netRise*apportionment/100) * area` is used in App, Mapping preview, Scenarios, Project totals and Aquifer/model helpers (`src/App.tsx:129-146`, `src/components/MappingWorkspace.tsx:396-403`, `src/lib/scenarios.ts:158-184`, `src/lib/project.ts:46-117` aggregates user-supplied per-structure values, not formula). The UI labels Q as “Point Source Recharge…” (`src/types.ts:451-453`, `src/App.tsx:412-413,669-685`) which implies attributable actual recharge; scientifically this is a storage-change/indicative recharge estimate under assumptions (see Stage 3 notes). Not independently validated.
5. **No project isolation / no authentication / no real backup-migration system.** Backend is optional Express API with no auth/CORS `*` default (`server/index.ts:22-31`), global “latest site” read (`server/index.ts:219-235`), full-replace PUT (`server/index.ts:302-337`), no user/tenant model (`db/schema.sql`). Frontend stores separate silos in localStorage under fixed keys (`src/lib/storage.ts:3`, `src/lib/monitoring.ts:9`, `src/lib/rainfall.ts:18`, `src/lib/project.ts:9`, `src/lib/scenarios.ts:3`, `src/lib/aquifer.ts:3`, `src/lib/modflow.ts:9`).
6. **MODFLOW integration is real as a local Python bridge but not a calibrated/validated numerical model workflow.** Backend spawns `scripts/modflow_model.py` (`server/index.ts:34-87,430-472`). Python runs MODFLOW 6 via FloPy only when flopy+modflow6 executable exist; otherwise falls back to a NumPy/SciPy linearized finite-difference preview solver. No mass-balance discrepancy/convergence metrics reported; preview explicitly warns “screening preview, not calibrated MODFLOW 6” (`scripts/modflow_model.py:2-10,215-331,333-469`).
7. **Monitoring/rainfall analysis has methodological defects.** Datum mixing (raw min/max/avg vs converted trend/seasonal), array-adjacent lag vs calendar lag inconsistency, no duplicate/outlier/observation-quality flags, silent storage failures, sample auto-persist, and rainfall cross-writes monitoring storage on import (`src/lib/monitoring.ts:296-476,499-532,725-733,1101-1106`, `src/lib/rainfall.ts:540-661,905-910,1026-1029`, `src/components/RainfallWorkspace.tsx:418-457`).
8. **GIS validation is partial.** Geodesic area uses Turf (`src/lib/geo.ts`); invalid rings and self-intersecting polygons are now rejected, and project structures may carry an optional influence polygon. CRS is documented as WGS 84 but not enforced/provenanced; only single-ring polygons are supported; GeoJSON import takes the first polygon and appends duplicate wells.
9. **Multi-structure totals can double-count.** Project totals still sum `count * rechargePerStructure`. Pairwise geometric overlap is now detected and flagged when structures carry influence polygons (`src/lib/project.ts`), but volumes are not auto-adjusted and the overlap-to-volume rule is unresolved. Standard structure capacities in sample/template are illustrative hardcoded values.
10. **No automated tests exist.** No test script/framework configured (`package.json` scripts: dev/build/lint only).

## 2. Architecture and module inventory

| Module | Files | Purpose | Persistence | Status (audit) |
|---|---|---|---|---|
| Calculator (main) | `src/App.tsx`, `src/components/CalculationDetails.tsx`, `src/components/ReferencePanel.tsx`, `src/components/FormationDropdown.tsx`, `src/types.ts` | CGWB-style recharge estimate from Sy/Hr/A | in-memory (defaults hardcoded) | Implemented; terminology needs review |
| GIS mapping | `src/components/MappingWorkspace.tsx`, `src/components/MapCanvas.tsx`, `src/lib/geo.ts`, `src/lib/csv.ts`, `src/lib/storage.ts` | Draw/import structure/influence/wells; compute polygon area; preview recharge | localStorage `gw-recharge-gis-site-v1` + optional API sync | Implemented; validation/provenance gaps |
| Multi-structure project | `src/components/ProjectWorkspace.tsx`, `src/lib/project.ts` | Aggregate structure entries/totals, Excel import/export | localStorage `gw-recharge-project-v1` | Implemented; double-count/sample-data risks |
| Monitoring | `src/components/MonitoringWorkspace.tsx`, `src/lib/monitoring.ts` | Water-level time series, trend/seasonal/before-after, Excel/CSV import/export | localStorage `gw-monitoring-dataset-v1` | Implemented; data-quality/method issues |
| Rainfall | `src/components/RainfallWorkspace.tsx`, `src/lib/rainfall.ts` | Rainfall aggregation/stats and rainfall-groundwater correlation | localStorage `gw-rainfall-dataset-v1` | Implemented; consistency/method issues |
| Scenario | `src/components/ScenarioSimulator.tsx`, `src/lib/scenarios.ts` | What-if comparison (calculator math) | localStorage `gw-scenario-set-v1` | Implemented (screening only) |
| Aquifer visualiser | `src/components/AquiferVisualizer.tsx`, `src/components/AquiferCrossSection.tsx`, `src/components/AquiferBlock3D.tsx`, `src/lib/aquifer.ts` | Conceptual layered aquifer visuals/storage estimates | localStorage `gw-aquifer-model-v1` | Conceptual/illustrative |
| Numerical model lab | `src/components/NumericalModelWorkspace.tsx`, `src/components/ModelLabWorkspace.tsx`, `src/lib/modflow.ts`, `server/index.ts`, `scripts/modflow_model.py` | Run transient model via Python bridge | config localStorage; no server-side model persistence | Partially operational (depends on local Python/MODFLOW) |
| Backend/API | `server/index.ts`, `server/db.ts`, `db/schema.sql` | Optional PostGIS site CRUD + MODFLOW bridge + static serving | PostgreSQL/PostGIS (optional) | Minimal, no auth/isolation |
| Build/config | `package.json`, `vite.config.ts`, `tsconfig.json`, `.env.example` | Build/dev config | n/a | No tests; lint=tsc only |

## 3. Data-source classification (numerical outputs / key values)

| Value / output | Classification | Source (file:line) | Notes |
|---|---|---|---|
| Sy default `0.0032` | Hardcoded sample default | `src/App.tsx:40,168` | Displayed as sample in notice; not project measurement |
| Net rise default `5` m | Hardcoded sample default | `src/App.tsx:41,169` | Sample only |
| Apportionment default `78%` | Hardcoded sample default | `src/App.tsx:42,170` | Sample assumption |
| Area default `282600` m² | Hardcoded sample default | `src/App.tsx:43,171,368,683` | Also appears in scenario/aquifer defaults |
| `Q = Sy*Hr*A` result | Dynamically calculated (from current inputs) | `src/App.tsx:129-146` | Depends on user inputs/defaults; not measured recharge |
| Hr (`netRise*apportionment/100`) | Dynamically calculated | `src/App.tsx:129-132`, `src/lib/scenarios.ts:158-160` | Derived assumption |
| Litres / ML | Dynamically calculated conversion | `src/App.tsx:138-149` | Unit conversion only |
| Formation specific-yield table values (0.16 etc.) | Hardcoded reference values (unverified in code) | `src/types.ts:14-108` | Labeled “CGWB Database” in UI; no citation metadata in code |
| GIS polygon area | Dynamically calculated (Turf geodesic) when polygon exists | `src/lib/geo.ts:33-39`, `src/components/MappingWorkspace.tsx:104-123` | Can fail silently to null on invalid geometry |
| GIS net rise from wells | Dynamically calculated from entered/imported measurements | `src/lib/geo.ts:100-117` | Averages all pre/post; no QC/weighting |
| Mapping recharge preview | Dynamically calculated | `src/components/MappingWorkspace.tsx:396-403` | Uses same formula; no independent validation |
| Project structure recharge totals | User-entered/imported values aggregated | `src/lib/project.ts:24-117,394-433` | Per-structure recharge is user-provided, not formula-derived |
| Sample project structures (10x120 etc.) | Fabricated sample data | `src/lib/project.ts:126-164` | Auto-loaded by ProjectWorkspace when empty |
| Sample monitoring wells/readings | Fabricated synthetic dataset | `src/lib/monitoring.ts:159-237` | Auto-loaded/persisted by MonitoringWorkspace |
| Sample rainfall dataset | Fabricated synthetic dataset | `src/lib/rainfall.ts:128-194` | Auto-loaded/persisted by RainfallWorkspace |
| Sample groundwater dataset inside Rainfall workspace | Fabricated synthetic dataset (in-memory) | `src/components/RainfallWorkspace.tsx:123-129,409-416` | Auto-used when no saved monitoring dataset |
| Scenario defaults/sample set | Hardcoded sample defaults | `src/lib/scenarios.ts:58-100` | Auto-loaded by ScenarioSimulator |
| Aquifer default model | Hardcoded conceptual defaults | `src/lib/aquifer.ts:84-104` | Conceptual, not site-specific |
| MODFLOW default config | Hardcoded conceptual defaults | `src/lib/modflow.ts:32-66` | Not calibrated site model |
| MODFLOW run outputs | Dynamically calculated by Python engine (preview or MODFLOW6) | `scripts/modflow_model.py`, `server/index.ts:442-472` | Depends on local runtime; preview is not MODFLOW6 |
| Correlations (r, lag) | Dynamically calculated | `src/lib/monitoring.ts:52-70,444-488`, `src/lib/rainfall.ts:540-661` | Method inconsistencies; no significance testing |
| Before/after recharge change | Dynamically calculated estimate | `src/lib/monitoring.ts:607-680` | Association only; attribution not established |

## 4. Main recharge calculation audit (Stage 1 finding; fix in Stage 3)

- **Formula match:** code computes `apportionedRise = netRiseGwl*apportionment/100` and `Q = specificYield*apportionedRise*areaInfluence` (`src/App.tsx:129-136`). Displayed formula is `Q = Sy × Hr × A` (`src/App.tsx:468`, `CalculationDetails.tsx`). Mathematically identical given Hr definition.
- **Units:** Sy dimensionless, Hr metres, A m² => m³. Conversion to litres `*1000` and ML `/1_000_000` (`src/App.tsx:138-149`) is correct.
- **Validation present:** required/>0 Sy, <=1 warning, net rise >=0, apportionment 0-100, area >0 (`src/App.tsx:95-127`).
- **Gaps:** no upper-bound sanity checks (except Sy<=1), no uncertainty, no provenance metadata, no explicit “storage change estimate / not measured recharge / attribution not established” warning in outputs, no tests.
- **Area inconsistency (282600 vs 49514571):** not present in source. Source uses 282600 only as default. Mapping workspace can overwrite area with polygon area and rounds on apply (`src/components/MappingWorkspace.tsx:121-123`; `src/App.tsx:374-376`). Recommendation/fix: remove ambiguous sample notice, start with explicit empty/default state labeling, show source of active area (manual vs polygon) and never silently swap.
- **Scientific-method risk:** UI text currently states “Point Source Recharge…” / “contributed by…” implying structure-attributable actual recharge (`src/types.ts:451-453`). Must be reworded to “estimated groundwater storage change / indicative recharge estimate (requires hydrogeological validation)”.

## 5. Fabricated / illustrative data paths (must be isolated)

| Path | Type | Auto-loaded | Auto-saved | Action required |
|---|---|---:|---:|---|
| `createSampleMonitoringDataset()` `src/lib/monitoring.ts:159` | Synthetic monitoring + rainfall | Yes (`MonitoringWorkspace.tsx:129`) | Yes (`:143-145`) | Remove auto-load; explicit demo action only; label DEMO |
| `createSampleRainfallDataset()` `src/lib/rainfall.ts:128` | Synthetic rainfall | Yes (`RainfallWorkspace.tsx:109`) | Yes (`:131-133`) | Remove auto-load; explicit demo action only |
| Rainfall workspace fallback groundwater sample `src/components/RainfallWorkspace.tsx:123-129,409-416` | Synthetic monitoring | Yes when no saved monitoring | No (but imported wells ARE saved to monitoring key at :446) | Remove auto-use; block analysis until real data loaded |
| `createSampleProject()` `src/lib/project.ts:126` | Illustrative structure capacities | Yes (`ProjectWorkspace.tsx:47`) | Yes (`:56-58`) | Start empty; demo explicit |
| `createSampleScenarioSet()` `src/lib/scenarios.ts:88` | Sample scenarios | Yes (`ScenarioSimulator.tsx:53`) | Yes (`:58-60`) | Start from current calculator inputs/empty; demo explicit |
| Excel template sample rows `src/lib/project.ts:456-462` | Illustrative rows | N/A export | N/A | Keep but label “EXAMPLE ONLY — remove before import” |
| Template rows monitoring/rainfall | Illustrative rows | N/A export | N/A | Label clearly |
| Hardcoded calculator defaults `src/App.tsx:40-43` | Sample defaults | Yes on load | n/a | Keep as editable defaults only with prominent “example/default, not project data” state; prefer empty/start-new-project flow |

## 6. Monitoring/rainfall/GIS/project calculation risks (detailed)

- **Datum inconsistency:** monitoring min/max/avg use raw `reading.value`; trend/seasonal/correlation use converted water-table values (`src/lib/monitoring.ts:499-532`). Depth-bgl and elevation cannot be compared as raw magnitudes.
- **Lag inconsistency:** monitoring correlation/scatter use array-adjacent previous point (`src/lib/monitoring.ts:466-476,706-719`); rainfall module uses calendar-month lag (`src/lib/rainfall.ts:553-579`). Different results possible.
- **No duplicate detection / outlier flags / QC:** readings and rainfall entries accept duplicates; no bounds/outlier flags; no observation-count audit beyond basic counts (`src/lib/monitoring.ts:107-145,282-308`, `src/lib/rainfall.ts:73-96,242-300`).
- **Silent failure:** localStorage save/load swallow errors (`src/lib/monitoring.ts:268-274`, `src/lib/rainfall.ts:222-228`, `src/lib/storage.ts:23-29`).
- **Cross-module side effect:** importing wells in Rainfall workspace writes to monitoring localStorage (`src/components/RainfallWorkspace.tsx:446`).
- **Before/after attribution:** uses year-only comparison and excludes construction year (`src/lib/monitoring.ts:633-654`); no rainfall/control/confounder handling; result can be misread as causation.
- **GIS geometry:** `polygonAreaM2`/`isPointInPolygon` now reject invalid rings and self-intersecting polygons (`src/lib/geo.ts`); import keeps first valid polygon and appends wells (`src/components/MappingWorkspace.tsx`).
- **Project aggregation:** sums all rows; duplicate-name/category rows and fractional counts are warned, and geometric overlap is now detected when structures carry an optional influence polygon (volumes not auto-adjusted) (`src/lib/project.ts`).
- **Scenario clamp:** specific yield/apportionment silently clamped (`src/lib/scenarios.ts:39-56`), can hide percent-vs-decimal entry error.

## 7. Backend / persistence / security audit

- **Auth:** session-cookie authentication with user roles and project membership (`server/auth.ts`, `server/index.ts`); admin bootstrap, password reset, email verification, CSRF, and rate limiting remain outstanding.
- **Project isolation:** none. Global latest-site endpoint; any UUID GET/PUT/DELETE once the shared key is accepted.
- **CORS:** configurable via `CORS_ORIGIN`; still defaults to `*` with a startup warning (`server/index.ts`).
- **Headers:** `x-powered-by` disabled; basic `nosniff` and referrer-policy headers added.
- **Storage model:** one site graph replaced wholesale on PUT (child delete/reinsert); payload size, coordinate, polygon, date, and numeric validation added (`server/index.ts`).
- **Backup/migrations:** manual SQL only (`db/schema.sql`, `package.json` db:init). No migration framework, no backups, no audit log.
- **Browser storage:** used as primary persistence for most modules; not a production backup.
- **MODFLOW bridge:** local process spawn, 90s timeout, 20MB output cap, no queue/auth (`server/index.ts:38-87`). Python preview fallback is explicit but UI must not present preview as MODFLOW6-validated result.

## 8. Files inspected (primary)

`src/App.tsx`, `src/types.ts`, `src/lib/monitoring.ts`, `src/lib/rainfall.ts`, `src/lib/geo.ts`, `src/lib/csv.ts`, `src/lib/project.ts`, `src/lib/scenarios.ts`, `src/lib/aquifer.ts`, `src/lib/modflow.ts`, `src/lib/storage.ts`, `src/components/MonitoringWorkspace.tsx`, `src/components/RainfallWorkspace.tsx`, `src/components/MappingWorkspace.tsx`, `src/components/ProjectWorkspace.tsx`, `src/components/ScenarioSimulator.tsx`, `src/components/NumericalModelWorkspace.tsx`, `src/components/CalculationDetails.tsx`, `src/components/ReferencePanel.tsx`, `server/index.ts`, `server/db.ts`, `db/schema.sql`, `scripts/modflow_model.py`, `scripts/requirements-modflow.txt`, `.env.example`, `vite.config.ts`, `package.json`, `README.md`.

## 9. Required next actions (prioritized)

1. **Blocker/safety:** remove auto-loading/saving of synthetic datasets; start workspaces empty with explicit “Load demonstration data (not for reporting)” action. (Stage 2)
2. **Blocker/safety:** relabel recharge output as “Estimated groundwater storage change (indicative; not measured recharge / not attribution)” and add methodology warning. (Stage 2/3)
3. **Blocker/correctness:** isolate calculation engine, add unit tests for formula/units/rounding/invalid inputs and the 282600/49514571 regression check. (Stage 3)
4. **High:** unify monitoring/rainfall datum handling and calendar-lag logic; add duplicate/outlier/missing-data flags and observation counts. (Stage 4 — duplicate/outlier/gap flags added; fuller rainfall QC outstanding)
5. **High:** GIS validation (coords/polygon validity/self-intersection/provenance) and no silent geometry failure. (Stage 5 — completed for single-ring polygons; CRS provenance outstanding)
6. **High:** multi-structure overlap/double-count warnings and provenance fields; no standard-capacity claims without source. (Stage 5 — duplicate-row/fractional-count warnings and polygon-based geometric overlap detection added; volumes not auto-adjusted pending a hydrogeologist rule)
7. **Medium:** MODFLOW UI must show NOT CONFIGURED / PREVIEW / MODFLOW6 engine state clearly; no fake “simulated” claims. (Stage 6 — preview/MODFLOW badges and response validation added; convergence/mass-balance checks outstanding)
8. **Medium:** project-scoped persistence design (backend auth/isolation) — shared API-key guard added; user/role/project isolation remains blocked pending product/security decision.
9. **Required docs/tests:** produce remaining deliverables and run tests/build. (Stages 7-8 — completed)

## 10. Status summary

| Area | Status |
|---|---|
| Repository audit | Completed (this document) |
| Sample-data contamination removal | Partial — auto-load removed; demonstration data explicit/non-persisted |
| Calculation engine tests | Added for core formula (`npm test`) |
| Monitoring/rainfall scientific corrections | Partial — datum statistics, calendar lag, duplicate/outlier/gap flags fixed; fuller rainfall QC and method review outstanding |
| GIS/provenance/double-count safeguards | Partial — area source shown; coordinates, rings, and self-intersections validated; project duplicate/fractional rows flagged; optional per-structure influence polygons with geometric overlap detection (volumes not auto-adjusted); CRS provenance/overlap-to-volume rule outstanding |
| MODFLOW verification hardening | Partial — engine badges/caveats and response validation added; convergence/mass-balance checks outstanding |
| Auth/project isolation/backup | Partial — optional shared API key and CORS config; user/role/project isolation and backup remain blocked by product decision |
| Automated tests | Partial — arithmetic, geometry, project aggregation, and monitoring QC tests; no component/API/MODFLOW suites |

## 11. Remediation log (post-audit)

- Calculator now starts with empty project inputs; `282600`/`0.0032`/`5`/`78` only load via an explicit “Load illustrative example” action.
- Area-of-influence provenance is shown as `manual`, `GIS polygon`, or `not set`.
- Recharge output is relabelled as an indicative storage-change estimate, with explicit limitations.
- Monitoring, Rainfall, Project, and Scenario workspaces no longer auto-load synthetic datasets.
- Demonstration datasets are labelled `DEMONSTRATION`, require confirmation, are excluded from automatic persistence, and are excluded from operational reporting by policy.
- Core recharge arithmetic extracted to `src/lib/recharge.ts` and covered by `scripts/recharge.test.ts`.
- Monitoring summary statistics now use converted water-table values; rainfall lag correlation/scatter now use previous calendar month rather than adjacent array row.
- Monitoring now flags duplicate-date readings, possible IQR outliers, and observation gaps over 90 days for the selected well.
- Demonstration datasets are blocked from Excel export.
- Required documents added: `METHODOLOGY_AND_FORMULAS.md`, `DATA_DICTIONARY.md`, `CGWB_REFERENCE_REGISTER.md`, `TEST_REPORT.md`, `DEPLOYMENT_GUIDE.md`, `HYDROGEOLOGIST_REVIEW_REQUIRED.md`.
- GeoJSON import now rejects invalid coordinates/rings and self-intersecting polygons; duplicate/outlier warnings added.
- Optional shared API-key authentication, CORS configuration warning, basic security headers, site-payload validation, and MODFLOW response validation added.
- Project summaries now warn about repeated structure rows and fractional counts, and structures can carry an optional influence polygon so pairwise geometric overlap is detected and flagged (volumes remain unadjusted).
- Remaining work: overlap-to-volume/double-counting rule, CRS provenance/full CRS enforcement, fuller rainfall QC, user/role/project isolation, backup/migrations, and component/integration tests.

## 12. Phase 2–9 remediation log — 2026-12-10

- Added a rainfall-event validation module (`src/lib/rainfallEvent.ts`, `RainfallEventValidation.tsx`, `Event Validation`
  tab). It reconciles available inflow, metered volume, overflow/losses, net bore entry, tested acceptance and
  water-level-derived storage change separately, and never auto-validates. Downloads a report.
- Added a hydrograph comparison module (`src/lib/hydrograph.ts`, `HydrographComparison.tsx`, `Hydrograph` tab) with
  nearby/control pre-post statistics, control adjustment, rainfall/pumping overlays and stated limitations.
- Extended multi-structure project summary with `combinedMappedAreaM2`, `overlappingAreaM2`,
  `potentialDoubleCountAreaM2` and `unmappedStructures`; added a persisted hydrogeologist review record
  (`StructureProject.review`) that never adjusts volumes. Triple-overlap pairwise-sum caveat is warned.
- Pre-populated `docs/templates/cgwb_verification_worksheet.csv` for all 13 bundled formations, every row
  `UNVERIFIED` / `approved_for_project_use = No`; no source was invented.
- Updated `scripts/modflow-benchmark.mjs` to write `NOT_RUN` evidence before exiting when FloPy/modflow6 are missing.
  Current run: Python 3.9.6, NumPy/SciPy available, FloPy/modflow6 absent, **NOT RUN** (exit 2).
- Added module docs: `docs/RAINFALL_EVENT_VALIDATION.md`, `docs/CGWB_REFERENCE_VERIFICATION.md`,
  `docs/MODFLOW_BENCHMARK.md`, `docs/INFLUENCE_AREA_OVERLAP.md`, `docs/HYDROGRAPH_COMPARISON.md`, and root `START-HERE.md`.
- `src/App.tsx` adds `Event Validation` and `Hydrograph` tabs; existing calculator, PRB Event and other tabs unchanged.
- Still outstanding: primary-source CGWB verification, real field event data, MODFLOW execution, approved
  overlap-to-volume rule, CRS provenance, auth/DB end-to-end validation, and scientific sign-off.
