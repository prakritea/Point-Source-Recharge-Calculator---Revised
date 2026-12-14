import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CalendarRange,
  CheckCircle2,
  CloudRain,
  Database,
  Download,
  FileSpreadsheet,
  Info,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Table2,
  Trash2,
  Upload,
  Waves,
  X,
} from 'lucide-react';
import type {
  MonitoringDataset,
  RainfallDataset,
  RainfallEntry,
  RainfallResolution,
} from '../types';
import {
  computeRainfallAnalysis,
  computeWellRainfallAnalysis,
  computeWellRainfallScatter,
  createEmptyRainfallDataset,
  createSampleRainfallDataset,
  downloadRainfallTemplate,
  exportRainfallAnalysis,
  loadLocalRainfallDataset,
  newRainfallId,
  parseRainfallFile,
  saveLocalRainfallDataset,
} from '../lib/rainfall';
import type { ExportFormat } from '../lib/tabular';
import {
  createEmptyMonitoringDataset,
  createSampleMonitoringDataset,
  formatDateRange,
  formatMonth,
  formatMonthTick,
  loadLocalMonitoringDataset,
  measurementKindShort,
  newMonitoringId,
  parseMonitoringFile,
  saveLocalMonitoringDataset,
} from '../lib/monitoring';
import RainfallBarChart, { type RainfallBarSeries } from './RainfallBarChart';
import ScatterChart from './ScatterChart';

interface RainfallWorkspaceProps {
  onNavigateToMonitoring: () => void;
}

interface StatusMessage {
  tone: 'ok' | 'error' | 'info';
  text: string;
}

interface GroundwaterState {
  dataset: MonitoringDataset;
  source: 'saved' | 'sample';
}

function formatNumber(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || !isFinite(value)) return '—';
  return value.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function formatSigned(value: number | null | undefined, decimals = 2): string {
  if (value === null || value === undefined || !isFinite(value)) return '—';
  return `${value > 0 ? '+' : ''}${value.toFixed(decimals)}`;
}

function strengthLabel(value: number | null | undefined): string {
  if (value === null || value === undefined || !isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 0.7) return 'Strong';
  if (abs >= 0.4) return 'Moderate';
  if (abs >= 0.2) return 'Weak';
  return 'Very weak';
}

function resolutionLabel(value: RainfallResolution): string {
  return value === 'daily' ? 'Daily' : value === 'monthly' ? 'Monthly' : 'Annual';
}

function entryDateForResolution(date: string, resolution: RainfallResolution): string {
  if (resolution === 'daily') return date;
  if (resolution === 'monthly') return `${date.slice(0, 7)}-01`;
  return `${date.slice(0, 4)}-01-01`;
}

function annualSourceLabel(source: string): string {
  if (source === 'monthly') return 'Monthly-derived';
  if (source === 'annual') return 'Reported annual';
  if (source === 'mixed') return 'Monthly + reported';
  return '—';
}

export default function RainfallWorkspace({ onNavigateToMonitoring }: RainfallWorkspaceProps) {
  const [dataset, setDataset] = useState<RainfallDataset>(
    () => loadLocalRainfallDataset() ?? createEmptyRainfallDataset()
  );
  const [status, setStatus] = useState<StatusMessage | null>(null);
  const [busy, setBusy] = useState(false);
  const [exportFormat, setExportFormat] = useState<ExportFormat>('xlsx');
  const [chartMode, setChartMode] = useState<'monthly' | 'annual'>('monthly');
  const [entryFilter, setEntryFilter] = useState<'all' | RainfallResolution>('monthly');
  const [newResolution, setNewResolution] = useState<RainfallResolution>('monthly');
  const [newDate, setNewDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newAmount, setNewAmount] = useState('');
  const [maxLag, setMaxLag] = useState(3);
  const [scatterLag, setScatterLag] = useState(0);
  const [selectedWellId, setSelectedWellId] = useState<string | null>(null);

  const [groundwater, setGroundwater] = useState<GroundwaterState>(() => {
    const saved = loadLocalMonitoringDataset();
    if (saved && saved.wells.length > 0) {
      return { dataset: saved, source: 'saved' };
    }
    return { dataset: createEmptyMonitoringDataset(), source: 'saved' };
  });

  useEffect(() => {
    if (dataset.name.toLowerCase().includes('demonstration')) return;
    saveLocalRainfallDataset(dataset);
  }, [dataset]);

  useEffect(() => {
    setScatterLag((previous) => Math.min(previous, maxLag));
  }, [maxLag]);

  const analysis = useMemo(() => computeRainfallAnalysis(dataset), [dataset]);
  const activeWell =
    groundwater.dataset.wells.find((well) => well.id === selectedWellId) ??
    groundwater.dataset.wells[0] ??
    null;

  const wellAnalysis = useMemo(
    () => (activeWell ? computeWellRainfallAnalysis(analysis.monthly, activeWell, maxLag) : null),
    [analysis.monthly, activeWell, maxLag]
  );

  const scatterPoints = useMemo(
    () => (activeWell ? computeWellRainfallScatter(analysis.monthly, activeWell, scatterLag) : []),
    [analysis.monthly, activeWell, scatterLag]
  );

  const selectedLagData = wellAnalysis?.lags.find((item) => item.lag === scatterLag) ?? null;
  const selectedResponse = wellAnalysis?.responses[scatterLag] ?? null;
  const lagZero = wellAnalysis?.lags.find((item) => item.lag === 0) ?? null;

  const monthlyChart: { labels: string[]; series: RainfallBarSeries[] } = {
    labels: analysis.monthly.map((point) => formatMonthTick(point.date)),
    series: [
      {
        id: 'monthly-rainfall',
        name: 'Monthly rainfall',
        color: '#3572AC',
        values: analysis.monthly.map((point) => point.mm),
      },
    ],
  };

  const annualChart: { labels: string[]; series: RainfallBarSeries[] } = {
    labels: analysis.annual.map((row) => String(row.year)),
    series: [
      {
        id: 'annual-rainfall',
        name: 'Annual rainfall used',
        color: '#1A5FA8',
        values: analysis.annual.map((row) => row.usedMm),
      },
    ],
  };

  const seasonalChart: { labels: string[]; series: RainfallBarSeries[] } = {
    labels: analysis.seasonal.map((row) => String(row.year)),
    series: [
      {
        id: 'pre-monsoon',
        name: 'Pre-monsoon (Jan–May)',
        color: '#C8651C',
        values: analysis.seasonal.map((row) => row.preMm),
      },
      {
        id: 'monsoon',
        name: 'Monsoon (Jun–Sep)',
        color: '#1A5FA8',
        values: analysis.seasonal.map((row) => row.monsoonMm),
      },
      {
        id: 'post-monsoon',
        name: 'Post-monsoon (Oct–Dec)',
        color: '#0d9488',
        values: analysis.seasonal.map((row) => row.postMm),
      },
    ],
  };

  const climatologyChart: { labels: string[]; series: RainfallBarSeries[] } = {
    labels: analysis.climatology.map((row) => row.label.slice(0, 3)),
    series: [
      {
        id: 'climatology',
        name: 'Average monthly rainfall',
        color: '#0E3A60',
        values: analysis.climatology.map((row) => row.avgMm),
      },
    ],
  };

  const filteredEntries = useMemo(
    () =>
      [...dataset.entries]
        .filter((entry) => entryFilter === 'all' || entry.resolution === entryFilter)
        .sort((a, b) => b.date.localeCompare(a.date) || a.resolution.localeCompare(b.resolution)),
    [dataset.entries, entryFilter]
  );

  const entryCounts = useMemo(
    () => ({
      all: dataset.entries.length,
      daily: dataset.entries.filter((entry) => entry.resolution === 'daily').length,
      monthly: dataset.entries.filter((entry) => entry.resolution === 'monthly').length,
      annual: dataset.entries.filter((entry) => entry.resolution === 'annual').length,
    }),
    [dataset.entries]
  );

  const updateDataset = (updater: (previous: RainfallDataset) => RainfallDataset) => {
    setDataset((previous) => ({ ...updater(previous), updatedAt: new Date().toISOString() }));
  };

  const handleAddEntry = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(newDate)) {
      setStatus({ tone: 'error', text: 'Choose a valid date for the rainfall entry.' });
      return;
    }
    const amount = Number(newAmount);
    if (newAmount.trim() === '' || !isFinite(amount) || amount < 0) {
      setStatus({ tone: 'error', text: 'Enter a valid rainfall amount in millimetres.' });
      return;
    }
    const entry: RainfallEntry = {
      id: newRainfallId(),
      date: entryDateForResolution(newDate, newResolution),
      amountMm: amount,
      resolution: newResolution,
    };
    updateDataset((previous) => ({
      ...previous,
      entries: [...previous.entries, entry].sort(
        (a, b) => a.date.localeCompare(b.date) || a.resolution.localeCompare(b.resolution)
      ),
    }));
    setNewAmount('');
    setStatus({
      tone: 'ok',
      text: `Added a ${resolutionLabel(newResolution).toLowerCase()} rainfall entry for ${formatMonth(
        entry.date
      )}.`,
    });
  };

  const handleUpdateEntry = (entryId: string, patch: Partial<RainfallEntry>) => {
    updateDataset((previous) => ({
      ...previous,
      entries: previous.entries
        .map((entry) => {
          if (entry.id !== entryId) return entry;
          const resolution = patch.resolution ?? entry.resolution;
          const rawDate = patch.date ?? entry.date;
          const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
            ? entryDateForResolution(rawDate, resolution)
            : entry.date;
          return { ...entry, ...patch, resolution, date };
        })
        .sort((a, b) => a.date.localeCompare(b.date) || a.resolution.localeCompare(b.resolution)),
    }));
  };

  const handleDeleteEntry = (entryId: string) => {
    updateDataset((previous) => ({
      ...previous,
      entries: previous.entries.filter((entry) => entry.id !== entryId),
    }));
  };

  const handleLoadSample = () => {
    if (
      dataset.entries.length > 0 &&
      !window.confirm('Replace the current rainfall data with DEMONSTRATION DATA (synthetic, not for reporting)?')
    ) {
      return;
    }
    const sample = createSampleRainfallDataset();
    setDataset(sample);
    setEntryFilter('monthly');
    setScatterLag(0);
    setStatus({ tone: 'info', text: 'DEMONSTRATION DATA loaded (synthetic). Do not use for project reporting.' });
  };

  const handleClear = () => {
    if (dataset.entries.length === 0) return;
    if (!window.confirm('Clear all rainfall entries? This cannot be undone.')) return;
    setDataset(createEmptyRainfallDataset());
    setEntryFilter('all');
    setStatus({ tone: 'info', text: 'All rainfall entries cleared.' });
  };

  const handleImportRainfall = async (file: File) => {
    setBusy(true);
    setStatus(null);
    try {
      const result = await parseRainfallFile(file);
      if (result.entries.length === 0) {
        setStatus({
          tone: 'error',
          text: result.errors[0] ?? 'No usable rainfall rows were found in the file.',
        });
        return;
      }
      if (
        dataset.entries.length > 0 &&
        !window.confirm(
          `Replace ${dataset.entries.length} existing rainfall entr${
            dataset.entries.length === 1 ? 'y' : 'ies'
          } with ${result.entries.length} imported entr${result.entries.length === 1 ? 'y' : 'ies'}?`
        )
      ) {
        return;
      }
      updateDataset((previous) => ({
        ...previous,
        name: result.suggestedName || previous.name,
        entries: result.entries,
      }));
      setEntryFilter('monthly');
      setStatus({
        tone: result.errors.length > 0 ? 'info' : 'ok',
        text: `Imported ${result.entries.length} rainfall entr${
          result.entries.length === 1 ? 'y' : 'ies'
        } from ${file.name}.${result.errors.length > 0 ? ` ${result.errors.length} row(s) skipped.` : ''}`,
      });
    } catch {
      setStatus({ tone: 'error', text: 'Could not import the rainfall spreadsheet.' });
    } finally {
      setBusy(false);
    }
  };

  const handleTemplate = async () => {
    setBusy(true);
    try {
      await downloadRainfallTemplate(exportFormat);
      setStatus({ tone: 'ok', text: `Rainfall template downloaded as ${exportFormat.toUpperCase()}.` });
    } catch {
      setStatus({ tone: 'error', text: 'Could not generate the rainfall template.' });
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async () => {
    if (dataset.name.toLowerCase().includes('demonstration') || groundwater.source === 'sample') {
      setStatus({ tone: 'error', text: 'Demonstration data cannot be exported for reporting. Replace it with project data.' });
      return;
    }
    if (dataset.entries.length === 0) {
      setStatus({ tone: 'error', text: 'Add rainfall data before exporting.' });
      return;
    }
    setBusy(true);
    try {
      await exportRainfallAnalysis(
        dataset,
        groundwater.dataset.wells.length > 0 ? groundwater.dataset : null,
        maxLag,
        exportFormat
      );
      setStatus({ tone: 'ok', text: `Rainfall and correlation analysis exported as ${exportFormat.toUpperCase()}.` });
    } catch {
      setStatus({ tone: 'error', text: 'Could not export the rainfall analysis.' });
    } finally {
      setBusy(false);
    }
  };

  const handleReloadGroundwater = () => {
    const saved = loadLocalMonitoringDataset();
    if (!saved || saved.wells.length === 0) {
      setStatus({
        tone: 'error',
        text: 'No saved groundwater monitoring dataset was found. Import wells here or open the Monitoring tab.',
      });
      return;
    }
    setGroundwater({ dataset: saved, source: 'saved' });
    setSelectedWellId(saved.wells[0]?.id ?? null);
    setStatus({
      tone: 'ok',
      text: `Reloaded ${saved.wells.length} monitoring well(s) from the saved dataset.`,
    });
  };

  const handleLoadSampleGroundwater = () => {
    if (!window.confirm('Load DEMONSTRATION groundwater data (synthetic, not for reporting)?')) return;
    const sample = createSampleMonitoringDataset();
    setGroundwater({ dataset: sample, source: 'sample' });
    setSelectedWellId(sample.wells[0]?.id ?? null);
    setStatus({
      tone: 'info',
      text: 'DEMONSTRATION groundwater data loaded (synthetic). Not saved to monitoring storage; do not use for reporting.',
    });
  };

  const handleImportGroundwater = async (file: File) => {
    setBusy(true);
    setStatus(null);
    try {
      const result = await parseMonitoringFile(file, 'depth_bgl');
      if (result.wells.length === 0) {
        setStatus({
          tone: 'error',
          text: result.errors[0] ?? 'No usable groundwater wells were found in the file.',
        });
        return;
      }
      if (
        !window.confirm(
          `Import ${result.wells.length} well(s) and replace the saved groundwater monitoring dataset?`
        )
      ) {
        return;
      }
      const now = new Date().toISOString();
      const imported: MonitoringDataset = {
        id: newMonitoringId(),
        name: result.suggestedName || 'Groundwater Monitoring Dataset',
        wells: result.wells,
        constructionDate: null,
        createdAt: now,
        updatedAt: now,
      };
      saveLocalMonitoringDataset(imported);
      setGroundwater({ dataset: imported, source: 'saved' });
      setSelectedWellId(imported.wells[0]?.id ?? null);
      setStatus({
        tone: 'ok',
        text: `Imported ${result.wells.length} groundwater well(s) for correlation analysis.`,
      });
    } catch {
      setStatus({ tone: 'error', text: 'Could not import the groundwater spreadsheet.' });
    } finally {
      setBusy(false);
    }
  };

  const sourceBadge =
    groundwater.source === 'saved'
      ? { label: 'Saved monitoring data', tone: 'bg-emerald-50 text-emerald-700 border-emerald-200' }
      : { label: 'DEMONSTRATION (synthetic)', tone: 'bg-amber-50 text-amber-700 border-amber-200' };

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-extrabold text-slate-900 flex items-center gap-2">
            <CloudRain size={20} className="text-sky-600" />
            Rainfall &amp; groundwater response
          </h2>
          <p className="text-xs text-slate-500 mt-1 max-w-2xl">
            Record or upload daily, monthly, and annual rainfall, inspect seasonal distribution, and
            test lagged correlation against observed water levels.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleLoadSample}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-slate-600 border border-slate-200 bg-white hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <RefreshCw size={13} /> Load demo data
          </button>
          <button
            type="button"
            onClick={handleClear}
            disabled={dataset.entries.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-red-600 border border-red-200 bg-white hover:bg-red-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <Trash2 size={13} /> Clear all
          </button>
        </div>
      </div>

      {status && (
        <div
          className={`flex items-start justify-between gap-3 rounded-xl border px-3 py-2 text-xs font-medium ${
            status.tone === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : status.tone === 'error'
                ? 'bg-red-50 border-red-200 text-red-700'
                : 'bg-sky-50 border-sky-200 text-sky-700'
          }`}
        >
          <span className="flex items-start gap-1.5">
            {status.tone === 'ok' ? (
              <CheckCircle2 size={14} className="mt-0.5 shrink-0" />
            ) : status.tone === 'error' ? (
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
            ) : (
              <Info size={14} className="mt-0.5 shrink-0" />
            )}
            {status.text}
          </span>
          <button
            type="button"
            onClick={() => setStatus(null)}
            className="opacity-60 hover:opacity-100 cursor-pointer"
            aria-label="Dismiss message"
          >
            <X size={14} />
          </button>
        </div>
      )}

      <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-900 flex items-start gap-2.5">
        <AlertTriangle size={16} className="text-amber-600 mt-0.5 shrink-0" />
        <div className="text-[11px] leading-relaxed">
          <span className="font-bold">Correlation is not recharge attribution.</span> Rainfall and
          water-level association is statistical only. It does not establish causation or quantify
          recharge volume without separate hydrogeological assumptions.
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-6">
            <label
              htmlFor="rainfall-name"
              className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1.5"
            >
              Dataset name
            </label>
            <input
              id="rainfall-name"
              type="text"
              value={dataset.name}
              onChange={(event) =>
                updateDataset((previous) => ({ ...previous, name: event.target.value }))
              }
              className="w-full px-3 py-2 text-sm font-medium bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
            />
            {dataset.name.toLowerCase().includes('sample') && (
              <p className="mt-1 text-[9px] text-amber-600">
                Sample rainfall values are illustrative — replace them with local gauge or agency data.
              </p>
            )}
          </div>
          <div className="md:col-span-3">
            <span className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1.5">
              Recorded period
            </span>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-mono text-slate-600">
              {formatDateRange(analysis.summary.startDate, analysis.summary.endDate)}
            </div>
          </div>
          <div className="md:col-span-3">
            <span className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1.5">
              Entry mix
            </span>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[10px] font-mono text-slate-500">
              <div className="flex justify-between gap-2">
                <span>Daily</span>
                <span className="text-slate-700">{entryCounts.daily}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Monthly</span>
                <span className="text-slate-700">{entryCounts.monthly}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Annual</span>
                <span className="text-slate-700">{entryCounts.annual}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {analysis.warnings.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-800 space-y-1">
          <p className="font-bold flex items-center gap-1.5">
            <AlertTriangle size={13} /> Entry handling notices
          </p>
          <ul className="list-disc pl-5 space-y-0.5">
            {analysis.warnings.slice(0, 6).map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
          {analysis.warnings.length > 6 && (
            <p className="text-[10px]">Plus {analysis.warnings.length - 6} more notice(s).</p>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Total rainfall used
          </span>
          <div className="flex items-baseline gap-1.5 mt-1">
            <span className="text-3xl font-extrabold font-mono text-slate-900">
              {formatNumber(analysis.summary.totalUsedMm, 1)}
            </span>
            <span className="text-xs text-slate-400 font-medium">mm</span>
          </div>
          <p className="text-[10px] text-slate-400 mt-2">
            {analysis.summary.years.length} year(s) with annual totals
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Monthly rainfall recorded
          </span>
          <div className="flex items-baseline gap-1.5 mt-1">
            <span className="text-3xl font-extrabold font-mono text-slate-900">
              {formatNumber(analysis.summary.totalMonthlyMm, 1)}
            </span>
            <span className="text-xs text-slate-400 font-medium">mm</span>
          </div>
          <p className="text-[10px] text-slate-400 mt-2">
            {analysis.monthly.length} month(s) with usable rainfall
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Wet days
          </span>
          <div className="flex items-baseline gap-1.5 mt-1">
            <span className="text-3xl font-extrabold font-mono text-slate-900">
              {analysis.summary.rainDayCount.toLocaleString()}
            </span>
            <span className="text-xs text-slate-400 font-medium">days</span>
          </div>
          <p className="text-[10px] text-slate-400 mt-2">
            From {analysis.summary.dailyCount.toLocaleString()} daily entries
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Annual coverage
          </span>
          <div className="flex items-baseline gap-1.5 mt-1">
            <span className="text-2xl font-extrabold font-mono text-slate-900 leading-tight">
              {analysis.summary.years.length > 0
                ? `${analysis.summary.years[0]}–${analysis.summary.years[analysis.summary.years.length - 1]}`
                : '—'}
            </span>
          </div>
          <p className="text-[10px] text-slate-400 mt-2">
            {analysis.summary.years.length} year(s) · {analysis.summary.entryCount} entries
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8 bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display font-bold text-slate-800 text-sm flex items-center gap-2">
                <BarChart3 size={16} className="text-sky-600" />
                Rainfall distribution
              </h3>
              <p className="text-[10px] text-slate-400 mt-0.5">
                Daily records are summed into months; reported annual totals are compared separately.
              </p>
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={() => setChartMode('monthly')}
                className={`px-2.5 py-1 text-[10px] font-bold rounded-md transition-colors cursor-pointer ${
                  chartMode === 'monthly' ? 'bg-white text-sky-600 shadow-xs' : 'text-slate-400'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setChartMode('annual')}
                className={`px-2.5 py-1 text-[10px] font-bold rounded-md transition-colors cursor-pointer ${
                  chartMode === 'annual' ? 'bg-white text-sky-600 shadow-xs' : 'text-slate-400'
                }`}
              >
                Annual totals
              </button>
            </div>
          </div>
          <div className="px-4 py-4">
            <RainfallBarChart
              labels={chartMode === 'monthly' ? monthlyChart.labels : annualChart.labels}
              series={chartMode === 'monthly' ? monthlyChart.series : annualChart.series}
              emptyMessage="Add rainfall entries to plot the distribution."
            />
          </div>
          <p className="px-5 pb-3 text-[10px] text-slate-400">
            Monthly values use daily sums where available, otherwise monthly totals. Annual totals
            show the value used after the same precedence rule.
          </p>
        </div>

        <div className="xl:col-span-4 space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="font-display font-bold text-slate-800 text-sm flex items-center gap-2">
                <Database size={16} className="text-indigo-600" />
                Groundwater data
              </h3>
              <span className={`rounded-full border px-2 py-0.5 text-[9px] font-semibold ${sourceBadge.tone}`}>
                {sourceBadge.label}
              </span>
            </div>

            {groundwater.dataset.wells.length === 0 && (
              <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[10px] text-amber-700">
                No monitoring dataset loaded. Import groundwater data or load demonstration data explicitly (not for reporting).
              </p>
            )}

            <label
              htmlFor="rainfall-well"
              className="block text-[9px] font-bold uppercase tracking-wider text-slate-400 mb-1"
            >
              Monitoring well
            </label>
            <select
              id="rainfall-well"
              value={activeWell?.id ?? ''}
              onChange={(event) => setSelectedWellId(event.target.value || null)}
              disabled={groundwater.dataset.wells.length === 0}
              className="w-full px-2 py-1.5 text-[11px] bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500 disabled:bg-slate-50 disabled:text-slate-400 cursor-pointer"
            >
              {groundwater.dataset.wells.length === 0 && <option value="">No wells available</option>}
              {groundwater.dataset.wells.map((well) => (
                <option key={well.id} value={well.id}>
                  {well.name}
                </option>
              ))}
            </select>
            {activeWell && (
              <p className="mt-1 text-[10px] text-slate-400">
                {measurementKindShort(activeWell.measurementKind)} · {activeWell.readings.length}{' '}
                reading(s)
              </p>
            )}

            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                <div className="text-[8px] font-bold uppercase tracking-wider text-slate-400">
                  Max lag
                </div>
                <select
                  value={maxLag}
                  onChange={(event) => setMaxLag(Number(event.target.value))}
                  className="mt-0.5 w-full bg-transparent text-sm font-mono font-bold text-slate-800 focus:outline-none cursor-pointer"
                  aria-label="Maximum rainfall lag in months"
                >
                  {Array.from({ length: 13 }, (_, index) => (
                    <option key={index} value={index}>
                      {index} month{index === 1 ? '' : 's'}
                    </option>
                  ))}
                </select>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                <div className="text-[8px] font-bold uppercase tracking-wider text-slate-400">
                  Best lag
                </div>
                <div className="mt-0.5 text-sm font-mono font-bold text-slate-800">
                  {wellAnalysis?.bestLag !== null && wellAnalysis?.bestLag !== undefined
                    ? `${wellAnalysis.bestLag} mo`
                    : '—'}
                </div>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={handleReloadGroundwater}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[10px] font-semibold rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                <RefreshCw size={12} /> Reload
              </button>
              <button
                type="button"
                onClick={handleLoadSampleGroundwater}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[10px] font-semibold rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                <Database size={12} /> Demo wells
              </button>
              <label
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[10px] font-semibold rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer ${
                  busy ? 'opacity-50 pointer-events-none' : ''
                }`}
              >
                <Upload size={12} /> Import wells
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                  className="sr-only"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void handleImportGroundwater(file);
                    event.target.value = '';
                  }}
                />
              </label>
            </div>

            <button
              type="button"
              onClick={onNavigateToMonitoring}
              className="mt-3 inline-flex items-center gap-1 text-[10px] font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
            >
              Manage wells in Monitoring <ArrowRight size={11} />
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
            <h3 className="font-display font-bold text-slate-800 text-sm flex items-center gap-2 mb-3">
              <SlidersHorizontal size={16} className="text-sky-600" />
              Lag correlation snapshot
            </h3>
            {!wellAnalysis ? (
              <p className="text-xs text-slate-400 py-3 text-center">
                Select a monitoring well with water-level readings.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-center">
                    <div className="text-[8px] font-bold uppercase tracking-wider text-slate-400">
                      Best lag
                    </div>
                    <div className="text-lg font-extrabold font-mono text-slate-900">
                      {wellAnalysis.bestLag !== null ? `${wellAnalysis.bestLag} mo` : '—'}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-center">
                    <div className="text-[8px] font-bold uppercase tracking-wider text-slate-400">
                      Best r
                    </div>
                    <div className="text-lg font-extrabold font-mono text-slate-900">
                      {wellAnalysis.bestR !== null ? wellAnalysis.bestR.toFixed(2) : '—'}
                    </div>
                    <div className="text-[8px] text-slate-400">{strengthLabel(wellAnalysis.bestR)}</div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-center">
                    <div className="text-[8px] font-bold uppercase tracking-wider text-slate-400">
                      Lag-0 r
                    </div>
                    <div className="text-lg font-extrabold font-mono text-slate-900">
                      {lagZero?.r !== null && lagZero?.r !== undefined ? lagZero.r.toFixed(2) : '—'}
                    </div>
                  </div>
                </div>
                <p className="mt-2 text-[10px] text-slate-400">
                  {wellAnalysis.bestPairCount} paired month(s) at the best lag ·{' '}
                  {wellAnalysis.wellMonthlyCount} water-level month(s) available.
                </p>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="font-display font-bold text-slate-800 text-sm flex items-center gap-2">
                <Waves size={16} className="text-teal-600" />
                Seasonal rainfall pattern
              </h3>
              <p className="text-[10px] text-slate-400 mt-0.5">
                Pre-monsoon Jan–May · Monsoon Jun–Sep · Post-monsoon Oct–Dec
              </p>
            </div>
          </div>
          <RainfallBarChart
            labels={seasonalChart.labels}
            series={seasonalChart.series}
            height={260}
            emptyMessage="Monthly rainfall is needed to split the year into seasons."
          />
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="font-display font-bold text-slate-800 text-sm flex items-center gap-2">
                <CalendarRange size={16} className="text-indigo-600" />
                Monthly climatology
              </h3>
              <p className="text-[10px] text-slate-400 mt-0.5">
                Average rainfall by calendar month across the available years.
              </p>
            </div>
          </div>
          <RainfallBarChart
            labels={climatologyChart.labels}
            series={climatologyChart.series}
            height={260}
            emptyMessage="Add monthly rainfall to build a climatology."
          />
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100">
            <h3 className="font-display font-bold text-slate-800 text-sm flex items-center gap-2">
              <Waves size={16} className="text-teal-600" />
              Seasonal totals
            </h3>
          </div>
          {analysis.seasonal.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">No seasonal rainfall yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-400">
                  <tr>
                    <th className="text-left font-bold uppercase tracking-wider text-[9px] px-3 py-2">Year</th>
                    <th className="text-right font-bold uppercase tracking-wider text-[9px] px-2 py-2">
                      Pre-monsoon
                    </th>
                    <th className="text-right font-bold uppercase tracking-wider text-[9px] px-2 py-2">
                      Monsoon
                    </th>
                    <th className="text-right font-bold uppercase tracking-wider text-[9px] px-2 py-2">
                      Post-monsoon
                    </th>
                    <th className="text-right font-bold uppercase tracking-wider text-[9px] px-2 py-2">
                      Total
                    </th>
                    <th className="text-right font-bold uppercase tracking-wider text-[9px] px-2 py-2">
                      Monsoon share
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analysis.seasonal.map((row) => (
                    <tr key={row.year} className="hover:bg-slate-50/60">
                      <td className="px-3 py-2 font-mono font-semibold text-slate-700">{row.year}</td>
                      <td className="px-2 py-2 text-right font-mono text-slate-600">
                        {formatNumber(row.preMm, 1)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-sky-700 font-semibold">
                        {formatNumber(row.monsoonMm, 1)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-slate-600">
                        {formatNumber(row.postMm, 1)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono font-semibold text-slate-700">
                        {formatNumber(row.totalMm, 1)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-slate-500">
                        {row.monsoonPct !== null ? `${row.monsoonPct.toFixed(1)}%` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="px-5 py-2 border-t border-slate-100 text-[10px] text-slate-400">
            Totals use available monthly data; a season is blank when it has no monthly entries.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100">
            <h3 className="font-display font-bold text-slate-800 text-sm flex items-center gap-2">
              <Table2 size={16} className="text-sky-600" />
              Annual totals
            </h3>
          </div>
          {analysis.annual.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">No annual totals yet.</p>
          ) : (
            <div className="overflow-x-auto max-h-[360px] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-400 sticky top-0 z-10">
                  <tr>
                    <th className="text-left font-bold uppercase tracking-wider text-[9px] px-3 py-2">Year</th>
                    <th className="text-right font-bold uppercase tracking-wider text-[9px] px-2 py-2">
                      Monthly-derived
                    </th>
                    <th className="text-right font-bold uppercase tracking-wider text-[9px] px-2 py-2">
                      Reported
                    </th>
                    <th className="text-right font-bold uppercase tracking-wider text-[9px] px-2 py-2">
                      Used
                    </th>
                    <th className="text-right font-bold uppercase tracking-wider text-[9px] px-2 py-2">
                      Difference
                    </th>
                    <th className="text-right font-bold uppercase tracking-wider text-[9px] px-2 py-2">
                      Months
                    </th>
                    <th className="text-left font-bold uppercase tracking-wider text-[9px] px-2 py-2">
                      Source
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {[...analysis.annual].reverse().map((row) => (
                    <tr key={row.year} className="hover:bg-slate-50/60">
                      <td className="px-3 py-2 font-mono font-semibold text-slate-700">{row.year}</td>
                      <td className="px-2 py-2 text-right font-mono text-slate-600">
                        {formatNumber(row.monthlyDerivedMm, 1)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-slate-600">
                        {formatNumber(row.reportedAnnualMm, 1)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono font-semibold text-slate-800">
                        {formatNumber(row.usedMm, 1)}
                      </td>
                      <td
                        className={`px-2 py-2 text-right font-mono ${
                          row.differenceMm !== null && Math.abs(row.differenceMm) > 0.05
                            ? 'text-amber-600'
                            : 'text-slate-400'
                        }`}
                      >
                        {row.differenceMm !== null ? formatSigned(row.differenceMm, 1) : '—'}
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-slate-500">
                        {row.monthsWithData}/12
                      </td>
                      <td className="px-2 py-2">
                        <span className="inline-flex rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold text-slate-500">
                          {annualSourceLabel(row.source)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="px-5 py-2 border-t border-slate-100 text-[10px] text-slate-400">
            Difference = reported annual minus monthly-derived total. The monthly-derived total is used
            whenever any monthly data exist for that year.
          </p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display font-bold text-slate-800 text-sm flex items-center gap-2">
              <CloudRain size={16} className="text-sky-600" />
              Rainfall–groundwater response
            </h3>
            <p className="text-[10px] text-slate-400 mt-0.5">
              Pearson correlation between monthly rainfall and water-table level at lags of 0–{maxLag}{' '}
              months.
            </p>
          </div>
          {activeWell && (
            <span className="text-[10px] font-mono text-slate-400 truncate max-w-[220px]">
              {activeWell.name} · {measurementKindShort(activeWell.measurementKind)}
            </span>
          )}
        </div>

        {!activeWell || groundwater.dataset.wells.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <Database size={28} className="mx-auto text-slate-300 mb-2" />
            <p className="text-sm font-medium text-slate-500">Add groundwater observations to test correlation.</p>
            <p className="text-xs text-slate-400 mt-1">
              Load demonstration wells above, import a spreadsheet, or manage wells in the Monitoring tab.
            </p>
            <button
              type="button"
              onClick={onNavigateToMonitoring}
              className="mt-3 inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-[10px] font-semibold text-white hover:bg-indigo-700 cursor-pointer"
            >
              Open Monitoring <ArrowRight size={11} />
            </button>
          </div>
        ) : (
          <div className="p-5 space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                <div className="text-[8px] font-bold uppercase tracking-wider text-slate-400">
                  Best lag
                </div>
                <div className="text-xl font-extrabold font-mono text-slate-900">
                  {wellAnalysis?.bestLag !== null && wellAnalysis?.bestLag !== undefined
                    ? `${wellAnalysis.bestLag} mo`
                    : '—'}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                <div className="text-[8px] font-bold uppercase tracking-wider text-slate-400">
                  Best r
                </div>
                <div className="text-xl font-extrabold font-mono text-slate-900">
                  {wellAnalysis?.bestR !== null && wellAnalysis?.bestR !== undefined
                    ? wellAnalysis.bestR.toFixed(2)
                    : '—'}
                </div>
                <div className="text-[8px] text-slate-400">{strengthLabel(wellAnalysis?.bestR)}</div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                <div className="text-[8px] font-bold uppercase tracking-wider text-slate-400">
                  Pairs at best lag
                </div>
                <div className="text-xl font-extrabold font-mono text-slate-900">
                  {wellAnalysis?.bestPairCount ?? 0}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                <div className="text-[8px] font-bold uppercase tracking-wider text-slate-400">
                  Lag-0 r
                </div>
                <div className="text-xl font-extrabold font-mono text-slate-900">
                  {lagZero?.r !== null && lagZero?.r !== undefined ? lagZero.r.toFixed(2) : '—'}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                <div className="text-[8px] font-bold uppercase tracking-wider text-slate-400">
                  Water-level months
                </div>
                <div className="text-xl font-extrabold font-mono text-slate-900">
                  {wellAnalysis?.wellMonthlyCount ?? 0}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
              <div className="xl:col-span-5">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <h4 className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Correlation by lag
                  </h4>
                  <span className="text-[9px] text-slate-400">Click a row to plot it</span>
                </div>
                <div className="overflow-x-auto max-h-[300px] overflow-y-auto rounded-lg border border-slate-200">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-slate-400 sticky top-0 z-10">
                      <tr>
                        <th className="text-left font-bold uppercase tracking-wider text-[9px] px-2.5 py-2">
                          Lag
                        </th>
                        <th className="text-right font-bold uppercase tracking-wider text-[9px] px-2.5 py-2">
                          r
                        </th>
                        <th className="text-right font-bold uppercase tracking-wider text-[9px] px-2.5 py-2">
                          Pairs
                        </th>
                        <th className="text-left font-bold uppercase tracking-wider text-[9px] px-2.5 py-2">
                          Strength
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {wellAnalysis?.lags.map((item) => {
                        const best = wellAnalysis.bestLag === item.lag;
                        const selected = scatterLag === item.lag;
                        return (
                          <tr
                            key={item.lag}
                            onClick={() => setScatterLag(item.lag)}
                            className={`cursor-pointer transition-colors ${
                              selected ? 'bg-sky-50' : 'hover:bg-slate-50/70'
                            }`}
                          >
                            <td className="px-2.5 py-2 font-mono text-slate-600">
                              <span className="flex items-center gap-1.5">
                                {item.lag} mo
                                {best && (
                                  <span className="rounded-full bg-emerald-100 px-1.5 py-0.5 text-[8px] font-bold text-emerald-700">
                                    BEST
                                  </span>
                                )}
                              </span>
                            </td>
                            <td className="px-2.5 py-2 text-right font-mono font-semibold text-slate-700">
                              {item.r !== null ? item.r.toFixed(2) : '—'}
                            </td>
                            <td className="px-2.5 py-2 text-right font-mono text-slate-500">
                              {item.pairCount}
                            </td>
                            <td className="px-2.5 py-2 text-slate-500">
                              <span className="inline-flex rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold">
                                {strengthLabel(item.r)}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="xl:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                  <h4 className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Scatter at selected lag
                  </h4>
                  <div className="flex items-center gap-1.5">
                    {wellAnalysis?.bestLag !== null && wellAnalysis?.bestLag !== undefined && (
                      <button
                        type="button"
                        onClick={() => setScatterLag(wellAnalysis.bestLag ?? 0)}
                        className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[9px] font-bold text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                      >
                        Use best lag
                      </button>
                    )}
                    <select
                      value={scatterLag}
                      onChange={(event) => setScatterLag(Number(event.target.value))}
                      className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[9px] font-semibold text-slate-600 focus:outline-none focus:border-sky-500 cursor-pointer"
                      aria-label="Select lag for scatter plot"
                    >
                      {Array.from({ length: maxLag + 1 }, (_, index) => (
                        <option key={index} value={index}>
                          Lag {index}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <ScatterChart
                  points={scatterPoints}
                  color={activeWell.color}
                  correlation={selectedLagData?.r ?? null}
                  xLabel={
                    scatterLag === 0
                      ? 'Rainfall (mm)'
                      : `Rainfall ${scatterLag} month${scatterLag === 1 ? '' : 's'} earlier (mm)`
                  }
                />

                <div className="mt-3">
                  {!selectedResponse ? (
                    <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-3 text-[10px] text-slate-500">
                      Not enough paired months to split wet and dry conditions at lag {scatterLag}. Wet/dry
                      comparison needs at least three months on each side of the median rainfall.
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-2">
                      <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-2.5">
                        <div className="text-[8px] font-bold uppercase tracking-wider text-sky-500">
                          Wet months
                        </div>
                        <div className="mt-0.5 text-lg font-extrabold font-mono text-sky-800">
                          {formatSigned(selectedResponse.wetAvgAnomaly, 2)} m
                        </div>
                        <p className="text-[9px] text-sky-600">
                          {selectedResponse.wetCount} months · avg anomaly
                        </p>
                      </div>
                      <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-2.5">
                        <div className="text-[8px] font-bold uppercase tracking-wider text-amber-500">
                          Dry months
                        </div>
                        <div className="mt-0.5 text-lg font-extrabold font-mono text-amber-800">
                          {formatSigned(selectedResponse.dryAvgAnomaly, 2)} m
                        </div>
                        <p className="text-[9px] text-amber-600">
                          {selectedResponse.dryCount} months · avg anomaly
                        </p>
                      </div>
                      <div
                        className={`rounded-xl border p-2.5 ${
                          selectedResponse.difference === null
                            ? 'border-slate-200 bg-slate-50'
                            : selectedResponse.difference >= 0
                              ? 'border-emerald-200 bg-emerald-50/60'
                              : 'border-rose-200 bg-rose-50/60'
                        }`}
                      >
                        <div className="text-[8px] font-bold uppercase tracking-wider text-slate-400">
                          Wet minus dry
                        </div>
                        <div
                          className={`mt-0.5 text-lg font-extrabold font-mono ${
                            selectedResponse.difference === null
                              ? 'text-slate-500'
                              : selectedResponse.difference >= 0
                                ? 'text-emerald-700'
                                : 'text-rose-700'
                          }`}
                        >
                          {formatSigned(selectedResponse.difference, 2)} m
                        </div>
                        <p className="text-[9px] text-slate-500">
                          median rain {formatNumber(selectedResponse.medianRainfallMm, 1)} mm
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <p className="text-[10px] text-slate-400">
              Positive r means wetter months tend to coincide with a higher water table. A lag of{' '}
              <span className="font-mono">{scatterLag}</span> compares rainfall{' '}
              {scatterLag === 0 ? 'in the same month' : `${scatterLag} month(s) earlier`} with the
              current month&apos;s water level. Anomalies are relative to each well&apos;s mean. These
              results describe association, not recharge attribution.
            </p>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display font-bold text-slate-800 text-sm flex items-center gap-2">
                <Table2 size={16} className="text-sky-600" />
                Rainfall entries
              </h3>
              <p className="text-[10px] text-slate-400 mt-0.5">
                Edit values inline. Daily records take precedence over monthly totals for the same month.
              </p>
            </div>
            <span className="text-[10px] font-mono text-slate-400">
              {entryCounts.all} entr{entryCounts.all === 1 ? 'y' : 'ies'}
            </span>
          </div>

          <div className="px-4 pt-4">
            <div className="grid grid-cols-12 gap-1.5 items-end">
              <div className="col-span-3">
                <label className="block text-[8px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Resolution
                </label>
                <select
                  value={newResolution}
                  onChange={(event) => setNewResolution(event.target.value as RainfallResolution)}
                  className="w-full px-1.5 py-1.5 text-[10px] bg-white border border-slate-200 rounded-md focus:outline-none focus:border-sky-500 cursor-pointer"
                >
                  <option value="daily">Daily</option>
                  <option value="monthly">Monthly</option>
                  <option value="annual">Annual</option>
                </select>
              </div>
              <div className="col-span-4">
                <label className="block text-[8px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Date
                </label>
                <input
                  type="date"
                  value={newDate}
                  onChange={(event) => setNewDate(event.target.value)}
                  className="w-full px-1.5 py-1.5 text-[10px] font-mono bg-white border border-slate-200 rounded-md focus:outline-none focus:border-sky-500"
                />
              </div>
              <div className="col-span-3">
                <label className="block text-[8px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                  Rainfall (mm)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={newAmount}
                  onChange={(event) => setNewAmount(event.target.value)}
                  placeholder="0.0"
                  className="w-full px-1.5 py-1.5 text-[10px] font-mono text-right bg-white border border-slate-200 rounded-md focus:outline-none focus:border-sky-500"
                />
              </div>
              <button
                type="button"
                onClick={handleAddEntry}
                className="col-span-2 inline-flex items-center justify-center gap-0.5 rounded-md bg-sky-600 px-2 py-1.5 text-[10px] font-bold text-white hover:bg-sky-700 transition-colors cursor-pointer"
              >
                <Plus size={12} /> Add
              </button>
            </div>
            <p className="mt-1 text-[9px] text-slate-400">
              {newResolution === 'daily'
                ? 'The full date is stored.'
                : newResolution === 'monthly'
                  ? 'Only the year and month are stored.'
                  : 'Only the year is stored; the entry is treated as an annual total.'}
            </p>
          </div>

          <div className="px-4 py-3 flex flex-wrap items-center gap-1">
            {(['all', 'daily', 'monthly', 'annual'] as const).map((filter) => (
              <button
                key={filter}
                type="button"
                onClick={() => setEntryFilter(filter)}
                className={`rounded-full border px-2 py-0.5 text-[9px] font-semibold transition-colors cursor-pointer ${
                  entryFilter === filter
                    ? 'border-sky-300 bg-sky-50 text-sky-700'
                    : 'border-slate-200 bg-white text-slate-400 hover:bg-slate-50'
                }`}
              >
                {filter === 'all' ? 'All' : resolutionLabel(filter)} ({entryCounts[filter]})
              </button>
            ))}
          </div>

          <div className="px-4 pb-4">
            <div className="grid grid-cols-12 gap-1 mb-1 px-0.5 text-[8px] font-bold uppercase tracking-wider text-slate-400">
              <span className="col-span-3">Resolution</span>
              <span className="col-span-4">Date</span>
              <span className="col-span-3 text-right">Rainfall (mm)</span>
              <span className="col-span-2" />
            </div>
            <div className="max-h-[360px] overflow-y-auto pr-1 space-y-1">
              {filteredEntries.length === 0 ? (
                <p className="text-[10px] text-slate-400 py-4 text-center">
                  No {entryFilter === 'all' ? '' : `${entryFilter} `}entries. Add one above.
                </p>
              ) : (
                filteredEntries.map((entry) => (
                  <div key={entry.id} className="grid grid-cols-12 gap-1 items-center">
                    <select
                      value={entry.resolution}
                      onChange={(event) =>
                        handleUpdateEntry(entry.id, {
                          resolution: event.target.value as RainfallResolution,
                        })
                      }
                      className="col-span-3 px-1 py-1 text-[10px] bg-white border border-slate-200 rounded focus:outline-none focus:border-sky-500 cursor-pointer"
                    >
                      <option value="daily">Daily</option>
                      <option value="monthly">Monthly</option>
                      <option value="annual">Annual</option>
                    </select>
                    <input
                      type="date"
                      value={entry.date}
                      onChange={(event) => {
                        const date = event.target.value;
                        if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
                          handleUpdateEntry(entry.id, { date });
                        }
                      }}
                      className="col-span-4 px-1 py-1 text-[10px] font-mono bg-white border border-slate-200 rounded focus:outline-none focus:border-sky-500"
                    />
                    <input
                      key={`amount-${entry.id}-${entry.amountMm}`}
                      type="number"
                      step="0.1"
                      min="0"
                      defaultValue={entry.amountMm}
                      onBlur={(event) => {
                        const text = event.target.value.trim();
                        const next = Number(text);
                        if (text !== '' && isFinite(next) && next >= 0) {
                          handleUpdateEntry(entry.id, { amountMm: next });
                        } else {
                          event.target.value = String(entry.amountMm);
                        }
                      }}
                      className="col-span-3 px-1 py-1 text-[10px] font-mono text-right bg-white border border-slate-200 rounded focus:outline-none focus:border-sky-500"
                    />
                    <button
                      type="button"
                      onClick={() => handleDeleteEntry(entry.id)}
                      className="col-span-2 flex items-center justify-center text-slate-300 hover:text-red-600 transition-colors cursor-pointer"
                      aria-label={`Delete rainfall entry from ${entry.date}`}
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="xl:col-span-5 space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
            <h3 className="font-display font-bold text-slate-800 text-sm flex items-center gap-2">
              <FileSpreadsheet size={16} className="text-sky-600" />
              Excel import &amp; export
            </h3>
            <p className="text-[10px] text-slate-400 leading-relaxed">
              Columns are auto-detected from names such as <code className="font-mono">Resolution, Date / Period, Rainfall (mm)</code>.
              Extra columns are ignored, resolution is inferred when omitted, and common labels (for example Monthly Date / Monthly Actual) are recognised. CSV, TSV and TXT files are also accepted.
            </p>
            <div className="flex flex-wrap gap-1.5">
              <label
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[10px] font-semibold rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer ${
                  busy ? 'opacity-50 pointer-events-none' : ''
                }`}
              >
                <Upload size={12} /> Import rainfall
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                  className="sr-only"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void handleImportRainfall(file);
                    event.target.value = '';
                  }}
                />
              </label>
              <select
                value={exportFormat}
                onChange={(e) => setExportFormat(e.target.value as ExportFormat)}
                aria-label="Export format"
                className="px-2 py-1.5 text-[10px] font-semibold rounded-lg border border-slate-200 text-slate-600 bg-white focus:outline-none focus:border-indigo-500 cursor-pointer"
              >
                <option value="xlsx">Excel (.xlsx)</option>
                <option value="csv">CSV (.csv)</option>
                <option value="txt">Text (.txt)</option>
              </select>
              <button
                type="button"
                onClick={() => void handleTemplate()}
                disabled={busy}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[10px] font-semibold rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                <Download size={12} /> Template
              </button>
              <button
                type="button"
                onClick={() => void handleExport()}
                disabled={busy || dataset.entries.length === 0}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[10px] font-semibold rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <Download size={12} /> Export analysis
              </button>
            </div>
            <p className="text-[10px] text-slate-400">Rainfall data is saved automatically in this browser.</p>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-2">
            <h3 className="font-display font-bold text-slate-800 text-sm flex items-center gap-2">
              <Info size={16} className="text-slate-500" />
              How rainfall entries combine
            </h3>
            <ul className="list-disc pl-4 space-y-1 text-[10px] leading-relaxed text-slate-500">
              <li>Daily records are summed into monthly totals; duplicate dates are added together.</li>
              <li>
                A monthly total is used only when no daily records exist for that month. Daily records win
                on overlap.
              </li>
              <li>
                Reported annual totals are compared with monthly-derived totals but used only when the year
                has no monthly data.
              </li>
              <li>
                Correlation uses the resulting monthly rainfall series. It is a statistical association,
                not a recharge measurement.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
