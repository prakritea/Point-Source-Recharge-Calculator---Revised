import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Copy,
  Download,
  Info,
  Plus,
  RefreshCw,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import type { ScenarioDefinition, ScenarioSet } from '../types';
import type { ScenarioBase } from '../lib/scenarios';
import {
  SCENARIO_COLORS,
  computeScenarioResults,
  createSampleScenarioSet,
  createScenarioFromBase,
  exportScenarioComparison,
  loadLocalScenarioSet,
  saveLocalScenarioSet,
} from '../lib/scenarios';

interface ScenarioSimulatorProps {
  base: ScenarioBase;
}

interface StatusMessage {
  tone: 'ok' | 'error' | 'info';
  text: string;
}

function formatNumber(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || !isFinite(value)) return '—';
  return value.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function formatSigned(value: number, decimals = 1): string {
  return `${value > 0 ? '+' : ''}${value.toFixed(decimals)}`;
}

function fieldNumber(value: string, fallback: number): number {
  const parsed = Number(value);
  return isFinite(parsed) ? parsed : fallback;
}

export default function ScenarioSimulator({ base }: ScenarioSimulatorProps) {
  const [set, setSet] = useState<ScenarioSet>(() => {
    const saved = loadLocalScenarioSet();
    if (saved) return saved;
    const now = new Date().toISOString();
    return {
      id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `set-${Date.now()}`,
      name: 'Recharge scenarios',
      createdAt: now,
      updatedAt: now,
      scenarios: [createScenarioFromBase(base, 'Current inputs', 0)],
    };
  });
  const [status, setStatus] = useState<StatusMessage | null>(null);

  useEffect(() => {
    if (set.name.toLowerCase().includes('demonstration')) return;
    saveLocalScenarioSet(set);
  }, [set]);

  const results = useMemo(() => computeScenarioResults(set), [set]);
  const baseline = results[0] ?? null;
  const peak = results.reduce<null | (typeof results)[number]>(
    (best, item) => (best === null || item.totalRechargeM3 > best.totalRechargeM3 ? item : best),
    null
  );
  const bestDelta = results.reduce<null | (typeof results)[number]>(
    (best, item) => (best === null || item.totalDeltaM3 > best.totalDeltaM3 ? item : best),
    null
  );
  const totalStructures = results.reduce((sum, item) => sum + item.structureCount, 0);

  const updateSet = (updater: (previous: ScenarioSet) => ScenarioSet) => {
    setSet((previous) => ({ ...updater(previous), updatedAt: new Date().toISOString() }));
  };

  const updateScenario = (id: string, patch: Partial<ScenarioDefinition>) => {
    updateSet((previous) => ({
      ...previous,
      scenarios: previous.scenarios.map((scenario) =>
        scenario.id === id ? { ...scenario, ...patch } : scenario
      ),
    }));
  };

  const addScenario = () => {
    const nextIndex = set.scenarios.length;
    const last = set.scenarios[nextIndex - 1];
    const scenario = createScenarioFromBase(base, `Scenario ${String.fromCharCode(65 + Math.max(0, nextIndex - 1))}`, nextIndex);
    updateSet((previous) => ({
      ...previous,
      scenarios: [
        ...previous.scenarios,
        {
          ...scenario,
          structureCount: last ? Math.max(1, last.structureCount + 5) : 5,
          specificYield: last?.specificYield ?? scenario.specificYield,
          netRiseM: last?.netRiseM ?? scenario.netRiseM,
          apportionmentPct: last?.apportionmentPct ?? scenario.apportionmentPct,
          areaInfluenceM2: last?.areaInfluenceM2 ?? scenario.areaInfluenceM2,
        },
      ],
    }));
  };

  const duplicateScenario = (scenario: ScenarioDefinition) => {
    updateSet((previous) => ({
      ...previous,
      scenarios: [
        ...previous.scenarios,
        {
          ...scenario,
          id: `scenario-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          name: `${scenario.name} copy`,
          color: SCENARIO_COLORS[previous.scenarios.length % SCENARIO_COLORS.length],
        },
      ],
    }));
  };

  const removeScenario = (id: string) => {
    if (set.scenarios.length <= 1) return;
    updateSet((previous) => ({
      ...previous,
      scenarios: previous.scenarios.filter((scenario) => scenario.id !== id),
    }));
  };

  const applyCalculatorValues = () => {
    updateSet((previous) => ({
      ...previous,
      scenarios: previous.scenarios.map((scenario) => ({
        ...scenario,
        specificYield: base.specificYield,
        netRiseM: base.netRiseM,
        apportionmentPct: base.apportionmentPct,
        areaInfluenceM2: base.areaInfluenceM2,
        rechargePerStructureOverrideM3: null,
      })),
    }));
    setStatus({ tone: 'ok', text: 'All scenarios now use the current calculator parameters.' });
  };

  const resetSample = () => {
    if (!window.confirm('Replace current scenarios with DEMONSTRATION DATA (synthetic, not for reporting)?')) return;
    setSet(createSampleScenarioSet(base));
    setStatus({ tone: 'info', text: 'DEMONSTRATION scenarios loaded (synthetic). Replace with project-specific assumptions before reporting.' });
  };

  const handleExport = async () => {
    if (set.name.toLowerCase().includes('demonstration')) {
      setStatus({ tone: 'error', text: 'Demonstration data cannot be exported for reporting. Replace it with project scenarios.' });
      return;
    }
    try {
      await exportScenarioComparison(set);
      setStatus({ tone: 'ok', text: 'Scenario comparison workbook downloaded.' });
    } catch (error) {
      setStatus({
        tone: 'error',
        text: error instanceof Error ? error.message : 'Could not export the scenario workbook.',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1.5 max-w-2xl">
            <h2 className="font-display font-bold text-slate-900 text-lg flex items-center gap-2">
              <BarChart3 size={18} className="text-sky-600" />
              What-if storage-change scenario simulator
            </h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Compare engineering scenarios by varying structure counts, specific yield, groundwater-level change, assumed contribution, and area of influence. The baseline is the first scenario in the list.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={applyCalculatorValues}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
            >
              <RefreshCw size={13} />
              Apply calculator values
            </button>
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
            >
              <Download size={13} />
              Export comparison
            </button>
          </div>
        </div>

        {status && (
          <div
            className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs ${
              status.tone === 'ok'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : status.tone === 'error'
                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                  : 'border-sky-200 bg-sky-50 text-sky-700'
            }`}
          >
            {status.tone === 'error' ? <AlertTriangle size={14} /> : <CheckCircle2 size={14} />}
            <span>{status.text}</span>
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
            <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400">Baseline</span>
            <div className="font-mono font-bold text-slate-900 text-xl mt-1">
              {formatNumber(baseline?.totalRechargeM3 ?? null, 0)}
            </div>
            <span className="text-[10px] text-slate-500">m³ · {baseline?.structureCount ?? 0} structures</span>
          </div>
          <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3.5">
            <span className="text-[10px] uppercase tracking-wider font-bold text-sky-500">Highest total</span>
            <div className="font-mono font-bold text-sky-800 text-xl mt-1">
              {formatNumber(peak?.totalRechargeM3 ?? null, 0)}
            </div>
            <span className="text-[10px] text-sky-600 truncate block">{peak?.name ?? '—'}</span>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
            <span className="text-[10px] uppercase tracking-wider font-bold text-emerald-600">Largest increase</span>
            <div className="font-mono font-bold text-emerald-800 text-xl mt-1">
              {bestDelta ? formatSigned(bestDelta.totalDeltaM3, 0) : '—'}
            </div>
            <span className="text-[10px] text-emerald-600">m³ vs baseline</span>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400">Scenarios / structures</span>
            <div className="font-mono font-bold text-slate-900 text-xl mt-1">
              {results.length} / {totalStructures}
            </div>
            <span className="text-[10px] text-slate-500">across this comparison</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-[1100px] w-full text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="text-left font-semibold px-3 py-2.5">Scenario</th>
                  <th className="text-right font-semibold px-2 py-2.5">Structures</th>
                  <th className="text-right font-semibold px-2 py-2.5">Sy</th>
                  <th className="text-right font-semibold px-2 py-2.5">Δh (m)</th>
                  <th className="text-right font-semibold px-2 py-2.5">Assumed contrib. %</th>
                  <th className="text-right font-semibold px-2 py-2.5">Area (m²)</th>
                  <th className="text-right font-semibold px-2 py-2.5">Override Q/struct.</th>
                  <th className="text-right font-semibold px-2 py-2.5">Q/struct. (m³)</th>
                  <th className="text-right font-semibold px-2 py-2.5">Total storage change (m³)</th>
                  <th className="text-right font-semibold px-2 py-2.5">Δ vs baseline</th>
                  <th className="text-center font-semibold px-2 py-2.5">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {results.map((result, index) => (
                  <tr key={result.id} className={index === 0 ? 'bg-slate-50/50' : 'bg-white'}>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: result.color }} />
                        <input
                          value={result.name}
                          onChange={(event) => updateScenario(result.id, { name: event.target.value })}
                          className="w-36 bg-transparent font-semibold text-slate-800 outline-none border-b border-transparent focus:border-sky-400 py-0.5"
                          aria-label={`Name for scenario ${index + 1}`}
                        />
                      </div>
                      <span className="text-[10px] text-slate-400 ml-4">
                        {index === 0 ? 'Baseline scenario' : `Change ${result.changePct === null ? '—' : formatSigned(result.changePct, 1) + '%'}`}
                      </span>
                    </td>
                    <td className="px-2 py-2.5 text-right">
                      <input
                        type="number"
                        min={0}
                        value={result.structureCount}
                        onChange={(event) =>
                          updateScenario(result.id, {
                            structureCount: Math.max(0, Math.round(fieldNumber(event.target.value, result.structureCount))),
                          })
                        }
                        className="w-16 rounded-md border border-slate-200 bg-white px-2 py-1 text-right font-mono text-slate-700 outline-none focus:border-sky-400"
                      />
                    </td>
                    <td className="px-2 py-2.5 text-right">
                      <input
                        type="number"
                        step="0.0001"
                        value={result.specificYield}
                        onChange={(event) =>
                          updateScenario(result.id, {
                            specificYield: Math.min(1, Math.max(0, fieldNumber(event.target.value, result.specificYield))),
                          })
                        }
                        className="w-20 rounded-md border border-slate-200 bg-white px-2 py-1 text-right font-mono text-slate-700 outline-none focus:border-sky-400"
                      />
                    </td>
                    <td className="px-2 py-2.5 text-right">
                      <input
                        type="number"
                        step="0.1"
                        value={result.netRiseM}
                        onChange={(event) =>
                          updateScenario(result.id, {
                            netRiseM: Math.max(0, fieldNumber(event.target.value, result.netRiseM)),
                          })
                        }
                        className="w-16 rounded-md border border-slate-200 bg-white px-2 py-1 text-right font-mono text-slate-700 outline-none focus:border-sky-400"
                      />
                    </td>
                    <td className="px-2 py-2.5 text-right">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={result.apportionmentPct}
                        onChange={(event) =>
                          updateScenario(result.id, {
                            apportionmentPct: Math.min(100, Math.max(0, fieldNumber(event.target.value, result.apportionmentPct))),
                          })
                        }
                        className="w-16 rounded-md border border-slate-200 bg-white px-2 py-1 text-right font-mono text-slate-700 outline-none focus:border-sky-400"
                      />
                    </td>
                    <td className="px-2 py-2.5 text-right">
                      <input
                        type="number"
                        min={0}
                        value={result.areaInfluenceM2}
                        onChange={(event) =>
                          updateScenario(result.id, {
                            areaInfluenceM2: Math.max(0, fieldNumber(event.target.value, result.areaInfluenceM2)),
                          })
                        }
                        className="w-24 rounded-md border border-slate-200 bg-white px-2 py-1 text-right font-mono text-slate-700 outline-none focus:border-sky-400"
                      />
                    </td>
                    <td className="px-2 py-2.5 text-right">
                      <input
                        type="number"
                        min={0}
                        placeholder="auto"
                        value={result.rechargePerStructureOverrideM3 ?? ''}
                        onChange={(event) =>
                          updateScenario(result.id, {
                            rechargePerStructureOverrideM3:
                              event.target.value.trim() === ''
                                ? null
                                : Math.max(0, fieldNumber(event.target.value, 0)),
                          })
                        }
                        className="w-20 rounded-md border border-slate-200 bg-white px-2 py-1 text-right font-mono text-slate-700 outline-none focus:border-sky-400 placeholder:text-slate-300"
                      />
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-slate-600">
                      {formatNumber(result.rechargePerStructureM3, 1)}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono font-bold text-slate-900">
                      {formatNumber(result.totalRechargeM3, 1)}
                    </td>
                    <td
                      className={`px-2 py-2.5 text-right font-mono font-semibold ${
                        result.totalDeltaM3 > 0 ? 'text-emerald-600' : result.totalDeltaM3 < 0 ? 'text-rose-600' : 'text-slate-400'
                      }`}
                    >
                      {index === 0 ? '—' : `${formatSigned(result.totalDeltaM3, 1)} (${result.changePct === null ? '—' : formatSigned(result.changePct, 1) + '%'})`}
                    </td>
                    <td className="px-2 py-2.5">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => duplicateScenario(result)}
                          className="p-1.5 rounded-md text-slate-400 hover:text-sky-600 hover:bg-sky-50 transition-colors"
                          title="Duplicate scenario"
                        >
                          <Copy size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeScenario(result.id)}
                          disabled={set.scenarios.length <= 1}
                          className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                          title="Delete scenario"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-3 py-2">
            <span className="text-[10px] text-slate-400">
              Q/struct = Sy × (Δh × assumed contribution / 100) × Area. A manual override replaces the formula result.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={resetSample}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-[11px] font-semibold text-slate-500 hover:bg-white hover:text-slate-700 border border-transparent hover:border-slate-200"
              >
                <RefreshCw size={11} />
                Load demo data
              </button>
              <button
                type="button"
                onClick={addScenario}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white border border-slate-200 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
              >
                <Plus size={11} />
                Add scenario
              </button>
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
              <TrendingUp size={15} className="text-emerald-600" />
              Indicative storage change by scenario
            </h3>
            <span className="text-[10px] text-slate-400">m³ per year</span>
          </div>
          <div className="space-y-2.5">
            {results.map((result, index) => {
              const maxTotal = Math.max(1, ...results.map((item) => item.totalRechargeM3));
              const width = Math.max(1.5, (result.totalRechargeM3 / maxTotal) * 100);
              return (
                <div key={`bar-${result.id}`} className="grid grid-cols-[150px_1fr_120px] items-center gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: result.color }} />
                    <span className="text-[11px] font-medium text-slate-600 truncate">{result.name}</span>
                  </div>
                  <div className="h-5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${width}%`, backgroundColor: result.color }}
                      title={`${result.name}: ${formatNumber(result.totalRechargeM3, 1)} m³`}
                    />
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-[11px] font-bold text-slate-800">{formatNumber(result.totalRechargeM3, 0)} m³</div>
                    <div className={`text-[9px] font-medium ${result.totalDeltaM3 > 0 ? 'text-emerald-600' : result.totalDeltaM3 < 0 ? 'text-rose-600' : 'text-slate-400'}`}>
                      {index === 0 ? 'baseline' : `${formatSigned(result.changePct ?? 0, 1)}%`}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 flex items-start gap-2.5">
          <Info size={16} className="text-amber-600 shrink-0 mt-0.5" />
          <p className="text-[11px] text-amber-800 leading-relaxed">
            Scenario totals are volumetric screening estimates based on the CGWB formula. They do not simulate groundwater heads, pumping interference, boundary conditions or aquifer heterogeneity. Use the Numerical Model tab for a transient head simulation.
          </p>
        </div>
      </div>
    </div>
  );
}
