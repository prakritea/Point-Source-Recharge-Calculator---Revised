# MODFLOW 6 Execution Benchmark — Checklist

**Purpose:** move the Numerical Model workspace from **“Local setup required”** to a
verified MODFLOW 6 run. This is an *execution* benchmark, not a scientific
validation. Calibration and hydrogeological review are still required before any
DPR/reporting claim.

**Current status:** PENDING — no public MODFLOW API/benchmark has passed yet.
The UI must keep showing “Local setup required” until every box below is ticked
and evidence is stored.

## 1. Install (local machine or CI container)
- [ ] Python 3 available (`python3 --version`).
- [ ] `pip install -r scripts/requirements-modflow.txt` (numpy, scipy, flopy, matplotlib).
- [ ] Install the **modflow6** executable (USGS release) and either put it on `PATH`
      or set `MODFLOW6_EXE=/absolute/path/to/mf6`.
- [ ] `python3 scripts/modflow_model.py --status` reports `flopyAvailable: true` and
      `modflow6Available: true`.

## 2. Run the execution benchmark
- [ ] `PYTHON_BIN=python3 MODFLOW6_EXE=/absolute/path/to/mf6 node scripts/modflow-benchmark.mjs`
- [ ] Script exits `0`, prints `engine: "modflow6"`, and reports `PASSED`.
- [ ] Evidence JSON saved at `scripts/backups/modflow_benchmark_evidence.json`.
- [ ] Confirm the evidence shows finite heads and `status: "ok"`.

## 3. Scientific validation (separate, hydrogeologist-led)
- [ ] Compare simulated heads against an independent analytical solution or a
      published benchmark (e.g., 1D recharge to fixed head, Theis, or a documented
      MODFLOW test problem).
- [ ] Record grid resolution, boundary conditions, K, Sy/Ss, recharge, and time
      discretization used.
- [ ] Record simulated vs. expected heads and the acceptance tolerance.
- [ ] Have a qualified hydrogeologist sign off the applicability and limits.

## 4. Enable the UI only after steps 1–3 pass
- [ ] Update `ModelLabWorkspace`/`NumericalModelWorkspace` status text away from
      “Local setup required”.
- [ ] Keep the “screening model / not calibrated” warning visible.
- [ ] Add the benchmark evidence reference to `TEST_REPORT.md`.

## 5. Hosting the API (optional, public)
- [ ] Deploy on a Python-capable host/container (not a static Vite host).
- [ ] Include the modflow6 binary + Python dependencies.
- [ ] Set env: `PYTHON_BIN`, `MODFLOW6_EXE`, session/secure-cookie/CORS settings,
      and `DATABASE_URL` if persistence is used.
- [ ] Verify public `/api/modflow/status` and re-run the benchmark against the deploy.
