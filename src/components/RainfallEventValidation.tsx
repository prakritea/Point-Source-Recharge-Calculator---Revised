import React, { useMemo, useState } from 'react';
import { AlertTriangle, ClipboardCheck, Download, Upload } from 'lucide-react';
import {
  RAINFALL_EVENT_SHEET_HEADERS,
  buildRainfallEventReport,
  computeRainfallEvent,
  type DataApprovalStatus,
  type EventInputMode,
  type RainfallEventInput,
  type WaterLevelKind,
} from '../lib/rainfallEvent';

const fmt = (x: number | null, d = 1) =>
  x === null || !Number.isFinite(x)
    ? '—'
    : new Intl.NumberFormat('en-IN', { maximumFractionDigits: d }).format(x);

function downloadText(name: string, contents: string, type = 'text/plain;charset=utf-8') {
  const a = document.createElement('a');
  const u = URL.createObjectURL(new Blob([contents], { type }));
  a.href = u;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(u), 500);
}

const TEXT_FIELDS = [
  'eventId',
  'siteName',
  'structureId',
  'durationMinutes',
  'inflowRateLps',
  'rainfallDepthMm',
  'catchmentAreaM2',
  'runoffCoefficient',
  'meterStartL',
  'meterEndL',
  'overflowL',
  'otherLossesL',
  'acceptanceRateLps',
  'acceptanceDurationMinutes',
  'filterMediaCapacityL',
  'waterLevelBeforeM',
  'waterLevelAfterM',
  'nearbyWellBeforeM',
  'nearbyWellAfterM',
  'controlWellBeforeM',
  'controlWellAfterM',
  'specificYield',
  'areaInfluenceM2',
  'apportionmentPct',
  'reviewedBy',
  'reviewDate',
  'reviewNotes',
  'eventRecordSource',
  'dataApprovalStatus',
  'dataApprovedBy',
  'dataApprovalDate',
] as const;

type TextField = (typeof TEXT_FIELDS)[number];
type FormState = Record<TextField, string>;

const EMPTY: FormState = Object.fromEntries(TEXT_FIELDS.map((key) => [key, ''])) as FormState;

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let current = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
    } else if (ch === ',' && !quoted) {
      out.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  out.push(current);
  return out.map((cell) => cell.trim());
}

const SHEET_MAP: Record<string, TextField> = {
  event_id: 'eventId',
  site_name: 'siteName',
  structure_id: 'structureId',
  interval_minutes: 'durationMinutes',
  rainfall_mm: 'rainfallDepthMm',
  catchment_area_m2: 'catchmentAreaM2',
  inflow_lps: 'inflowRateLps',
  meter_start_l: 'meterStartL',
  meter_end_l: 'meterEndL',
  overflow_l: 'overflowL',
  water_level_pre_m: 'waterLevelBeforeM',
  water_level_post_m: 'waterLevelAfterM',
  event_record_source: 'eventRecordSource',
  data_approval_status: 'dataApprovalStatus',
  data_approved_by: 'dataApprovedBy',
  data_approval_date: 'dataApprovalDate',
};

export default function RainfallEventValidation() {
  const [form, setForm] = useState<FormState>(EMPTY);
  const [inputMode, setInputMode] = useState<EventInputMode>('rainfall');
  const [waterLevelKind, setWaterLevelKind] = useState<WaterLevelKind>('depth_bgl');
  const [sheetText, setSheetText] = useState('');
  const [importMsg, setImportMsg] = useState('');

  const set = (key: TextField, value: string) => setForm((prev) => ({ ...prev, [key]: value }));
  const num = (key: TextField): number | null => {
    const raw = form[key].trim();
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  };

  const input: RainfallEventInput = useMemo(
    () => ({
      eventId: form.eventId,
      siteName: form.siteName,
      structureId: form.structureId,
      inputMode,
      durationMinutes: num('durationMinutes'),
      inflowRateLps: num('inflowRateLps'),
      rainfallDepthMm: num('rainfallDepthMm'),
      catchmentAreaM2: num('catchmentAreaM2'),
      runoffCoefficient: num('runoffCoefficient'),
      meterStartL: num('meterStartL'),
      meterEndL: num('meterEndL'),
      overflowL: num('overflowL'),
      otherLossesL: num('otherLossesL'),
      acceptanceRateLps: num('acceptanceRateLps'),
      acceptanceDurationMinutes: num('acceptanceDurationMinutes'),
      filterMediaCapacityL: num('filterMediaCapacityL'),
      waterLevelKind,
      waterLevelBeforeM: num('waterLevelBeforeM'),
      waterLevelAfterM: num('waterLevelAfterM'),
      nearbyWellBeforeM: num('nearbyWellBeforeM'),
      nearbyWellAfterM: num('nearbyWellAfterM'),
      controlWellBeforeM: num('controlWellBeforeM'),
      controlWellAfterM: num('controlWellAfterM'),
      specificYield: num('specificYield'),
      areaInfluenceM2: num('areaInfluenceM2'),
      apportionmentPct: num('apportionmentPct'),
      reviewedBy: form.reviewedBy || undefined,
      reviewDate: form.reviewDate || undefined,
      reviewNotes: form.reviewNotes || undefined,
      eventRecordSource: form.eventRecordSource || undefined,
      dataApprovalStatus: (form.dataApprovalStatus || 'pending') as DataApprovalStatus,
      dataApprovedBy: form.dataApprovedBy || undefined,
      dataApprovalDate: form.dataApprovalDate || undefined,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [form, inputMode, waterLevelKind]
  );

  const result = useMemo(() => computeRainfallEvent(input), [input]);

  const importSheet = () => {
    const rows = sheetText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (rows.length < 2) {
      setImportMsg('Paste a header row plus one data row from the field sheet.');
      return;
    }
    const headers = splitCsvLine(rows[0]);
    const values = splitCsvLine(rows[1]);
    const patch: Partial<FormState> = {};
    headers.forEach((header, index) => {
      const key = SHEET_MAP[header.toLowerCase()];
      if (key && values[index] !== undefined && values[index] !== '') {
        patch[key] = values[index];
      }
    });
    if (Object.keys(patch).length === 0) {
      setImportMsg('No recognised field-sheet columns found. Use the template headers.');
      return;
    }
    setForm((prev) => ({ ...prev, ...patch }));
    if (patch.inflowRateLps) setInputMode('measured_inflow');
    setImportMsg(`Imported ${Object.keys(patch).length} values. Add nearby/control well and Sy fields manually.`);
  };

  const statusTone =
    result.status === 'flagged'
      ? 'border-rose-200 bg-rose-50 text-rose-800'
      : result.status === 'incomplete'
        ? 'border-amber-200 bg-amber-50 text-amber-900'
        : result.status === 'ready_for_review'
          ? 'border-sky-200 bg-sky-50 text-sky-900'
          : 'border-emerald-200 bg-emerald-50 text-emerald-900';

  const fieldClass =
    'w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-mono focus:border-cyan-500 focus:outline-none';
  const labelClass = 'text-[10px] font-bold uppercase tracking-wider text-slate-400';

  const numericFields: [TextField, string][] = [
    ['durationMinutes', 'Event duration (min)'],
    ['inflowRateLps', 'Measured inflow (L/s)'],
    ['rainfallDepthMm', 'Rainfall depth (mm)'],
    ['catchmentAreaM2', 'Catchment area (m²)'],
    ['runoffCoefficient', 'Runoff coefficient (0–1)'],
    ['meterStartL', 'Meter start (L)'],
    ['meterEndL', 'Meter end (L)'],
    ['overflowL', 'Overflow (L)'],
    ['otherLossesL', 'Other losses (L)'],
    ['acceptanceRateLps', 'Tested bore acceptance (L/s)'],
    ['acceptanceDurationMinutes', 'Acceptance test duration (min)'],
    ['filterMediaCapacityL', 'Filter-media capacity (L, separate)'],
    ['waterLevelBeforeM', 'Site level before (m)'],
    ['waterLevelAfterM', 'Site level after (m)'],
    ['nearbyWellBeforeM', 'Nearby well before (m)'],
    ['nearbyWellAfterM', 'Nearby well after (m)'],
    ['controlWellBeforeM', 'Control well before (m)'],
    ['controlWellAfterM', 'Control well after (m)'],
    ['specificYield', 'Specific yield (0–1)'],
    ['areaInfluenceM2', 'Influence area (m²)'],
    ['apportionmentPct', 'Assumed contribution (%)'],
  ];

  return (
    <div className="space-y-5">
      <div className="border border-slate-200 bg-white p-5 border-l-2 border-l-cyan-600">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-1.5 max-w-3xl">
            <span className="inline-flex items-center gap-1.5 text-cyan-700 text-[10px] font-bold uppercase tracking-[0.14em]">
              <ClipboardCheck size={11} /> Rainfall-event water balance · screening
            </span>
            <h2 className="font-display font-bold text-slate-900 text-xl">Rainfall-Event Validation</h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Reconcile one monitored event: available inflow, metered volume, overflow/losses and net bore entry are kept
              separate from the aquifer storage change estimated from water levels. Nothing here is auto-validated.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={() => downloadText('rainfall-event-field-sheet.csv', `${RAINFALL_EVENT_SHEET_HEADERS.join(',')}\n`, 'text/csv;charset=utf-8')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              <Download size={13} /> Field-sheet template
            </button>
            <button
              type="button"
              onClick={() => downloadText(`${form.eventId || 'event'}-validation-report.md`, buildRainfallEventReport(input, result))}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-cyan-700 text-white text-xs font-bold hover:bg-cyan-800"
            >
              <Download size={13} /> Validation report
            </button>
          </div>
        </div>
      </div>

      <div className={`rounded-xl border px-3 py-2.5 text-[11px] font-semibold ${statusTone}`}>
        {result.statusLabel}
        <span className="block font-normal mt-0.5">
          A groundwater-level rise is not proof of causation. A report becomes a validation record only after all measured
          fields are present and a named reviewer signs off.
        </span>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 xl:col-span-2">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block space-y-1">
              <span className={labelClass}>Event ID</span>
              <input value={form.eventId} onChange={(e) => set('eventId', e.target.value)} className={fieldClass} />
            </label>
            <label className="block space-y-1">
              <span className={labelClass}>Site name</span>
              <input value={form.siteName} onChange={(e) => set('siteName', e.target.value)} className={fieldClass} />
            </label>
            <label className="block space-y-1">
              <span className={labelClass}>Structure ID</span>
              <input value={form.structureId} onChange={(e) => set('structureId', e.target.value)} className={fieldClass} />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className={labelClass}>Available-inflow source</span>
              <select value={inputMode} onChange={(e) => setInputMode(e.target.value as EventInputMode)} className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-semibold focus:border-cyan-500 focus:outline-none">
                <option value="rainfall">Rainfall × catchment × runoff</option>
                <option value="measured_inflow">Measured inflow (L/s)</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className={labelClass}>Water-level datum</span>
              <select value={waterLevelKind} onChange={(e) => setWaterLevelKind(e.target.value as WaterLevelKind)} className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-semibold focus:border-cyan-500 focus:outline-none">
                <option value="depth_bgl">Depth below ground (rise = before − after)</option>
                <option value="elevation">Elevation (rise = after − before)</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {numericFields.map(([key, label]) => (
              <label key={key} className="block space-y-1">
                <span className={labelClass}>{label}</span>
                <input type="number" step="any" value={form[key]} onChange={(e) => set(key, e.target.value)} className={fieldClass} />
              </label>
            ))}
          </div>
          <p className="text-[10px] text-slate-400 leading-relaxed">
            Enter overflow as 0 only if none occurred. Meter start/end are totaliser readings (L) for this event; never
            assume a zero start. Filter-media capacity is reported separately and is not net aquifer storage.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <h3 className="font-display font-bold text-slate-800 text-sm">Import field sheet</h3>
          <p className="text-[10px] text-slate-400 leading-relaxed">
            Paste the header row and one data row from the field-sheet template, or upload a two-row CSV. Unmapped fields
            remain manual.
          </p>
          <textarea
            value={sheetText}
            onChange={(e) => setSheetText(e.target.value)}
            rows={6}
            spellCheck={false}
            placeholder="event_id,site_name,structure_id,interval_minutes,..."
            className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-[11px] font-mono focus:border-cyan-500 focus:outline-none"
          />
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={importSheet} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50">
              <Upload size={13} /> Import rows
            </button>
            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer">
              <Upload size={13} /> Upload CSV
              <input
                type="file"
                accept=".csv,text/csv"
                className="sr-only"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.size > 1_000_000) {
                    setImportMsg('Please use a CSV smaller than 1 MB.');
                    e.target.value = '';
                    return;
                  }
                  setSheetText(await file.text());
                  e.target.value = '';
                }}
              />
            </label>
            <button
              type="button"
              onClick={() => {
                setForm(EMPTY);
                setSheetText('');
                setImportMsg('');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              Clear all
            </button>
          </div>
          {importMsg && <p className="text-[10px] text-cyan-700 font-medium">{importMsg}</p>}

          <div className="border-t border-slate-100 pt-3 space-y-2">
            <h4 className="text-xs font-bold text-slate-700">Human review</h4>
            <label className="block space-y-1">
              <span className={labelClass}>Reviewed by</span>
              <input value={form.reviewedBy} onChange={(e) => set('reviewedBy', e.target.value)} className={fieldClass} />
            </label>
            <label className="block space-y-1">
              <span className={labelClass}>Review date</span>
              <input type="date" value={form.reviewDate} onChange={(e) => set('reviewDate', e.target.value)} className={fieldClass} />
            </label>
            <label className="block space-y-1">
              <span className={labelClass}>Review notes</span>
              <textarea value={form.reviewNotes} onChange={(e) => set('reviewNotes', e.target.value)} rows={2} className={fieldClass} />
            </label>
          </div>

          <div className="border-t border-slate-100 pt-3 space-y-2">
            <h4 className="text-xs font-bold text-slate-700">Record provenance &amp; approval</h4>
            <label className="block space-y-1">
              <span className={labelClass}>Event record source</span>
              <input
                value={form.eventRecordSource}
                onChange={(e) => set('eventRecordSource', e.target.value)}
                placeholder="e.g. field sheet, SCADA export, gauge log"
                className={fieldClass}
              />
            </label>
            <label className="block space-y-1">
              <span className={labelClass}>Data approval status</span>
              <select
                value={form.dataApprovalStatus || 'pending'}
                onChange={(e) => set('dataApprovalStatus', e.target.value)}
                className={fieldClass}
              >
                <option value="pending">Pending</option>
                <option value="approved">Approved for use</option>
                <option value="rejected">Rejected</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className={labelClass}>Approved by</span>
              <input value={form.dataApprovedBy} onChange={(e) => set('dataApprovedBy', e.target.value)} className={fieldClass} />
            </label>
            <label className="block space-y-1">
              <span className={labelClass}>Approval date</span>
              <input
                type="date"
                value={form.dataApprovalDate}
                onChange={(e) => set('dataApprovalDate', e.target.value)}
                className={fieldClass}
              />
            </label>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <h3 className="font-display font-bold text-slate-800 text-sm">Measured and calculated (kept separate)</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {[
              ['Available inflow', result.availableInflowL, 'L'],
              ['Metered volume', result.meteredL, 'L'],
              ['Overflow', result.overflowL, 'L'],
              ['Other losses', result.otherLossesL, 'L'],
              ['Net entering bore', result.netEnteringBoreL, 'L'],
              ['Theoretical acceptance', result.theoreticalAcceptanceL, 'L'],
              ['Indicative storage change', result.storageChangeM3, 'm³'],
              ['Control-adjusted nearby rise', result.controlAdjustedRiseM, 'm'],
            ].map(([label, value, unit]) => (
              <div key={String(label)} className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</span>
                <div className="font-mono font-bold text-slate-900 text-lg mt-1">
                  {fmt(value as number | null, unit === 'm³' ? 3 : 1)} {unit}
                </div>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed">{result.balanceNote}</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <h3 className="font-display font-bold text-slate-800 text-sm">Flags and assumptions</h3>
          <ul className="space-y-1.5">
            {result.flags.map((flag, index) => (
              <li key={index} className="flex items-start gap-2 text-[11px] leading-relaxed">
                <AlertTriangle
                  size={13}
                  className={`mt-0.5 shrink-0 ${flag.level === 'error' ? 'text-rose-500' : flag.level === 'warning' ? 'text-amber-500' : 'text-sky-500'}`}
                />
                <span className={flag.level === 'error' ? 'text-rose-700' : flag.level === 'warning' ? 'text-amber-800' : 'text-slate-600'}>
                  {flag.message}
                </span>
              </li>
            ))}
            {result.flags.length === 0 && <li className="text-[11px] text-slate-500">No flags.</li>}
          </ul>
          {result.assumptions.length > 0 && (
            <div className="border-t border-slate-100 pt-3">
              <h4 className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">Assumptions</h4>
              <ul className="list-disc pl-4 space-y-1 text-[11px] text-slate-600">
                {result.assumptions.map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
