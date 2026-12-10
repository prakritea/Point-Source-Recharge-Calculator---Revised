import React, { useMemo, useState } from 'react';
import { AlertTriangle, LineChart, RefreshCw } from 'lucide-react';
import {
  computeHydrographComparison,
  parseSeriesCsv,
  type HydrographComparisonResult,
  type HydroLevelKind,
} from '../lib/hydrograph';

const fmt = (x: number | null, d = 2) =>
  x === null || !Number.isFinite(x)
    ? '—'
    : new Intl.NumberFormat('en-IN', { maximumFractionDigits: d }).format(x);

const DEMO = {
  nearby:
    'date,value\n2025-06-03,10.1\n2025-06-07,10.0\n2025-06-11,8.2\n2025-06-15,8.1\n2025-06-19,9.4\n2025-06-23,9.7',
  control:
    'date,value\n2025-06-03,9.0\n2025-06-07,9.0\n2025-06-11,9.1\n2025-06-15,9.1\n2025-06-19,9.0\n2025-06-23,9.0',
  rainfall: 'date,mm\n2025-06-09,22\n2025-06-10,48\n2025-06-14,5',
  pumping: 'date,m3_per_day\n2025-06-12,60\n2025-06-18,45',
};

function Chart({ result, kind }: { result: HydrographComparisonResult; kind: HydroLevelKind }) {
  const levelPoints = [...result.offsets.nearby, ...result.offsets.control];
  if (levelPoints.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-10 text-center text-xs text-slate-400">
        Add nearby or control-well readings (date,value) to draw the hydrograph.
      </div>
    );
  }
  const xs = levelPoints.map((p) => p.offsetDays);
  const ys = levelPoints.map((p) => p.value);
  const minX = Math.min(...xs, 0);
  const maxX = Math.max(...xs, 1);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanY = maxY - minY || 1;
  const padY = spanY * 0.15;
  const x = (offset: number) => 70 + ((offset - minX) / (maxX - minX || 1)) * 610;
  const y = (value: number) => 220 - ((value - (minY - padY)) / (spanY + padY * 2)) * 180;
  const rainMax = Math.max(1, ...result.offsets.rainfall.map((p) => p.value));
  const pumpMax = Math.max(1, ...result.offsets.pumping.map((p) => p.value));
  const barHeight = (value: number, max: number) => (value / max) * 34;
  return (
    <div className="space-y-2">
      <svg className="w-full h-auto border border-slate-200 rounded-lg bg-white" viewBox="0 0 720 280" role="img" aria-label="Nearby and control well hydrograph with rainfall and pumping overlays">
        <line x1={70} x2={680} y1={220} y2={220} stroke="#94a3b8" />
        <line x1={70} x2={70} y1={30} y2={220} stroke="#94a3b8" />
        <line x1={x(0)} x2={x(0)} y1={30} y2={236} stroke="#0e7490" strokeDasharray="5 4" strokeWidth={1.5} />
        <text x={x(0) + 5} y={42} fill="#0e7490" fontSize={12}>event</text>
        <text x={14} y={34} fill="#475569" fontSize={12}>{kind === 'depth_bgl' ? 'Depth (m bgl)' : 'Elevation (m)'}</text>
        <text x={372} y={272} fill="#475569" fontSize={12} textAnchor="middle">Days relative to event</text>
        {result.offsets.rainfall.map((p, i) => (
          <rect key={`r-${i}`} x={x(p.offsetDays) - 3} y={220 - barHeight(p.value, rainMax)} width={6} height={barHeight(p.value, rainMax)} fill="#38bdf8" opacity={0.5} />
        ))}
        {result.offsets.pumping.map((p, i) => (
          <line key={`p-${i}`} x1={x(p.offsetDays)} x2={x(p.offsetDays)} y1={220} y2={220 - barHeight(p.value, pumpMax)} stroke="#f97316" strokeWidth={3} opacity={0.7} />
        ))}
        {result.offsets.nearby.length > 1 && (
          <polyline points={result.offsets.nearby.map((p) => `${x(p.offsetDays)},${y(p.value)}`).join(' ')} fill="none" stroke="#0891b2" strokeWidth={3} />
        )}
        {result.offsets.nearby.map((p, i) => (
          <circle key={`n-${i}`} cx={x(p.offsetDays)} cy={y(p.value)} r={3.5} fill="#0891b2" />
        ))}
        {result.offsets.control.length > 1 && (
          <polyline points={result.offsets.control.map((p) => `${x(p.offsetDays)},${y(p.value)}`).join(' ')} fill="none" stroke="#64748b" strokeWidth={2.5} strokeDasharray="6 4" />
        )}
        {result.offsets.control.map((p, i) => (
          <circle key={`c-${i}`} cx={x(p.offsetDays)} cy={y(p.value)} r={3} fill="#64748b" />
        ))}
      </svg>
      <p className="text-[10px] text-slate-400">
        Nearby well (teal) and control well (dashed grey) share the level axis. Rainfall bars (blue) and pumping markers
        (orange) use separate, independent scales; they are overlays, not a volume conversion.
      </p>
    </div>
  );
}

export default function HydrographComparison() {
  const [eventDate, setEventDate] = useState('');
  const [preWindowDays, setPreWindowDays] = useState('7');
  const [postWindowDays, setPostWindowDays] = useState('7');
  const [kind, setKind] = useState<HydroLevelKind>('depth_bgl');
  const [nearby, setNearby] = useState('');
  const [control, setControl] = useState('');
  const [rainfall, setRainfall] = useState('');
  const [pumping, setPumping] = useState('');

  const result = useMemo(
    () =>
      computeHydrographComparison({
        eventDate,
        preWindowDays: Math.max(0, Number(preWindowDays) || 0),
        postWindowDays: Math.max(0, Number(postWindowDays) || 0),
        kind,
        nearby: parseSeriesCsv(nearby),
        control: parseSeriesCsv(control),
        rainfall: parseSeriesCsv(rainfall),
        pumping: parseSeriesCsv(pumping),
      }),
    [eventDate, preWindowDays, postWindowDays, kind, nearby, control, rainfall, pumping]
  );

  const loadDemo = () => {
    setEventDate('2025-06-10');
    setPreWindowDays('7');
    setPostWindowDays('7');
    setKind('depth_bgl');
    setNearby(DEMO.nearby);
    setControl(DEMO.control);
    setRainfall(DEMO.rainfall);
    setPumping(DEMO.pumping);
  };

  const fieldClass =
    'w-full rounded-lg border border-slate-200 px-2.5 py-2 text-[11px] font-mono focus:border-cyan-500 focus:outline-none';
  const labelClass = 'text-[10px] font-bold uppercase tracking-wider text-slate-400';

  const textareas: [string, string, string, React.Dispatch<React.SetStateAction<string>>, string][] = [
    ['Nearby well', 'Teal line', nearby, setNearby, 'date,value\n2025-06-09,10\n2025-06-11,8'],
    ['Control well', 'Dashed grey', control, setControl, 'date,value\n2025-06-09,9\n2025-06-11,9.1'],
    ['Rainfall', 'Blue bars', rainfall, setRainfall, 'date,mm\n2025-06-09,22'],
    ['Pumping', 'Orange markers', pumping, setPumping, 'date,m3_per_day\n2025-06-12,60'],
  ];

  return (
    <div className="space-y-5">
      <div className="border border-slate-200 bg-white p-5 border-l-2 border-l-cyan-600">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-1.5 max-w-3xl">
            <span className="inline-flex items-center gap-1.5 text-cyan-700 text-[10px] font-bold uppercase tracking-[0.14em]">
              <LineChart size={11} /> Nearby vs control response · screening
            </span>
            <h2 className="font-display font-bold text-slate-900 text-xl">Hydrograph Comparison</h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Compare a structure-adjacent well with a control well across a pre/post-event window, and overlay rainfall
              and pumping where recorded. Differences are associations, not proof of causation.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button type="button" onClick={loadDemo} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-xs font-semibold hover:bg-amber-100">
              <RefreshCw size={13} /> Load synthetic demo
            </button>
            <button
              type="button"
              onClick={() => {
                setEventDate('');
                setNearby('');
                setControl('');
                setRainfall('');
                setPumping('');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Clear
            </button>
          </div>
        </div>
        <p className="mt-3 text-[10px] text-amber-700">
          The synthetic demo uses clearly illustrative values. Replace them with surveyed records before any reporting.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          <label className="block space-y-1">
            <span className={labelClass}>Event date</span>
            <input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} className={fieldClass} />
          </label>
          <label className="block space-y-1">
            <span className={labelClass}>Pre-event window (days)</span>
            <input type="number" min={0} value={preWindowDays} onChange={(e) => setPreWindowDays(e.target.value)} className={fieldClass} />
          </label>
          <label className="block space-y-1">
            <span className={labelClass}>Post-event window (days)</span>
            <input type="number" min={0} value={postWindowDays} onChange={(e) => setPostWindowDays(e.target.value)} className={fieldClass} />
          </label>
          <label className="block space-y-1">
            <span className={labelClass}>Level datum</span>
            <select value={kind} onChange={(e) => setKind(e.target.value as HydroLevelKind)} className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-semibold focus:border-cyan-500 focus:outline-none">
              <option value="depth_bgl">Depth below ground</option>
              <option value="elevation">Elevation</option>
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {textareas.map(([label, hint, value, setter, placeholder]) => (
            <label key={label} className="block space-y-1">
              <span className={labelClass}>
                {label} <span className="normal-case font-normal text-slate-400">· {hint}</span>
              </span>
              <textarea value={value} onChange={(e) => setter(e.target.value)} rows={4} spellCheck={false} placeholder={placeholder} className={fieldClass} />
            </label>
          ))}
        </div>
        <p className="text-[10px] text-slate-400">
          One row per reading: <code className="font-mono bg-slate-100 px-1 rounded">date,value</code>. Dates must be
          YYYY-MM-DD. Rainfall and pumping values stay in their supplied units.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
          {[
            { label: 'Nearby rise', text: `${fmt(result.nearby.rise, 2)} m` },
            { label: 'Control rise', text: `${fmt(result.control.rise, 2)} m` },
            { label: 'Control-adjusted nearby rise', text: `${fmt(result.controlAdjustedRise, 2)} m` },
            { label: 'Nearby samples pre/post', text: `${result.nearby.preCount}/${result.nearby.postCount}` },
          ].map((card) => (
            <div key={card.label} className="rounded-xl border border-cyan-100 bg-cyan-50/50 p-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-700">{card.label}</span>
              <div className="font-mono font-bold text-slate-900 text-lg mt-1">{card.text}</div>
            </div>
          ))}
        </div>
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 text-[11px]">
          <div className="rounded-lg border border-slate-100 p-2.5">Rainfall pre/post: <strong>{fmt(result.rainfallPre)} / {fmt(result.rainfallPost)}</strong></div>
          <div className="rounded-lg border border-slate-100 p-2.5">Rainfall total: <strong>{fmt(result.rainfallTotal)}</strong></div>
          <div className="rounded-lg border border-slate-100 p-2.5">Pumping pre/post: <strong>{fmt(result.pumpingPre)} / {fmt(result.pumpingPost)}</strong></div>
          <div className="rounded-lg border border-slate-100 p-2.5">Pumping total: <strong>{fmt(result.pumpingTotal)}</strong></div>
        </div>
        <Chart result={result} kind={kind} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
          <h3 className="font-display font-bold text-slate-800 text-sm">Flags</h3>
          <ul className="space-y-1.5">
            {result.flags.map((flag, index) => (
              <li key={index} className="flex items-start gap-2 text-[11px] leading-relaxed">
                <AlertTriangle size={13} className={`mt-0.5 shrink-0 ${flag.level === 'warning' ? 'text-amber-500' : 'text-sky-500'}`} />
                <span className={flag.level === 'warning' ? 'text-amber-800' : 'text-slate-600'}>{flag.message}</span>
              </li>
            ))}
            {result.flags.length === 0 && <li className="text-[11px] text-slate-500">No flags.</li>}
          </ul>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
          <h3 className="font-display font-bold text-slate-800 text-sm">Limits of this comparison</h3>
          <ul className="list-disc pl-4 space-y-1 text-[11px] text-slate-600">
            {result.limitations.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
