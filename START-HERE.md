# Start Here

**Product:** Waterloo Scale — Point Source Recharge Calculator
**Status:** Screening tool. **Not** scientifically validated, **not** production-ready.
**Last updated:** 2026-12-11

This file orients a new reviewer. Read it before using any output in a report.

## 1. What this application does

It estimates an **indicative groundwater storage change** for local artificial-recharge structures:

```text
Q    = Sy × Hr × A
Hr   = net groundwater-level rise × apportionment / 100
```

Output is a storage-change estimate under stated assumptions. It is **not** measured recharge, **not** proof that a
structure caused a water-level change, and **not** a calibrated model result.

## 2. Quick start

```bash
npm install
npm run dev        # frontend (Vite, port 3000)
npm run lint       # TypeScript typecheck
npm test           # arithmetic/unit tests (tsx)
npm run build      # production build
npm run test:auth-db     # disposable-DB auth/project end-to-end check
npm run benchmark:modflow # records NOT RUN until FloPy + modflow6 exist
```

Optional local API/database and MODFLOW details are in `DEPLOYMENT_GUIDE.md`.

## 3. Tabs / modules

| Tab | Purpose | Scientific status |
|---|---|---|
| Storage-Change Calculator | Core Q calculation | Screened arithmetic; assumptions PENDING |
| GIS Mapping | Structures, wells, influence polygons | Implemented; CRS provenance PENDING |
| Multi-Structure Project | Aggregate totals, overlap detection, review record | Detection implemented; overlap→volume rule PENDING |
| Monitoring | Well time series, trends, before/after | Implemented; statistical review PENDING |
| Rainfall | Rainfall series and correlation | Implemented; fuller QC PENDING |
| PRB Event | Paired pit/bore event simulation and meter comparison | Screening simulator; field calibration PENDING |
| Event Validation | One-event water balance and review report | Implemented; field validation PENDING |
| Hydrograph | Nearby vs control well comparison | Implemented; causation PENDING |
| Model Lab | MODFLOW local setup / preview solver | MODFLOW benchmark NOT RUN |

## 4. Status legend

- **Implemented** — code exists and builds.
- **Tested** — covered by the automated arithmetic/unit tests.
- **Unverified** — plausible but not checked against a primary source or field data.
- **Pending** — requires data, an external system, or expert sign-off not available here.

**Code executing is not scientific validation.**

## 5. Honest status of key claims

- **CGWB values:** all bundled formation specific-yield values are **UNVERIFIED**. Worksheet:
  `docs/templates/cgwb_verification_worksheet.csv`; details in `docs/CGWB_REFERENCE_VERIFICATION.md`.
  No citation was fabricated.
- **MODFLOW:** FloPy and `modflow6` are absent in this environment; the execution benchmark is **NOT RUN** (exit 2).
  The UI must keep showing "Local setup required". See `docs/MODFLOW_BENCHMARK.md`.
- **Rainfall-event validation:** the module computes and flags; it never auto-validates. Actual monitored records and
  hydrogeologist review are required. See `docs/RAINFALL_EVENT_VALIDATION.md`.
- **Overlap:** detected and displayed; volumes are **never** auto-adjusted. The review record can store an approved
  rule and its status; no rule is approved by default. See `docs/INFLUENCE_AREA_OVERLAP.md`.
- **Hydrograph:** association only, not causation. See `docs/HYDROGRAPH_COMPARISON.md`.
- **CRS provenance:** declared CRS/EPSG/units/source/transformation are recorded explicitly; the app never infers a CRS
  from coordinate values. Approval is PENDING; PostGIS persistence is NOT TESTED. See `docs/CRS_PROVENANCE.md`.
- **Auth/DB:** a 34/34 non-spatial end-to-end check passed on a disposable local database, including migration 003 against a
  non-spatial stand-in table. Spatial PostGIS persistence was not tested. See `docs/FINAL_VALIDATION_STATUS.md`.
- **PRB Event Simulator:** also shipped as a standalone source package in
  `Waterloo-Scale-PRB-Event-Simulator-v0.1/` (its own `START-HERE.md`, `test.mjs` 10/10). It is a screening simulator,
  not a field-validated model.

## 6. Documentation map

- `README.md` — overview and module summary.
- `METHODOLOGY_AND_FORMULAS.md` — equations and assumptions.
- `DATA_DICTIONARY.md` — storage surfaces and fields.
- `ENGINEERING_AUDIT.md` — audit findings and remediation log.
- `TEST_REPORT.md` — what was run and what passed.
- `CGWB_REFERENCE_REGISTER.md` — reference-value verification register.
- `HYDROGEOLOGIST_REVIEW_REQUIRED.md` — open scientific decisions and sign-off table.
- `DEPLOYMENT_GUIDE.md` — deployment, security, backup.
- `docs/FINAL_VALIDATION_STATUS.md` — seven-item evidence matrix.
- `docs/CRS_PROVENANCE.md` — declared coordinate provenance rules.
- `docs/templates/FINAL_VALIDATION_DEPENDENCIES.md` — prerequisites to close each item.
- `docs/templates/HYDROGEOLOGICAL_SIGN_OFF.md` — sign-off record template.
- `docs/RAINFALL_EVENT_VALIDATION.md`, `docs/CGWB_REFERENCE_VERIFICATION.md`,
  `docs/MODFLOW_BENCHMARK.md`, `docs/INFLUENCE_AREA_OVERLAP.md`, `docs/HYDROGRAPH_COMPARISON.md`.

## 7. Do not

- Do not cite unverified reference values as official CGWB standards.
- Do not describe screen estimates as measured or attributable recharge.
- Do not claim MODFLOW validation while the benchmark is NOT RUN.
- Do not mark an event or project "validated" without real monitoring records and qualified review.

**Overall status:** Screening tool with implemented modules and passing arithmetic/build checks; **PENDING
HYDROGEOLOGICAL VALIDATION**.
