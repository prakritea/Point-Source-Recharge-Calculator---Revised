# Final Validation Dependencies

**Purpose:** define exactly what must exist before any of the remaining validation
items can be marked complete. Code changes, passing tests, or a running server do
**not** satisfy these dependencies. Overall status stays **PENDING
HYDROGEOLOGICAL VALIDATION** until every applicable item is evidenced, reviewed,
and signed off.

## 1. CGWB reference verification

Mark a reference `VERIFIED` only when **all** of the following are present:

- [ ] A primary-source copy (PDF, scan, or official dataset) of the cited CGWB
      publication is stored in the project evidence folder.
- [ ] Citation recorded: title, agency/author, year/edition, table/page/figure, and
      URL or DOI where available.
- [ ] The claimed value is copied exactly from the cited table/page, with units.
- [ ] Region/aquifer applicability is stated and justified for the project site.
- [ ] A qualified reviewer has checked the transcription against the primary source.
- [ ] `docs/templates/cgwb_verification_worksheet.csv` row is updated:
      `verification_status = VERIFIED`, `verified_by`, `verification_date`, and
      `approved_for_project_use = Yes`.
- [ ] `docs/CGWB_REFERENCE_REGISTER.md` and `docs/CGWB_REFERENCE_VERIFICATION.md`
      agree with the worksheet.
- [ ] Usage rights (if any) are recorded.

**Currently blocked by:** no primary CGWB sources have been supplied or verified.
All 13 worksheet rows remain `UNVERIFIED` and `approved_for_project_use = No`.

## 2. MODFLOW 6 execution benchmark

Mark the benchmark `PASSED` only when **all** of the following are present:

- [ ] Python 3 environment with `flopy` installed and version recorded.
- [ ] A MODFLOW 6 executable is installed and its version recorded
      (`MODFLOW6_EXE` or `PATH`).
- [ ] `python3 scripts/modflow_model.py --status` reports both
      `flopyAvailable: true` and `modflow6Available: true`.
- [ ] `PYTHON_BIN=python3 MODFLOW6_EXE=/absolute/path/to/mf6 node scripts/modflow-benchmark.mjs`
      exits `0` with `engine: "modflow6"` and `PASSED`.
- [ ] `scripts/backups/modflow_benchmark_evidence.json` shows `runStatus: "RUN"`,
      finite heads, and `status: "ok"`.
- [ ] Model inputs are recorded: grid, boundaries, K, Sy/Ss, recharge, time steps.
- [ ] Simulated vs. expected heads and the acceptance tolerance are recorded.
- [ ] A qualified hydrogeologist has reviewed applicability and limitations
      (calibration is a separate, later activity).

**Currently blocked by:** `flopy` and the `modflow6` executable are not installed.
The evidence file correctly records `runStatus: "NOT_RUN"` and `passed: false`.

## 3. Final hydrogeological sign-off

Mark the project `APPROVED` only when **all** of the following are present:

- [ ] Every other validation item is complete or explicitly scoped out with a
      written justification.
- [ ] CGWB values used in the project are verified or removed.
- [ ] At least one monitored rainfall event has been reconciled and its record
      source and data approval status recorded.
- [ ] Influence-area overlap/double-counting rule is approved (or the project has
      no overlaps and says so).
- [ ] CRS provenance is complete and approved for every mapped geometry used.
- [ ] MODFLOW claims match the actual engine/benchmark state; if unrun, the report
      says `NOT RUN`.
- [ ] Uncertainties, sensitivity, and limits of applicability are documented.
- [ ] Mandatory disclosure language is present in the report.
- [ ] Reviewer name, qualification, organisation, and signature are recorded.
- [ ] Sign-off date and scope are recorded in
      `docs/templates/HYDROGEOLOGICAL_SIGN_OFF.md`.
- [ ] Unresolved items are listed with their effect on the reported numbers.

**Currently blocked by:** no qualified reviewer sign-off has been provided. The
overall status must remain **PENDING HYDROGEOLOGICAL VALIDATION**.
