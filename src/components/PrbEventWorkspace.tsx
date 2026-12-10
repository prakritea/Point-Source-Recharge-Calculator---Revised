import React, { useMemo, useState } from 'react';
import { AlertTriangle, Download, Droplets, Play, RefreshCw, Upload } from 'lucide-react';
import {
  PRB_DEMO_CSV,
  PRB_DEMO_LAYERS,
  PRB_DEMO_SETTINGS,
  parseCSV,
  parseLayers,
  simulate,
  type PrbSimulationResult,
} from '../lib/prbEventModel';

type Mode = 'demo' | 'working' | 'field';
const modeText: Record<Mode, string> = {
  demo: 'Synthetic demonstration. Do not use these inputs or outputs for reporting.',
  working: 'Modified demonstration. Replace every synthetic value before using field data.',
  field: 'User-entered inputs. This run is a screening estimate, not verified field recharge.',
};

const fmt = (x: number, d = 0) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: d }).format(x);
const numStr = (v: unknown) => (v === null || v === undefined ? '' : String(v));

function downloadText(name: string, contents: string) {
  const a = document.createElement('a');
  const u = URL.createObjectURL(new Blob([contents], { type: 'text/csv;charset=utf-8' }));
  a.href = u;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 500);
}

function Chart({ r }: { r: PrbSimulationResult }) {
  let mt = 0;
  let mod = 0;
  const lineM: [number, number][] = [[0, 0]];
  const lineP: [number, number][] = [[0, 0]];
  if (r.meterCount === 0) {
    r.rows.forEach((row) => {
      mod += row.boreL;
      lineP.push([row.minute, mod]);
    });
  } else {
    r.rows.forEach((row) => {
      if (row.meterL !== null) {
        mod += row.boreL;
        mt += row.meterL;
      }
      lineP.push([row.minute, mod]);
      lineM.push([row.minute, mt]);
    });
  }
  const max = Math.max(mt, mod, 1);
  const end = r.rows[r.rows.length - 1]?.minute ?? 1;
  const x = (t: number) => 78 + (t / end) * 616;
  const y = (v: number) => 193 - (v / max) * 147;
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  return (
    <svg className="w-full h-auto border border-slate-200 rounded-lg bg-white" viewBox="0 0 720 245" role="img" aria-label="Cumulative simulated and measured volumes for paired intervals">
      {ticks.map((t) => {
        const v = max * t;
        return (
          <g key={t}>
            <line x1={78} x2={694} y1={y(v)} y2={y(v)} stroke="#ccdfdf" />
            <text x={71} y={y(v) + 5} fill="#385660" fontSize={14} textAnchor="end">{fmt(v)}</text>
            <text x={x(end * t)} y={215} fill="#385660" fontSize={14} textAnchor="middle">{fmt(end * t, 1)}</text>
          </g>
        );
      })}
      <polyline points={lineP.map(([a, b]) => `${x(a)},${y(b)}`).join(' ')} fill="none" stroke="#006b62" strokeWidth={3} />
      {r.meterCount > 0 && <polyline points={lineM.map(([a, b]) => `${x(a)},${y(b)}`).join(' ')} fill="none" stroke="#a34511" strokeWidth={3} strokeDasharray="7 4" />}
      <text x={80} y={24} fill="#006b62" fontSize={16}>Model (L)</text>
      {r.meterCount > 0 && <text x={190} y={24} fill="#87340c" fontSize={16}>Meter (L), dashed</text>}
      <text x={382} y={238} fill="#385660" fontSize={14} textAnchor="middle">Elapsed time (minutes)</text>
    </svg>
  );
}

export default function PrbEventWorkspace() {
  const [mode, setMode] = useState<Mode>('demo');
  const [settings, setSettings] = useState<Record<string, string>>(
    Object.fromEntries(Object.entries(PRB_DEMO_SETTINGS).map(([k, v]) => [k, String(v)]))
  );
  const [layers, setLayers] = useState(PRB_DEMO_LAYERS);
  const [series, setSeries] = useState(PRB_DEMO_CSV);
  const [result, setResult] = useState<PrbSimulationResult | null>(null);
  const [error, setError] = useState('');

  const markChanged = () => {
    if (mode === 'demo') setMode('working');
    setResult(null);
    setError('');
  };

  const setField = (key: string, value: string) => {
    setSettings((s) => ({ ...s, [key]: value }));
    markChanged();
  };

  const loadDemo = () => {
    setMode('demo');
    setSettings(Object.fromEntries(Object.entries(PRB_DEMO_SETTINGS).map(([k, v]) => [k, String(v)])));
    setLayers(PRB_DEMO_LAYERS);
    setSeries(PRB_DEMO_CSV);
    setError('');
    try {
      const parsed = parseCSV(PRB_DEMO_CSV);
      setResult(simulate(PRB_DEMO_SETTINGS as unknown as import('../lib/prbEventModel').PrbSettingsInput, parseLayers(PRB_DEMO_LAYERS), parsed));
    } catch (e) {
      setResult(null);
      setError(e instanceof Error ? e.message : 'Could not run demo.');
    }
  };

  const clearForField = () => {
    setMode('field');
    setSettings({ pitArea: '', maxDepth: '', initialDepth: '', mediaArea: '', baseHead: '', conductance: '', cap: '', catchment: '', runoff: '', target: '' });
    setLayers('');
    setSeries('');
    setResult(null);
    setError('');
  };

  const run = () => {
    setError('');
    try {
      const parsedSeries = parseCSV(series);
      const opts: Record<string, unknown> = { ...settings };
      if (parsedSeries.source === 'inflow_lps') {
        opts.catchment = 1;
        opts.runoff = 0;
      }
      if (!opts.target) opts.target = 0;
      const parsedLayers = parseLayers(layers);
      setResult(simulate(opts as unknown as import('../lib/prbEventModel').PrbSettingsInput, parsedLayers, parsedSeries));
    } catch (e) {
      setResult(null);
      setError(e instanceof Error ? e.message : 'Simulation failed.');
    }
  };

  const exportCsv = () => {
    if (!result) return;
    const vals = result.rows.map((r) => [mode, r.minute, r.inL, r.boreL, r.meterL ?? '', r.overflowL, r.storageL, r.depth].join(','));
    downloadText(`prb-event-${mode}-results.csv`, ['run_mode,end_min,inflow_L,model_bore_L,meter_L,overflow_L,ponded_L,depth_m', ...vals].join('\n'));
  };

  const comparison = useMemo(() => {
    if (!result) return '';
    const coverage = `${result.meterCount} of ${result.rows.length} intervals paired`;
    if (!result.meterCount) return 'No meter readings provided. The chart shows modelled bore entry only.';
    const bias = result.matchedModel - result.meters;
    const pct = result.meters ? ` (${bias > 0 ? '+' : ''}${fmt((100 * bias) / result.meters, 1)}%).` : '.';
    const partial = result.meterCount < result.rows.length ? ' Comparison and chart exclude unmetered intervals; do not treat this as an event-total check.' : '';
    return `${coverage}: model ${fmt(result.matchedModel, 1)} L vs meter ${fmt(result.meters, 1)} L. Model minus meter: ${bias > 0 ? '+' : ''}${fmt(bias, 1)} L${pct}${partial}`;
  }, [result]);

  return (
    <div className="space-y-5">
      <div className="border border-slate-200 bg-white p-5 border-l-2 border-l-cyan-600">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-1.5 max-w-3xl">
            <span className="inline-flex items-center gap-1.5 text-cyan-700 text-[10px] font-bold uppercase tracking-[0.14em]">
              <Droplets size={11} /> PRB / recharge bore event screening · v0.1
            </span>
            <h2 className="font-display font-bold text-slate-900 text-xl">PRB Event Simulator</h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Follow one storm from pit inflow to bore entry. Compare the simulated volume with bore flow-meter readings over the same time intervals. Bore entry is not net aquifer storage change.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button type="button" onClick={loadDemo} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-xs font-semibold hover:bg-amber-100">
              <RefreshCw size={13} /> Load synthetic demo
            </button>
            <button type="button" onClick={clearForField} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50">
              Clear for field data
            </button>
          </div>
        </div>
      </div>

      <div className={`rounded-xl border px-3 py-2.5 text-[11px] font-medium ${mode === 'demo' ? 'border-amber-200 bg-amber-50 text-amber-900' : mode === 'working' ? 'border-orange-200 bg-orange-50 text-orange-900' : 'border-sky-200 bg-sky-50 text-sky-900'}`}>
        {modeText[mode]}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <h3 className="font-display font-bold text-slate-800 text-sm">Structure and test inputs</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              ['pitArea', 'Pit ponding area (m²)'],
              ['maxDepth', 'Depth to overflow (m)'],
              ['initialDepth', 'Initial ponding depth (m)'],
              ['mediaArea', 'Filter flow area (m²)'],
              ['baseHead', 'Baseline driving head (m)'],
              ['conductance', 'Bore conductance (L/s per m)'],
              ['cap', 'Tested bore rate cap (L/s)'],
              ['target', 'Event target (L; optional)'],
            ].map(([key, label]) => (
              <label key={key} className="block space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</span>
                <input type="number" step="any" value={settings[key] ?? ''} onChange={(e) => setField(key, e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-mono focus:border-cyan-500 focus:outline-none" />
              </label>
            ))}
          </div>
          <p className="text-[10px] text-slate-400 leading-relaxed">Baseline head is the inlet-to-receiving hydraulic head difference without ponding, using one datum. Do not enter bore depth. Fit bore conductance and cap from an acceptance test, not a pumping yield.</p>
          <label className="block space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Filter layers: name, thickness (m), saturated K (m/s)</span>
            <textarea value={layers} onChange={(e) => { setLayers(e.target.value); markChanged(); }} rows={4}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-mono focus:border-cyan-500 focus:outline-none" />
          </label>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <h3 className="font-display font-bold text-slate-800 text-sm">Storm and meter data</h3>
          <p className="text-[10px] text-slate-400 leading-relaxed">Enter one row per interval. Use measured inflow in L/s or rainfall depth in mm for that interval. The optional meter column is the bore volume <strong>during the interval</strong>, in litres, not a cumulative reading.</p>
          <label className="block space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Event CSV</span>
            <textarea value={series} onChange={(e) => { setSeries(e.target.value); markChanged(); }} rows={10} spellCheck={false}
              placeholder="minutes,inflow_lps,meter_l"
              className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-mono focus:border-cyan-500 focus:outline-none" />
          </label>
          <div className="flex flex-wrap gap-2 items-center">
            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer">
              <Upload size={13} /> Import CSV
              <input type="file" accept=".csv,text/csv" className="sr-only" onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                markChanged();
                if (file.size > 1_000_000) { setError('Please use a CSV smaller than 1 MB.'); return; }
                try {
                  const data = await file.text();
                  parseCSV(data);
                  setSeries(data);
                  setError('');
                } catch (err) { setError(err instanceof Error ? err.message : 'Invalid CSV.'); }
                e.target.value = '';
              }} />
            </label>
            <button type="button" onClick={() => downloadText('prb-event-input-template.csv', 'minutes,inflow_lps,meter_l\n')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50">
              <Download size={13} /> Blank CSV template
            </button>
          </div>
          <p className="text-[10px] text-slate-400">Use <code className="font-mono bg-slate-100 px-1 rounded">minutes,rain_mm,meter_l</code> for rainfall mode. Then enter contributing catchment and runoff coefficient.</p>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Catchment area (m²)</span>
              <input type="number" step="any" value={settings.catchment ?? ''} onChange={(e) => setField('catchment', e.target.value)} className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-mono focus:border-cyan-500 focus:outline-none" />
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Runoff coefficient (0–1)</span>
              <input type="number" step="any" value={settings.runoff ?? ''} onChange={(e) => setField('runoff', e.target.value)} className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-mono focus:border-cyan-500 focus:outline-none" />
            </label>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={run} className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-cyan-700 text-white text-xs font-bold hover:bg-cyan-800">
          <Play size={14} /> Run event simulation
        </button>
        <button type="button" onClick={exportCsv} disabled={!result} className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-40">
          <Download size={14} /> Download results CSV
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-700 flex items-start gap-2">
          <AlertTriangle size={14} className="mt-0.5 shrink-0" /> <span>{error}</span>
        </div>
      )}

      {result && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <h3 className="font-display font-bold text-slate-800 text-sm">Event water balance</h3>
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
            {[['Event inflow', result.inflow], ['Modelled bore entry', result.bore], ['Overflow', result.overflow], ['Final ponded volume', result.final]].map(([label, val]) => (
              <div key={String(label)} className="rounded-xl border border-cyan-100 bg-cyan-50/50 p-3">
                <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-700">{label}</span>
                <div className="font-mono font-bold text-slate-900 text-xl mt-1">{fmt(Number(val), 1)} L</div>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-slate-600">
            Initial ponded volume: {fmt(result.initialL, 1)} L. Mass-balance residual: {fmt(Math.abs(result.residual) < 1e-8 ? 0 : result.residual, 6)} L.
            {result.target ? ` Modelled bore entry is ${fmt((100 * result.bore) / result.target, 1)}% of the ${fmt(result.target, 1)} L target.` : ''}
            {' '}Always distinguish bore entry from net aquifer storage.
          </p>
          <div>
            <h4 className="text-xs font-bold text-slate-700 mb-1">Comparison with bore meter</h4>
            <p className="text-[11px] text-slate-500 mb-3">{comparison}</p>
            <Chart r={result} />
          </div>
          <details className="rounded-xl border border-slate-200">
            <summary className="cursor-pointer px-4 py-3 text-xs font-semibold text-slate-700">Show interval-by-interval results</summary>
            <div className="overflow-auto max-h-96 border-t border-slate-200">
              <table className="w-full text-[11px]">
                <thead className="bg-slate-50 text-slate-500 sticky top-0">
                  <tr>{['End (min)', 'Inflow (L)', 'Model bore (L)', 'Meter (L)', 'Overflow (L)', 'Ponded (L)', 'Depth (m)'].map((h) => <th key={h} className="px-3 py-2 text-right font-semibold">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {result.rows.map((row) => (
                    <tr key={row.minute}>
                      {[fmt(row.minute, 2), fmt(row.inL, 1), fmt(row.boreL, 1), row.meterL === null ? '—' : fmt(row.meterL, 1), fmt(row.overflowL, 1), fmt(row.storageL, 1), fmt(row.depth, 3)].map((v, i) => (
                        <td key={i} className="px-3 py-1.5 text-right font-mono text-slate-700">{v}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          <details className="rounded-xl border border-slate-200">
            <summary className="cursor-pointer px-4 py-3 text-xs font-semibold text-slate-700">Method, limits and field use</summary>
            <div className="px-4 pb-4 text-[11px] text-slate-500 leading-relaxed space-y-2">
              <p>One pit, one bore. This model solves a volume balance with one-minute-or-shorter substeps and holds each input row constant over its interval. In rainfall mode, inflow volume is rainfall depth × contributing area × runoff coefficient, with no routing or travel-time lag. Add zero-inflow rows if the pit drains after rain stops.</p>
              <p>Filter and bore are connected in series: total hydraulic resistance is the sum of saturated Darcy layer resistances plus linear bore resistance. Flow is bounded by the tested bore cap and available water. Overflow is immediate above the fixed maximum ponding level. The model does not simulate wetting fronts, bypass or sidewall infiltration, changing aquifer head, clogging, backflow, or water quality.</p>
              <p>Bore entry is not net aquifer storage change. Calibrate with one measured event and evaluate with a separate event using matched inflow, ponding, overflow and meter data. This prototype is neither HYDRUS nor MODFLOW. Do not use it for design acceptance until checked against site measurements.</p>
            </div>
          </details>
        </div>
      )}
    </div>
  );
}
