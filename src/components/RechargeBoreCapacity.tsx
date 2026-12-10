import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Droplets, Gauge, Info, Ruler } from 'lucide-react';

interface RechargeBoreCapacityProps {
  storageChangeM3?: number | null;
}

function toNumber(value: string): number | null {
  if (value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function formatNumber(value: number | null, decimals = 2): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return value.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export default function RechargeBoreCapacity({ storageChangeM3 = null }: RechargeBoreCapacityProps) {
  const [meterStart, setMeterStart] = useState('');
  const [meterEnd, setMeterEnd] = useState('');
  const [durationHours, setDurationHours] = useState('');
  const [inflowRate, setInflowRate] = useState('');
  const [overflow, setOverflow] = useState('');
  const [acceptanceRate, setAcceptanceRate] = useState('');
  const [filterMediaCapacity, setFilterMediaCapacity] = useState('');
  const [aquiferStorageChange, setAquiferStorageChange] = useState(
    storageChangeM3 !== null && storageChangeM3 !== undefined ? String(storageChangeM3) : ''
  );

  const values = useMemo(() => {
    const start = toNumber(meterStart);
    const end = toNumber(meterEnd);
    const duration = toNumber(durationHours);
    const inflow = toNumber(inflowRate);
    const overflowVolume = toNumber(overflow);
    const acceptance = toNumber(acceptanceRate);
    const filterCapacity = toNumber(filterMediaCapacity);
    const storageChange = toNumber(aquiferStorageChange);

    const metered = start !== null && end !== null && end >= start ? end - start : null;
    const availableInflow = inflow !== null && duration !== null ? inflow * duration : null;
    const acceptanceVolume = acceptance !== null && duration !== null ? acceptance * duration : null;
    const netEnteringBore =
      metered !== null ? Math.max(0, metered - (overflowVolume ?? 0)) : null;
    const targetM3 = 180;

    return {
      metered,
      availableInflow,
      overflowVolume,
      acceptanceVolume,
      netEnteringBore,
      filterCapacity,
      storageChange,
      targetM3,
    };
  }, [
    meterStart,
    meterEnd,
    durationHours,
    inflowRate,
    overflow,
    acceptanceRate,
    filterMediaCapacity,
    aquiferStorageChange,
  ]);

  const checks: { tone: 'ok' | 'warn' | 'info'; text: string }[] = [];
  if (values.metered !== null) {
    checks.push({
      tone: values.metered >= values.targetM3 ? 'ok' : 'info',
      text: `Metered event volume is ${formatNumber(values.metered, 2)} m³ (${formatNumber(values.metered * 1000, 0)} L) against a 180 m³ / 180,000 L target.`,
    });
  }
  if (values.metered !== null && values.availableInflow !== null) {
    checks.push({
      tone: values.metered <= values.availableInflow + 1e-9 ? 'ok' : 'warn',
      text:
        values.metered <= values.availableInflow + 1e-9
          ? 'Metered volume is within the available inflow volume.'
          : 'Metered volume exceeds the available inflow volume. Check meter readings and duration.',
    });
  }
  if (values.netEnteringBore !== null && values.acceptanceVolume !== null) {
    checks.push({
      tone: values.netEnteringBore <= values.acceptanceVolume + 1e-9 ? 'ok' : 'warn',
      text:
        values.netEnteringBore <= values.acceptanceVolume + 1e-9
          ? 'Net volume entering the bore is within the tested bore acceptance capacity.'
          : 'Net volume entering the bore exceeds the tested acceptance capacity. Re-check the test rate or event duration.',
    });
  }
  if (values.netEnteringBore !== null && values.filterCapacity !== null) {
    checks.push({
      tone: values.netEnteringBore <= values.filterCapacity + 1e-9 ? 'ok' : 'warn',
      text:
        values.netEnteringBore <= values.filterCapacity + 1e-9
          ? 'Net volume entering the bore is within the calculated filter-media capacity.'
          : 'Net volume entering the bore exceeds the filter-media capacity. Review media sizing or bypass/overflow.',
    });
  }

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
        <div>
          <h3 className="font-display font-bold text-slate-800 text-sm flex items-center gap-2">
            <Droplets size={16} className="text-cyan-600" />
            Recharge-bore / PRB event reconciliation
          </h3>
          <p className="text-[10px] text-slate-400 mt-1 max-w-2xl leading-relaxed">
            Kept separate from the storage-change total. Use this to reconcile one rainfall event's meter readings,
            duration, available inflow, overflow, and tested bore acceptance. The filter-media capacity, metered
            volume entering the bore, and estimated aquifer storage change are reported independently.
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded border border-cyan-200 bg-cyan-50 px-2 py-1 text-[9px] font-bold uppercase tracking-wider text-cyan-700">
          <Info size={10} /> Separate calculation
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <label className="block space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Meter start (m³)</span>
          <input type="number" step="any" value={meterStart} onChange={(e) => setMeterStart(e.target.value)} className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-mono focus:border-cyan-500 focus:outline-none" />
        </label>
        <label className="block space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Meter end (m³)</span>
          <input type="number" step="any" value={meterEnd} onChange={(e) => setMeterEnd(e.target.value)} className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-mono focus:border-cyan-500 focus:outline-none" />
        </label>
        <label className="block space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Event duration (hours)</span>
          <input type="number" min="0" step="any" value={durationHours} onChange={(e) => setDurationHours(e.target.value)} className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-mono focus:border-cyan-500 focus:outline-none" />
        </label>
        <label className="block space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Available inflow (m³/h)</span>
          <input type="number" min="0" step="any" value={inflowRate} onChange={(e) => setInflowRate(e.target.value)} className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-mono focus:border-cyan-500 focus:outline-none" />
        </label>
        <label className="block space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Overflow (m³)</span>
          <input type="number" min="0" step="any" value={overflow} onChange={(e) => setOverflow(e.target.value)} className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-mono focus:border-cyan-500 focus:outline-none" />
        </label>
        <label className="block space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Tested bore acceptance (m³/h)</span>
          <input type="number" min="0" step="any" value={acceptanceRate} onChange={(e) => setAcceptanceRate(e.target.value)} className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-mono focus:border-cyan-500 focus:outline-none" />
        </label>
        <label className="block space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Filter-media capacity (m³)</span>
          <input type="number" min="0" step="any" value={filterMediaCapacity} onChange={(e) => setFilterMediaCapacity(e.target.value)} className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-mono focus:border-cyan-500 focus:outline-none" />
        </label>
        <label className="block space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Aquifer storage change (m³)</span>
          <input type="number" step="any" value={aquiferStorageChange} onChange={(e) => setAquiferStorageChange(e.target.value)} className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-mono focus:border-cyan-500 focus:outline-none" />
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <span className="text-[9px] font-bold uppercase tracking-widest text-slate-400 flex items-center gap-1"><Ruler size={10} /> Filter-media capacity</span>
          <div className="font-mono font-bold text-slate-900 text-lg mt-1">{formatNumber(values.filterCapacity, 2)} m³</div>
          <p className="text-[9px] text-slate-400">User-provided or separately calculated.</p>
        </div>
        <div className="rounded-xl border border-cyan-200 bg-cyan-50/50 p-3">
          <span className="text-[9px] font-bold uppercase tracking-widest text-cyan-500 flex items-center gap-1"><Gauge size={10} /> Metered / net entering bore</span>
          <div className="font-mono font-bold text-cyan-900 text-lg mt-1">{formatNumber(values.metered, 2)} m³</div>
          <p className="text-[9px] text-cyan-600">Net after overflow: {formatNumber(values.netEnteringBore, 2)} m³</p>
        </div>
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3">
          <span className="text-[9px] font-bold uppercase tracking-widest text-indigo-500 flex items-center gap-1"><Droplets size={10} /> Estimated aquifer storage change</span>
          <div className="font-mono font-bold text-indigo-900 text-lg mt-1">{formatNumber(values.storageChange, 2)} m³</div>
          <p className="text-[9px] text-indigo-600">From the calculator for the same period; not derived from meter volume.</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3">
          <span className="text-[9px] font-bold uppercase tracking-widest text-slate-400">Capacity checks</span>
          <div className="mt-1 space-y-1 text-[10px] text-slate-500 font-mono">
            <div>Available inflow: {formatNumber(values.availableInflow, 2)} m³</div>
            <div>Acceptance volume: {formatNumber(values.acceptanceVolume, 2)} m³</div>
          </div>
        </div>
      </div>

      {checks.length > 0 && (
        <div className="space-y-1.5">
          {checks.map((check) => (
            <p key={check.text} className={`flex items-start gap-1.5 text-[10px] ${check.tone === 'warn' ? 'text-rose-700' : check.tone === 'ok' ? 'text-emerald-700' : 'text-slate-500'}`}>
              {check.tone === 'warn' ? <AlertTriangle size={11} className="mt-0.5 shrink-0" /> : check.tone === 'ok' ? <CheckCircle2 size={11} className="mt-0.5 shrink-0" /> : <Info size={11} className="mt-0.5 shrink-0" />}
              {check.text}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
