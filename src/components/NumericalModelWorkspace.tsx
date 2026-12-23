import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  FlaskConical,
  Gauge,
  Info,
  Play,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { ModflowConfig, ModflowPumpingWell, ModflowRunResult, ModflowStatus } from '../types';
import {
  checkModflowStatus,
  createDefaultModflowConfig,
  createDefaultPumpingWell,
  downloadModflowModelJson,
  downloadModflowRequirements,
  downloadModflowScript,
  loadLocalModflowConfig,
  runModflowModel,
  saveLocalModflowConfig,
  validateModflowConfig,
} from '../lib/modflow';
import HeadMap from './HeadMap';
import ModelTimeseriesChart from './ModelTimeseriesChart';

function formatNumber(value: number | null | undefined, decimals = 2): string {
  if (value === null || value === undefined || !isFinite(value)) return '—';
  return value.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function fieldNumber(value: string, fallback: number): number {
  const parsed = Number(value);
  return isFinite(parsed) ? parsed : fallback;
}

function EngineBadge({ engine }: { engine: ModflowRunResult['engine'] }) {
  return engine === 'modflow6' ? (
    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-bold text-emerald-700">
      <CheckCircle2 size={11} />
      MODFLOW 6 / FloPy
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-[10px] font-bold text-sky-700">
      <Cpu size={11} />
      NumPy preview solver
    </span>
  );
}

function StatusFlag({ label, available }: { label: string; available: boolean }) {
  return (
    <div className={`rounded-lg border px-2.5 py-2 ${available ? 'border-emerald-200 bg-emerald-50' : 'border-slate-200 bg-slate-50'}`}>
      <span className="block text-[9px] uppercase tracking-wider font-bold text-slate-400">{label}</span>
      <span className={`flex items-center gap-1 text-[11px] font-semibold ${available ? 'text-emerald-700' : 'text-slate-500'}`}>
        <span className={`w-1.5 h-1.5 rounded-full ${available ? 'bg-emerald-500' : 'bg-slate-300'}`} />
        {available ? 'Available' : 'Unavailable'}
      </span>
    </div>
  );
}

export default function NumericalModelWorkspace() {
  const [config, setConfig] = useState<ModflowConfig>(
    () => loadLocalModflowConfig() ?? createDefaultModflowConfig()
  );
  const [status, setStatus] = useState<ModflowStatus | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<ModflowRunResult | null>(null);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error' | 'info'; text: string } | null>(null);
  const runToken = useRef(0);

  useEffect(() => {
    saveLocalModflowConfig(config);
  }, [config]);

  useEffect(() => {
    let active = true;
    setStatusBusy(true);
    checkModflowStatus()
      .then((state) => {
        if (active) setStatus(state);
      })
      .finally(() => {
        if (active) setStatusBusy(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const issues = useMemo(() => validateModflowConfig(config), [config]);
  const firstIssue = (field: string) => issues.find((issue) => issue.field === field)?.message;
  const modflowReady = Boolean(
    status?.pythonAvailable && status?.flopyAvailable && status?.modflow6Available && status?.benchmarkPassed
  );

  const updateConfig = (patch: Partial<ModflowConfig>) => {
    setConfig((previous) => ({ ...previous, ...patch, updatedAt: new Date().toISOString() }));
  };

  const updateWell = (id: string, patch: Partial<ModflowPumpingWell>) => {
    updateConfig({
      pumpingWells: config.pumpingWells.map((well) => (well.id === id ? { ...well, ...patch } : well)),
    });
  };

  const addWell = () => {
    updateConfig({ pumpingWells: [...config.pumpingWells, createDefaultPumpingWell(config.pumpingWells.length)] });
  };

  const removeWell = (id: string) => {
    updateConfig({ pumpingWells: config.pumpingWells.filter((well) => well.id !== id) });
  };

  const refreshStatus = async () => {
    setStatusBusy(true);
    try {
      setStatus(await checkModflowStatus());
    } finally {
      setStatusBusy(false);
    }
  };

  const handleRun = async () => {
    const validation = validateModflowConfig(config);
    if (validation.length > 0) {
      setMessage({ tone: 'error', text: validation[0].message });
      return;
    }
    const token = runToken.current + 1;
    runToken.current = token;
    setRunning(true);
    setMessage({ tone: 'info', text: 'Running transient groundwater flow simulation…' });
    try {
      const runResult = await runModflowModel(config);
      if (runToken.current !== token) return;
      setResult(runResult);
      setMessage({
        tone: 'ok',
        text: `${runResult.message} Completed in ${(runResult.elapsedMs / 1000).toFixed(1)} s.`,
      });
      if (!status?.flopyAvailable) {
        refreshStatus();
      }
    } catch (error) {
      if (runToken.current !== token) return;
      setMessage({
        tone: 'error',
        text:
          error instanceof Error
            ? error.message
            : 'The groundwater model could not be run. Check the Python API server.',
      });
    } finally {
      if (runToken.current === token) setRunning(false);
    }
  };

  const resetModel = () => {
    setConfig(createDefaultModflowConfig());
    setResult(null);
    setMessage({ tone: 'info', text: 'Sample model configuration restored.' });
  };

  const apiOffline = status !== null && !status.pythonAvailable;
  const summary = result?.summary;

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1.5 max-w-2xl">
            <h2 className="font-display font-bold text-slate-900 text-lg flex items-center gap-2">
              <FlaskConical size={18} className="text-violet-600" />
              Python groundwater flow modelling lab
            </h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Configure a single-layer transient groundwater flow model and run it through the local Python bridge. When FloPy and a MODFLOW 6 executable are available, the same configuration is run with MODFLOW 6; otherwise the built-in NumPy finite-difference preview solver is used.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={refreshStatus}
              disabled={statusBusy}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors disabled:opacity-50"
            >
              <RefreshCw size={13} className={statusBusy ? 'animate-spin' : ''} />
              Check environment
            </button>
            <button
              type="button"
              onClick={() => downloadModflowScript()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
            >
              <Download size={13} />
              Download Python runner
            </button>
            <button
              type="button"
              onClick={() => downloadModflowRequirements()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
            >
              <Download size={13} />
              requirements.txt
            </button>
          </div>
        </div>

        {modflowReady ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-[11px] text-emerald-900 leading-relaxed">
            <p className="font-bold flex items-center gap-1.5">
              <CheckCircle2 size={13} /> MODFLOW 6 benchmark passed
            </p>
            <p className="mt-1">
              This deployment has FloPy, MODFLOW 6, and a passed execution benchmark. Simulated heads still require
              site calibration and hydrogeological review before reporting.
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] text-amber-900 leading-relaxed">
            <p className="font-bold flex items-center gap-1.5">
              <AlertTriangle size={13} /> Local setup required
            </p>
            <p className="mt-1">
              The model API must provide Python, FloPy, MODFLOW 6, and a passed execution benchmark. Until then, use
              the preview solver for screening only and do not present results as MODFLOW-validated.
            </p>
          </div>
        )}

        {message && (
          <div
            className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs ${
              message.tone === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : message.tone === 'error'
                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                  : 'border-sky-200 bg-sky-50 text-sky-700'
            }`}
          >
            {message.tone === 'error' ? <AlertTriangle size={14} /> : message.tone === 'ok' ? <CheckCircle2 size={14} /> : <Info size={14} />}
            <span>{message.text}</span>
          </div>
        )}

        <div className="grid grid-cols-1 xl:grid-cols-[400px_1fr] gap-5">
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                <Gauge size={13} />
                Model definition
              </h3>
              <label className="block space-y-1">
                <span className="text-[10px] text-slate-500">Model name</span>
                <input
                  value={config.name}
                  onChange={(event) => updateConfig({ name: event.target.value })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:border-violet-400"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[10px] text-slate-500">Columns (nx)</span>
                  <input
                    type="number"
                    min={5}
                    max={80}
                    value={config.gridNx}
                    onChange={(event) => updateConfig({ gridNx: Math.round(fieldNumber(event.target.value, config.gridNx)) })}
                    className={`w-full rounded-lg border bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 outline-none focus:border-violet-400 ${firstIssue('gridNx') ? 'border-rose-300' : 'border-slate-200'}`}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] text-slate-500">Rows (ny)</span>
                  <input
                    type="number"
                    min={5}
                    max={80}
                    value={config.gridNy}
                    onChange={(event) => updateConfig({ gridNy: Math.round(fieldNumber(event.target.value, config.gridNy)) })}
                    className={`w-full rounded-lg border bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 outline-none focus:border-violet-400 ${firstIssue('gridNy') ? 'border-rose-300' : 'border-slate-200'}`}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] text-slate-500">Cell width dx (m)</span>
                  <input
                    type="number"
                    min={1}
                    value={config.dxM}
                    onChange={(event) => updateConfig({ dxM: fieldNumber(event.target.value, config.dxM) })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 outline-none focus:border-violet-400"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] text-slate-500">Cell width dy (m)</span>
                  <input
                    type="number"
                    min={1}
                    value={config.dyM}
                    onChange={(event) => updateConfig({ dyM: fieldNumber(event.target.value, config.dyM) })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 outline-none focus:border-violet-400"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] text-slate-500">Simulation (days)</span>
                  <input
                    type="number"
                    min={1}
                    value={config.simulationDays}
                    onChange={(event) => updateConfig({ simulationDays: Math.round(fieldNumber(event.target.value, config.simulationDays)) })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 outline-none focus:border-violet-400"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] text-slate-500">Time steps</span>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={config.timeSteps}
                    onChange={(event) => updateConfig({ timeSteps: Math.round(fieldNumber(event.target.value, config.timeSteps)) })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 outline-none focus:border-violet-400"
                  />
                </label>
              </div>
              <div className="text-[10px] text-slate-400">
                Domain: {formatNumber(config.gridNx * config.dxM, 0)} m × {formatNumber(config.gridNy * config.dyM, 0)} m · {config.gridNx * config.gridNy} cells
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">Aquifer parameters</h3>
              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[10px] text-slate-500">K (m/day)</span>
                  <input
                    type="number"
                    min={0.000001}
                    step="0.01"
                    value={config.hydraulicConductivityMday}
                    onChange={(event) => updateConfig({ hydraulicConductivityMday: fieldNumber(event.target.value, config.hydraulicConductivityMday) })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 outline-none focus:border-violet-400"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] text-slate-500">Thickness (m)</span>
                  <input
                    type="number"
                    min={0.1}
                    value={config.aquiferThicknessM}
                    onChange={(event) => updateConfig({ aquiferThicknessM: fieldNumber(event.target.value, config.aquiferThicknessM) })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 outline-none focus:border-violet-400"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] text-slate-500">Specific yield Sy</span>
                  <input
                    type="number"
                    min={0.001}
                    max={0.6}
                    step="0.001"
                    value={config.specificYield}
                    onChange={(event) => updateConfig({ specificYield: fieldNumber(event.target.value, config.specificYield) })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 outline-none focus:border-violet-400"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] text-slate-500">Specific storage (1/m)</span>
                  <input
                    type="number"
                    min={0}
                    step="0.00001"
                    value={config.specificStoragePerM}
                    onChange={(event) => updateConfig({ specificStoragePerM: fieldNumber(event.target.value, config.specificStoragePerM) })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 outline-none focus:border-violet-400"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] text-slate-500">Initial head (m)</span>
                  <input
                    type="number"
                    value={config.initialHeadM}
                    onChange={(event) => updateConfig({ initialHeadM: fieldNumber(event.target.value, config.initialHeadM) })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 outline-none focus:border-violet-400"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] text-slate-500">Recharge (mm/yr)</span>
                  <input
                    type="number"
                    min={0}
                    value={config.rechargeMmYear}
                    onChange={(event) => updateConfig({ rechargeMmYear: Math.max(0, fieldNumber(event.target.value, config.rechargeMmYear)) })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 outline-none focus:border-violet-400"
                  />
                </label>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">Boundary conditions</h3>
              <div className="grid grid-cols-2 gap-2">
                {(['North', 'South', 'East', 'West'] as const).map((side) => {
                  const key = `boundary${side}` as keyof ModflowConfig;
                  const value = config[key] as 'fixed' | 'noflow';
                  return (
                    <label key={side} className="block space-y-1">
                      <span className="text-[10px] text-slate-500">{side} boundary</span>
                      <select
                        value={value}
                        onChange={(event) =>
                          updateConfig({ [key]: event.target.value } as Partial<ModflowConfig>)
                        }
                        className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] text-slate-700 outline-none focus:border-violet-400"
                      >
                        <option value="noflow">No-flow</option>
                        <option value="fixed">Fixed head</option>
                      </select>
                    </label>
                  );
                })}
              </div>
              <label className="block space-y-1">
                <span className="text-[10px] text-slate-500">Fixed boundary head (m)</span>
                <input
                  type="number"
                  value={config.fixedHeadM}
                  onChange={(event) => updateConfig({ fixedHeadM: fieldNumber(event.target.value, config.fixedHeadM) })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 outline-none focus:border-violet-400"
                />
              </label>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">Pumping stresses</h3>
                <button
                  type="button"
                  onClick={addWell}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 bg-white text-[10px] font-semibold text-slate-600 hover:bg-slate-50"
                >
                  <Plus size={10} />
                  Add well
                </button>
              </div>
              {config.pumpingWells.length === 0 && (
                <p className="text-[10px] text-slate-400">No pumping wells. The model will respond only to recharge and boundaries.</p>
              )}
              <div className="space-y-2">
                {config.pumpingWells.map((well, index) => (
                  <div key={well.id} className="rounded-lg border border-slate-200 bg-white p-2 space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <input
                        value={well.name}
                        onChange={(event) => updateWell(well.id, { name: event.target.value })}
                        className="flex-1 bg-transparent text-[11px] font-semibold text-slate-700 outline-none border-b border-transparent focus:border-violet-400 py-0.5"
                        aria-label={`Pumping well ${index + 1} name`}
                      />
                      <button
                        type="button"
                        onClick={() => removeWell(well.id)}
                        className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        title="Remove pumping well"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <label className="block space-y-0.5">
                        <span className="text-[9px] text-slate-400">X (0-1)</span>
                        <input
                          type="number"
                          min={0}
                          max={1}
                          step="0.01"
                          value={well.xFraction}
                          onChange={(event) => updateWell(well.id, { xFraction: Math.min(1, Math.max(0, fieldNumber(event.target.value, well.xFraction))) })}
                          className="w-full rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-[10px] text-slate-700 outline-none focus:border-violet-400"
                        />
                      </label>
                      <label className="block space-y-0.5">
                        <span className="text-[9px] text-slate-400">Y (0-1)</span>
                        <input
                          type="number"
                          min={0}
                          max={1}
                          step="0.01"
                          value={well.yFraction}
                          onChange={(event) => updateWell(well.id, { yFraction: Math.min(1, Math.max(0, fieldNumber(event.target.value, well.yFraction))) })}
                          className="w-full rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-[10px] text-slate-700 outline-none focus:border-violet-400"
                        />
                      </label>
                      <label className="block space-y-0.5">
                        <span className="text-[9px] text-slate-400">Rate m³/day</span>
                        <input
                          type="number"
                          min={0}
                          value={well.rateM3Day}
                          onChange={(event) => updateWell(well.id, { rateM3Day: Math.max(0, fieldNumber(event.target.value, well.rateM3Day)) })}
                          className="w-full rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-[10px] text-slate-700 outline-none focus:border-violet-400"
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <label className="block space-y-0.5">
                  <span className="text-[10px] text-slate-500">Observation X (0-1)</span>
                  <input
                    type="number"
                    min={0}
                    max={1}
                    step="0.01"
                    value={config.observationX}
                    onChange={(event) => updateConfig({ observationX: Math.min(1, Math.max(0, fieldNumber(event.target.value, config.observationX))) })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 outline-none focus:border-violet-400"
                  />
                </label>
                <label className="block space-y-0.5">
                  <span className="text-[10px] text-slate-500">Observation Y (0-1)</span>
                  <input
                    type="number"
                    min={0}
                    max={1}
                    step="0.01"
                    value={config.observationY}
                    onChange={(event) => updateConfig({ observationY: Math.min(1, Math.max(0, fieldNumber(event.target.value, config.observationY))) })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 outline-none focus:border-violet-400"
                  />
                </label>
              </div>
            </div>

            {issues.length > 0 && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 space-y-1">
                <span className="text-[10px] uppercase tracking-wider font-bold text-rose-600">Configuration issues</span>
                {issues.slice(0, 4).map((issue) => (
                  <p key={issue.field + issue.message} className="text-[10px] text-rose-700">
                    {issue.message}
                  </p>
                ))}
                {issues.length > 4 && <p className="text-[10px] text-rose-500">+{issues.length - 4} more</p>}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleRun}
                disabled={running || issues.length > 0}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-violet-600 text-white text-xs font-bold hover:bg-violet-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed shadow-xs"
              >
                {running ? <RefreshCw size={14} className="animate-spin" /> : <Play size={14} />}
                {running ? 'Running model…' : 'Run groundwater model'}
              </button>
              <button
                type="button"
                onClick={() => downloadModflowModelJson(config)}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
              >
                <Download size={13} />
                Download model JSON
              </button>
              <button
                type="button"
                onClick={resetModel}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
              >
                <RefreshCw size={13} />
                Reset sample
              </button>
            </div>
          </div>

          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                  <Cpu size={13} />
                  Python model environment
                </h3>
                <span className="text-[10px] text-slate-400">
                  {statusBusy ? 'Checking…' : status?.pythonVersion ? `Python ${status.pythonVersion}` : 'API bridge'}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                <StatusFlag label="Python API" available={Boolean(status?.pythonAvailable)} />
                <StatusFlag label="NumPy" available={Boolean(status?.numpyAvailable)} />
                <StatusFlag label="SciPy" available={Boolean(status?.scipyAvailable)} />
                <StatusFlag label="FloPy" available={Boolean(status?.flopyAvailable)} />
                <StatusFlag label="MODFLOW 6" available={Boolean(status?.modflow6Available)} />
                <StatusFlag label="Benchmark" available={Boolean(status?.benchmarkPassed)} />
              </div>
              {status?.engineNotes && status.engineNotes.length > 0 && (
                <div className="space-y-1">
                  {status.engineNotes.map((note) => (
                    <p key={note} className="flex items-start gap-1.5 text-[10px] text-slate-500">
                      <Info size={10} className="shrink-0 mt-0.5 text-slate-400" />
                      {note}
                    </p>
                  ))}
                </div>
              )}
              {apiOffline && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[10px] text-amber-800 leading-relaxed">
                  Start the model API with <code className="font-mono bg-amber-100 px-1 rounded">npm run server</code> (or <code className="font-mono bg-amber-100 px-1 rounded">npm run dev:api</code>) alongside the Vite dev server. To use MODFLOW 6, install FloPy and place a <code className="font-mono bg-amber-100 px-1 rounded">modflow6</code> executable on PATH.
                </div>
              )}
              {!status?.flopyAvailable && (
                <div className="rounded-lg border border-violet-200 bg-violet-50 p-2.5 text-[10px] text-violet-800 leading-relaxed">
                  Install the optional modelling stack with <code className="font-mono bg-violet-100 px-1 rounded">pip install flopy numpy scipy</code>. The preview solver works without FloPy and uses the installed NumPy/SciPy stack.
                </div>
              )}
            </div>

            {result ? (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="rounded-xl border border-slate-200 bg-white p-3.5">
                    <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400">Engine</span>
                    <div className="mt-1.5">
                      <EngineBadge engine={result.engine} />
                    </div>
                  </div>
                  <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3.5">
                    <span className="text-[10px] uppercase tracking-wider font-bold text-sky-500">Final observation head</span>
                    <div className="font-mono font-bold text-sky-800 text-xl mt-1">{formatNumber(summary?.finalObservationHeadM, 3)}</div>
                    <span className="text-[10px] text-sky-600">m (initial {formatNumber(summary?.initialHeadM, 2)} m)</span>
                  </div>
                  <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3.5">
                    <span className="text-[10px] uppercase tracking-wider font-bold text-rose-500">Max drawdown (final field)</span>
                    <div className="font-mono font-bold text-rose-800 text-xl mt-1">{formatNumber(summary?.maxDrawdownM, 3)}</div>
                    <span className="text-[10px] text-rose-600">max initial−head over grid at end; obs max over time {formatNumber(summary?.maxObservationDrawdownM ?? summary?.maxDrawdownM, 3)} m</span>
                  </div>
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
                    <span className="text-[10px] uppercase tracking-wider font-bold text-emerald-600">Max head rise</span>
                    <div className="font-mono font-bold text-emerald-800 text-xl mt-1">{formatNumber(summary?.maxRiseM ?? 0, 3)}</div>
                    <span className="text-[10px] text-emerald-700">m above initial head</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                    <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400">Mean head change</span>
                    <div className="font-mono font-bold text-slate-800 text-base mt-0.5">{formatNumber(summary?.meanHeadChangeM ?? 0, 3)} m</div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                    <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400">Head range</span>
                    <div className="font-mono font-bold text-slate-800 text-sm mt-1.5">{formatNumber(summary?.minHeadM, 2)} – {formatNumber(summary?.maxHeadM, 2)} m</div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                    <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400">Recharge volume</span>
                    <div className="font-mono font-bold text-slate-800 text-base mt-0.5">{formatNumber(summary?.rechargeVolumeM3, 0)} m³</div>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                    <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400">Pumping volume</span>
                    <div className="font-mono font-bold text-slate-800 text-base mt-0.5">{formatNumber(summary?.pumpingVolumeM3, 0)} m³</div>
                  </div>
                </div>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                    <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400">Storage change (ΔS)</span>
                    <div className="font-mono font-bold text-slate-800 text-base mt-0.5">{summary?.storageChangeM3 == null ? '—' : `${formatNumber(summary.storageChangeM3, 0)} m³`}</div>
                    <span className="text-[10px] text-slate-500">{result.engine === 'modflow6' ? 'actual MF6 budget' : 'model estimate'}</span>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                    <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400">Mass-balance error</span>
                    <div className="font-mono font-bold text-slate-800 text-base mt-0.5">{summary?.massBalanceErrorPct == null ? '—' : `${formatNumber(summary.massBalanceErrorPct, 4)}%`}</div>
                    <span className="text-[10px] text-slate-500">{summary?.massBalanceErrorM3 == null ? '' : `residual (IN−OUT) ${formatNumber(summary.massBalanceErrorM3, 2)} m³`}</span>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                    <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400">Boundary in / out</span>
                    <div className="font-mono font-bold text-slate-800 text-sm mt-1.5">{summary?.boundaryInflowM3 == null ? '—' : `${formatNumber(summary.boundaryInflowM3, 0)} / ${formatNumber(summary.boundaryOutflowM3 ?? 0, 0)} m³`}</div>
                    <span className="text-[10px] text-slate-500">{summary?.boundaryInflowM3 == null ? '' : `net ${( (summary.boundaryInflowM3 ?? 0) - (summary.boundaryOutflowM3 ?? 0)) >= 0 ? '+' : ''}${formatNumber((summary.boundaryInflowM3 ?? 0) - (summary.boundaryOutflowM3 ?? 0), 0)} m³`}</span>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                    <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400">Active / fixed cells</span>
                    <div className="font-mono font-bold text-slate-800 text-base mt-0.5">{summary?.activeCells ?? '—'} / {summary?.fixedCells ?? '—'}</div>
                  </div>
                </div>
                {(summary?.storageSyM3 != null || summary?.storageSsM3 != null || summary?.storageChangeEstimateM3 != null) && (
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="rounded-xl border border-slate-200 bg-white p-3">
                      <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400">SY storage (actual)</span>
                      <div className="font-mono font-bold text-slate-800 text-base mt-0.5">{summary?.storageSyM3 == null ? '—' : `${formatNumber(summary.storageSyM3, 0)} m³`}</div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-3">
                      <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400">SS storage (actual)</span>
                      <div className="font-mono font-bold text-slate-800 text-base mt-0.5">{summary?.storageSsM3 == null ? '—' : `${formatNumber(summary.storageSsM3, 0)} m³`}</div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-3">
                      <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400">ΔS estimate (Sy×Δh×A)</span>
                      <div className="font-mono font-bold text-slate-800 text-base mt-0.5">{summary?.storageChangeEstimateM3 == null ? '—' : `${formatNumber(summary.storageChangeEstimateM3, 0)} m³`}</div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-white p-3">
                      <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400">Engine/source</span>
                      <div className="font-mono font-bold text-slate-800 text-xs mt-1">{result.engine === 'modflow6' ? 'MODFLOW 6 CBC+HDS' : 'NumPy preview (no MF6)'}</div>
                    </div>
                  </div>
                )}

                {result.engine === 'numpy-preview' && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[10px] text-amber-800 leading-relaxed">
                    This run used the built-in NumPy finite-difference preview solver, not MODFLOW 6. Results are a screening approximation and must not be described as MODFLOW-validated.
                  </div>
                )}

                {result.warnings && result.warnings.length > 0 && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-1.5">
                    <span className="text-[10px] uppercase tracking-wider font-bold text-amber-700 flex items-center gap-1">
                      <AlertTriangle size={11} />
                      Model caveats
                    </span>
                    {result.warnings.map((warning) => (
                      <p key={warning} className="text-[10px] text-amber-800 leading-relaxed">{warning}</p>
                    ))}
                  </div>
                )}

                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                      <Activity size={13} />
                      Simulated results
                    </h3>
                    <span className="text-[10px] text-slate-400">{config.gridNx} × {config.gridNy} grid · {config.timeSteps} steps</span>
                  </div>
                  <HeadMap
                    heads={result.heads ?? []}
                    nx={result.grid?.nx ?? config.gridNx}
                    ny={result.grid?.ny ?? config.gridNy}
                    initialHeadM={config.initialHeadM}
                    pumpingWells={config.pumpingWells}
                    observationX={config.observationX}
                    observationY={config.observationY}
                  />
                  <ModelTimeseriesChart
                    points={result.timeseries ?? []}
                    initialHeadM={config.initialHeadM}
                  />
                </div>
              </>
            ) : (
              <div className="bg-white border border-dashed border-slate-300 rounded-xl p-8 min-h-[420px] flex flex-col items-center justify-center text-center space-y-3">
                <div className="w-14 h-14 rounded-2xl bg-violet-50 border border-violet-200 flex items-center justify-center text-violet-500">
                  <Cpu size={26} />
                </div>
                <div>
                  <h3 className="font-display font-bold text-slate-700 text-sm">No model run yet</h3>
                  <p className="text-xs text-slate-400 max-w-sm mt-1 leading-relaxed">
                    Configure the grid, aquifer parameters, boundary conditions and pumping stresses, then run the transient groundwater flow model. Results will show a head map and observation hydrograph.
                  </p>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-[10px] text-slate-500 max-w-sm space-y-1">
                  <p className="font-semibold text-slate-600">Model equation used by the preview solver</p>
                  <p className="font-mono">Sy · ∂h/∂t = ∇·(T∇h) + R − Q</p>
                  <p>Linearized finite-difference / finite-volume approximation with fixed-head and no-flow boundaries.</p>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 flex items-start gap-2.5">
          <Info size={16} className="text-amber-600 shrink-0 mt-0.5" />
          <p className="text-[11px] text-amber-800 leading-relaxed">
            A groundwater flow model requires a conceptual hydrogeological model, spatial discretisation, boundary conditions, initial conditions and calibration data. This lab is a screening tool, not a calibrated site model. Do not use simulated heads for design or regulatory decisions without professional review.
          </p>
        </div>
      </div>
    </div>
  );
}
