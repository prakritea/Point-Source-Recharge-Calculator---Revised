#!/usr/bin/env node
// MODFLOW 6 execution benchmark for the Numerical Model workspace.
//
// This verifies that a real MODFLOW 6 run completes through FloPy — it does NOT
// replace a hydrogeologist's calibration / analytical-validation review. If
// FloPy or a modflow6 executable is missing, the script exits non-zero and
// explains what to install; until then the UI must keep showing
// "Local setup required".
//
// Usage:
//   PYTHON_BIN=python3 MODFLOW6_EXE=/path/to/mf6 node scripts/modflow-benchmark.mjs
//
// Evidence is written to scripts/backups/modflow_benchmark_evidence.json.

import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const script = join(here, 'modflow_model.py');
const python = process.env.PYTHON_BIN || 'python3';
const evidenceDir = join(here, 'backups');
const evidencePath = join(evidenceDir, 'modflow_benchmark_evidence.json');

function writeEvidence(evidence) {
  mkdirSync(evidenceDir, { recursive: true });
  writeFileSync(evidencePath, JSON.stringify(evidence, null, 2));
  console.log(`\nEvidence written to ${evidencePath}`);
}

function run(args, stdin) {
  return spawnSync(python, [script, ...args], {
    input: stdin,
    encoding: 'utf8',
    env: process.env,
  });
}

console.log(`Checking MODFLOW environment with ${python} ...`);
const status = run(['--status']);
if (status.status !== 0) {
  console.error('Could not run the Python model runner.');
  console.error(status.stderr || status.stdout);
  process.exit(2);
}

let statusJson;
try {
  statusJson = JSON.parse(status.stdout);
} catch {
  console.error('Unexpected status output:\n' + status.stdout);
  process.exit(2);
}
console.log(JSON.stringify(statusJson, null, 2));

if (!statusJson.flopyAvailable || !statusJson.modflow6Available) {
  writeEvidence({
    runStatus: 'NOT_RUN',
    checkedAt: new Date().toISOString(),
    python,
    environment: statusJson,
    reason: 'FloPy and/or a MODFLOW 6 executable are not available in this environment.',
    passed: false,
    note:
      'NOT RUN. No simulation was executed. The UI must keep showing "Local setup required" and MODFLOW results must not be claimed.',
  });
  console.error(
    '\nMODFLOW 6 execution benchmark NOT run.\n' +
      'Required: Python 3, FloPy, and a modflow6 executable on PATH or MODFLOW6_EXE.\n' +
      'Install: pip install -r scripts/requirements-modflow.txt (then install the modflow6 binary).\n' +
      'The UI must keep showing "Local setup required" until this passes.'
  );
  process.exit(2);
}

const payload = {
  name: 'Execution benchmark — single-layer transient',
  engine: 'modflow6',
  grid: { nx: 10, ny: 10, dxM: 50, dyM: 50 },
  aquifer: {
    hydraulicConductivityMday: 1,
    thicknessM: 20,
    specificYield: 0.15,
    specificStoragePerM: 1e-5,
  },
  boundaries: {
    north: 'fixed',
    south: 'fixed',
    east: 'fixed',
    west: 'fixed',
    fixedHeadM: 10,
  },
  initialHeadM: 10,
  rechargeMmYear: 100,
  simulation: { days: 30, timeSteps: 30 },
  observation: { xFraction: 0.5, yFraction: 0.5 },
  pumpingWells: [],
};

console.log('\nRunning MODFLOW 6 execution benchmark ...');
const result = run([], JSON.stringify(payload));
if (result.status !== 0) {
  console.error('Benchmark process failed.');
  console.error(result.stderr || result.stdout);
  process.exit(1);
}

let resultJson;
try {
  resultJson = JSON.parse(result.stdout);
} catch {
  console.error('Unexpected benchmark output:\n' + result.stdout);
  process.exit(1);
}

const heads = Array.isArray(resultJson.heads) ? resultJson.heads.flat() : [];
const finiteHeads = heads.length > 0 && heads.every((value) => Number.isFinite(value));
const passed =
  resultJson.status === 'ok' &&
  resultJson.engine === 'modflow6' &&
  finiteHeads &&
  typeof resultJson.summary?.finalObservationHeadM === 'number';

const evidence = {
  runStatus: 'RUN',
  checkedAt: new Date().toISOString(),
  python,
  environment: statusJson,
  payload,
  result: {
    status: resultJson.status,
    engine: resultJson.engine,
    message: resultJson.message,
    summary: resultJson.summary,
    warnings: resultJson.warnings,
    elapsedMs: resultJson.elapsedMs,
  },
  passed,
  note:
    'Execution benchmark only. Physical validity still requires calibration and hydrogeological review before any reporting use.',
};

writeEvidence(evidence);

if (!passed) {
  console.error(
    `\nBenchmark FAILED: engine=${resultJson.engine}, status=${resultJson.status}. ` +
      'The UI must keep showing "Local setup required".'
  );
  console.error(JSON.stringify(resultJson.warnings ?? [], null, 2));
  process.exit(1);
}

console.log('\nMODFLOW 6 execution benchmark PASSED (real modflow6 engine).');
console.log('Next: document calibration/validation before enabling reporting claims.');
