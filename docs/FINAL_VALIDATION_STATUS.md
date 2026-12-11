# Final Validation Status

**Product:** Point Source Recharge Calculator (Waterloo Scale)
**Audit date:** 2026-12-11
**Overall status:** **PENDING HYDROGEOLOGICAL VALIDATION**

This matrix separates what the software can prove (tests, files, API responses)
from what requires external evidence or a qualified human. A passing test is not a
scientific validation.

| # | Item | Software state | Evidence | Validation state |
|---|---|---|---|---|
| 1 | CGWB reference verification | Reference list labelled indicative; worksheet ready | `docs/templates/cgwb_verification_worksheet.csv` (13 rows, all `UNVERIFIED`, `approved_for_project_use = No`); no primary sources | **NOT COMPLETE** |
| 2 | Monitored rainfall-event data | Module, report, field-sheet import, record source and data approval fields | `src/lib/rainfallEvent.ts`; `src/components/RainfallEventValidation.tsx`; no real monitored event supplied | **NO DATASET — PENDING** |
| 3 | MODFLOW 6 execution benchmark | Runner and evidence writer present; UI keeps “Local setup required” | `scripts/backups/modflow_benchmark_evidence.json`: `runStatus: "NOT_RUN"`, `flopyAvailable: false`, `modflow6Available: false` | **NOT RUN** |
| 4 | Overlap-to-volume rule | Overlap detection + review record with rule text and approval status; volumes never auto-adjusted | `src/lib/project.ts`; `src/components/ProjectWorkspace.tsx`; no approved rule supplied | **RULE NOT APPROVED** |
| 5 | CRS provenance | Explicit provenance record, UI, GeoJSON export, JSONB migration and API field | `src/types.ts`; `src/components/CrsProvenanceEditor.tsx`; `db/migrations/003_crs_provenance.sql`; `docs/CRS_PROVENANCE.md` | **PENDING APPROVAL; SPATIAL PERSISTENCE NOT TESTED** |
| 6 | Authentication / database end-to-end | Session auth, roles, project isolation, persistence, audit | `scripts/backups/auth_db_e2e_evidence.json`: 34/34 checks passed against a disposable local database | **PASSED (NON-SPATIAL)**; spatial persistence NOT TESTED |
| 7 | Hydrogeological sign-off | Dependencies and sign-off template defined | `docs/templates/FINAL_VALIDATION_DEPENDENCIES.md`; `docs/templates/HYDROGEOLOGICAL_SIGN_OFF.md`; no reviewer | **NOT PROVIDED — PENDING** |

## 1. CGWB reference verification — NOT COMPLETE

- All 13 rows in the verification worksheet remain `UNVERIFIED`; source title,
  agency, table/page, and URL fields are blank; `approved_for_project_use = No`.
- No primary CGWB publication, table page, or dataset was supplied in this
  environment.
- The app labels these values indicative/unverified and does not cite them as
  approved.
- **Dependency:** primary-source copy, exact citation, region applicability,
  reviewer check, and worksheet approval. See
  `docs/templates/FINAL_VALIDATION_DEPENDENCIES.md` §1.

## 2. Monitored rainfall-event data — NO DATASET

- Software implemented: one-event water balance, measured/calculated separation,
  overflow and losses, tested bore acceptance, Sy-based storage change reported
  separately, flags, downloadable report, field-sheet CSV import.
- New audit fields: `eventRecordSource`, `dataApprovalStatus`
  (`pending`/`approved`/`rejected`), `dataApprovedBy`, `dataApprovalDate`.
  Missing record source makes the event `incomplete`; pending/rejected approval is
  flagged and is never auto-validated.
- All tests use synthetic values. **No real monitored rainfall event has been
  entered, reconciled, approved, or called validated.**
- **Dependency:** measured field event, record source, approval by a responsible
  person, and hydrogeological review.

## 3. MODFLOW 6 execution benchmark — NOT RUN

- Latest run: `2026-12-11T04:31:15Z`.
- Environment: Python 3.9.6, NumPy and SciPy available; **FloPy not installed;
  `modflow6` executable not found**.
- Evidence file records `runStatus: "NOT_RUN"`, `passed: false`, and a note that
  no simulation was executed. Exit code was `2`.
- The UI continues to show “Local setup required”; MODFLOW results must not be
  claimed.
- **Dependency:** FloPy + MODFLOW 6 executable, a clean benchmark run, saved
  evidence, and hydrogeological review of applicability. See
  `docs/templates/FINAL_VALIDATION_DEPENDENCIES.md` §2.

## 4. Overlap-to-volume rule — RULE NOT APPROVED

- The project workspace detects geometric overlap between mapped influence areas,
  reports pairwise/combined areas, and warns when mapped areas overlap.
- The review record now stores `overlapRule` and `overlapRuleStatus`
  (`pending`/`approved`/`rejected`). A warning states that volumes remain
  unadjusted and provisional when no approved rule is recorded.
- **The software never subtracts or apportions overlap automatically.** No
  approved rule or attribution method was supplied.
- **Dependency:** a hydrogeologist-approved rule, including treatment of 3+
  coincident areas, recorded and approved in the project.

## 5. CRS provenance — PENDING APPROVAL

- Each site/project can record: declared CRS name, EPSG code, coordinate units,
  coordinate source, transformation history, geometry validation status,
  reviewer, review date, approval status, and notes.
- The app computes geometry in EPSG:4326 and **never infers a CRS from coordinate
  values** or silently reprojects. GeoJSON exports carry the provenance record in
  each feature's properties.
- Server support stores the record in `recharge_sites.crs_provenance` (JSONB) via
  additive migration `003`.
- **Spatial persistence is NOT TESTED** because PostGIS is unavailable and
  migration `001` cannot complete here. No reviewer has approved any provenance
  record.
- **Dependency:** complete, validated, approved provenance for each geometry
  source (see `docs/CRS_PROVENANCE.md`).

## 6. Authentication / database end-to-end — PASSED (NON-SPATIAL)

Run with `node scripts/auth-db-e2e.mjs` on a disposable local PostgreSQL
database that was created and dropped by the script.

- **Result: 34/34 checks passed** (`scripts/backups/auth_db_e2e_evidence.json`).
- Covered: health/database status; unauthenticated rejection; weak-password
  rejection; first-user admin bootstrap; duplicate email `409`; non-admin user
  creation `403`; login success/failure; `/me`; project creation and listing;
  cross-user project isolation; unauthorized site access `403`; invalid project
  id `400`; missing auth `401`; session and project persistence across API
  restart; logout revocation; audit rows; user count; migration `003` applies and
  JSONB round-trips on a non-spatial stand-in table.
- The health endpoint correctly reports `postgis: false`.
- **Spatial site GET/PUT was NOT TESTED** because those routes require PostGIS
  (`ST_*`) functions. No credentials or session tokens are stored in the evidence
  file.

## 7. Hydrogeological sign-off — NOT PROVIDED

- Completion dependencies and a sign-off template were added:
  `docs/templates/FINAL_VALIDATION_DEPENDENCIES.md` and
  `docs/templates/HYDROGEOLOGICAL_SIGN_OFF.md`.
- No qualified reviewer has supplied a decision, signature, or date.
- **Overall status therefore remains PENDING HYDROGEOLOGICAL VALIDATION.**

## Software checks run in this audit

| Check | Result |
|---|---|
| `npm run lint` (`tsc --noEmit`) | Passed |
| `npm test` | Passed (recharge, geometry, project, monitoring, rainfall-event, hydrograph, CRS) |
| `npm run build` | Passed (Vite production build) |
| `node scripts/auth-db-e2e.mjs` | 34/34 passed (non-spatial) |
| `node scripts/modflow-benchmark.mjs` | NOT RUN (missing FloPy/MODFLOW 6) |

## What this audit does not claim

- It does not claim any CGWB value is verified.
- It does not claim any rainfall event is scientifically validated.
- It does not claim MODFLOW was run or calibrated.
- It does not claim an overlap-to-volume rule is approved.
- It does not claim any CRS is correct for any dataset.
- It does not claim spatial PostGIS persistence works in this environment.
- It does not claim hydrogeological approval.

## Deliverable package

`/Users/prakriti/Downloads/Waterloo_Scale_Point_Source_Recharge_Calculator_Final_Audit_2026-12-11.zip`
(125 files). Excludes `node_modules/`, root `dist/`, `.git/`, `.DS_Store`, logs,
and root `.env` files. The standalone PRB subfolder `dist/` is retained.

## Downloads / evidence

- Auth/DB evidence: `scripts/backups/auth_db_e2e_evidence.json`
- MODFLOW evidence: `scripts/backups/modflow_benchmark_evidence.json`
- CGWB worksheet: `docs/templates/cgwb_verification_worksheet.csv`
- CRS provenance: `docs/CRS_PROVENANCE.md`
- Dependencies: `docs/templates/FINAL_VALIDATION_DEPENDENCIES.md`
- Sign-off template: `docs/templates/HYDROGEOLOGICAL_SIGN_OFF.md`
