# MODFLOW 6 Benchmark

**Status:** **NOT RUN** in this environment. The UI must keep showing "Local setup required".
**Last updated:** 2026-12-10
**Script:** `scripts/modflow-benchmark.mjs`
**Runner:** `scripts/modflow_model.py`
**Requirements:** `scripts/requirements-modflow.txt`
**Evidence:** `scripts/backups/modflow_benchmark_evidence.json`
**Checklist:** `docs/templates/MODFLOW_BENCHMARK_CHECKLIST.md`

## 1. Latest run (this workspace)

| Item | Result |
|---|---|
| Python | available, 3.9.6 |
| NumPy | available |
| SciPy | available |
| FloPy | **not installed** |
| `modflow6` executable | **not found** |
| Benchmark status | **NOT RUN** (exit code 2) |

Evidence JSON was written with `runStatus: "NOT_RUN"`, `passed: false` and the reason. No simulation was executed, so no
MODFLOW result exists to report.

## 2. What the benchmark checks

The benchmark is an **execution benchmark**, not a calibration or physical-validation test. It runs a single-layer
transient model through FloPy/MODFLOW 6 and checks that:

- the engine actually used is `modflow6`;
- the run status is `ok`;
- all returned heads are finite;
- a final observation head is reported.

Passing it means MODFLOW 6 executed — it does **not** mean heads are physically correct for any site.

## 3. Install (when a real run is required)

```bash
pip install -r scripts/requirements-modflow.txt
# then install a modflow6 executable and expose it on PATH, or set MODFLOW6_EXE
PYTHON_BIN=python3 MODFLOW6_EXE=/path/to/mf6 node scripts/modflow-benchmark.mjs
```

## 4. Evidence and status rules

- On success, evidence is written with `runStatus: "RUN"` and `passed: true`.
- On missing dependencies, evidence is written with `runStatus: "NOT_RUN"` and the script exits non-zero.
- Until a benchmark passes **and** the public API is independently verified, keep the Model Lab status at
  "Local setup required" and never describe the preview solver or any hosted output as MODFLOW-validated.

## 5. Still required beyond execution

- Convergence and mass-balance checks.
- Comparison against an analytical or published benchmark with defined tolerances.
- A conceptual hydrogeological model, boundary conditions and calibration data for any real site.
- Hydrogeologist review before reporting simulated heads.

**Status:** NOT RUN — PENDING REAL EXECUTION AND HYDROGEOLOGICAL REVIEW.
