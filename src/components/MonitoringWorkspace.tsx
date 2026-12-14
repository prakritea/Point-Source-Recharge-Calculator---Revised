import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CalendarRange,
  CheckCircle2,
  CloudRain,
  Download,
  Droplets,
  FileSpreadsheet,
  Gauge,
  Info,
  LineChart,
  Minus,
  Plus,
  RefreshCw,
  Table2,
  Trash2,
  TrendingDown,
  TrendingUp,
  Upload,
  Waves,
  X,
} from 'lucide-react';
import type {
  MonitoringDataset,
  MonitoringReading,
  MonitoringWellSeries,
  WaterLevelMeasurementKind,
} from '../types';
import type { ExportFormat } from '../lib/tabular';
import {
  WELL_COLORS,
  computeBeforeAfter,
  computeDatasetStats,
  computeRainfallScatter,
  computeSeasonalRows,
  createEmptyMonitoringDataset,
  createSampleMonitoringDataset,
  downloadMonitoringTemplate,
  exportMonitoringDataset,
  formatDateRange,
  formatMonth,
  loadLocalMonitoringDataset,
  measurementKindLabel,
  measurementKindShort,
  newMonitoringId,
  parseMonitoringFile,
  saveLocalMonitoringDataset,
} from '../lib/monitoring';
import TimeseriesChart, { type ChartSeries } from './TimeseriesChart';
import ScatterChart from './ScatterChart';

interface MonitoringWorkspaceProps {
  specificYield: number | null;
  areaInfluenceM2: number | null;
  onNavigateToCalculator: () => void;
}

interface StatusMessage {
  tone: 'ok' | 'error' | 'info';
  text: string;
}

function formatNumber(value: number | null | undefined, decimals = 2): string {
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

function trendInfo(value: number | null | undefined) {
  if (value === null || value === undefined || !isFinite(value)) {
    return { label: 'No trend', tone: 'text-slate-400', Icon: Minus };
  }
  if (value > 0.02) return { label: 'Rising water table', tone: 'text-emerald-600', Icon: TrendingUp };
  if (value < -0.02) return { label: 'Declining water table', tone: 'text-rose-600', Icon: TrendingDown };
  return { label: 'Stable', tone: 'text-slate-500', Icon: Minus };
}

function strengthLabel(value: number | null | undefined): string {
  if (value === null || value === undefined || !isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 0.7) return 'Strong';
  if (abs >= 0.4) return 'Moderate';
  if (abs >= 0.2) return 'Weak';
  return 'Very weak';
}

function TrendBadge({ value, compact = false }: { value: number | null | undefined; compact?: boolean }) {
  const info = trendInfo(value);
  const Icon = info.Icon;
  return (
    <span className={`inline-flex items-center gap-1 font-semibold ${info.tone} ${compact ? 'text-[10px]' : 'text-xs'}`}>
      <Icon size={compact ? 12 : 14} />
      {info.label}
    </span>
  );
}

function RiseBadge({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined || !isFinite(value)) {
    return <span className="text-slate-400">—</span>;
  }
  const positive = value >= 0;
  return (
    <span
      className={`inline-flex items-center gap-1 font-mono font-semibold ${
        positive ? 'text-emerald-600' : 'text-rose-600'
      }`}
    >
      {positive ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
      {formatSigned(value, 2)} m
    </span>
  );
}

export default function MonitoringWorkspace({
  specificYield,
  areaInfluenceM2,
  onNavigateToCalculator,
}: MonitoringWorkspaceProps) {
  const [dataset, setDataset] = useState<MonitoringDataset>(
    () => loadLocalMonitoringDataset() ?? createEmptyMonitoringDataset()
  );
  const [status, setStatus] = useState<StatusMessage | null>(null);
  const [busy, setBusy] = useState(false);
  const [exportFormat, setExportFormat] = useState<ExportFormat>('xlsx');
  const [importKind, setImportKind] = useState<WaterLevelMeasurementKind>('depth_bgl');
  const [chartMode, setChartMode] = useState<'monthly' | 'raw'>('monthly');
  const [scatterLag, setScatterLag] = useState<0 | 1>(0);
  const [hiddenWellIds, setHiddenWellIds] = useState<string[]>([]);
  const [selectedWellId, setSelectedWellId] = useState<string | null>(null);
  const [readingDate, setReadingDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [readingValue, setReadingValue] = useState('');
  const [readingRainfall, setReadingRainfall] = useState('');

  useEffect(() => {
    if (dataset.name.toLowerCase().includes('demonstration')) return;
    saveLocalMonitoringDataset(dataset);
  }, [dataset]);

  const stats = useMemo(() => computeDatasetStats(dataset), [dataset]);
  const seasonalRows = useMemo(() => computeSeasonalRows(dataset), [dataset]);
  const beforeAfter = useMemo(
    () => computeBeforeAfter(dataset, specificYield, areaInfluenceM2),
    [dataset, specificYield, areaInfluenceM2]
  );

  const activeWell = dataset.wells.find((well) => well.id === selectedWellId) ?? dataset.wells[0] ?? null;
  const activeStats = activeWell ? stats.wells.find((item) => item.well.id === activeWell.id) ?? null : null;
  const activeScatter = activeWell ? computeRainfallScatter(activeWell, scatterLag) : [];
  const scatterCorrelation = activeStats
    ? scatterLag === 0
      ? activeStats.rainfall.lag0
      : activeStats.rainfall.lag1
    : null;
  const activeTrend = trendInfo(stats.avgTrend);
  const ActiveTrendIcon = activeTrend.Icon;

  const syValid = specificYield !== null && isFinite(specificYield) && specificYield > 0;
  const areaValid = areaInfluenceM2 !== null && isFinite(areaInfluenceM2) && areaInfluenceM2 > 0;

  const chartGroups = useMemo(() => {
    const visibleWells = dataset.wells.filter((well) => !hiddenWellIds.includes(well.id));
    const kinds = Array.from(new Set(visibleWells.map((well) => well.measurementKind)));
    return kinds.map((kind) => {
      const kindWells = visibleWells.filter((well) => well.measurementKind === kind);
      const series: ChartSeries[] = kindWells.map((well) => {
        const wellStats = stats.wells.find((item) => item.well.id === well.id);
        const points =
          chartMode === 'monthly'
            ? (wellStats?.monthly ?? []).map((point) => ({
                date: point.date,
                value: point.value,
                rainfall: point.rainfall,
              }))
            : [...well.readings]
                .sort((a, b) => a.date.localeCompare(b.date))
                .map((reading) => ({
                  date: reading.date,
                  value: reading.value,
                  rainfall: reading.rainfallMm ?? null,
                }));
        return { id: well.id, name: well.name, color: well.color, points };
      });

      const rainMap = new Map<string, { sum: number; count: number }>();
      for (const well of kindWells) {
        const wellStats = stats.wells.find((item) => item.well.id === well.id);
        for (const point of wellStats?.monthly ?? []) {
          if (point.rainfall === null || point.rainfall === undefined || !isFinite(point.rainfall)) continue;
          const key = point.date.slice(0, 7);
          const bucket = rainMap.get(key) ?? { sum: 0, count: 0 };
          bucket.sum += point.rainfall;
          bucket.count += 1;
          rainMap.set(key, bucket);
        }
      }
      const rainfall = [...rainMap.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([key, bucket]) => ({ date: `${key}-01`, mm: bucket.sum / bucket.count }));

      return { kind, series, rainfall };
    });
  }, [dataset.wells, hiddenWellIds, chartMode, stats.wells]);

  const updateDataset = (updater: (prev: MonitoringDataset) => MonitoringDataset) => {
    setDataset((prev) => ({ ...updater(prev), updatedAt: new Date().toISOString() }));
  };

  const updateWell = (wellId: string, patch: Partial<MonitoringWellSeries>) => {
    updateDataset((prev) => ({
      ...prev,
      wells: prev.wells.map((well) => (well.id === wellId ? { ...well, ...patch } : well)),
    }));
  };

  const updateReading = (
    wellId: string,
    readingId: string,
    patch: Partial<MonitoringReading>
  ) => {
    updateDataset((prev) => ({
      ...prev,
      wells: prev.wells.map((well) => {
        if (well.id !== wellId) return well;
        const readings = well.readings
          .map((reading) => (reading.id === readingId ? { ...reading, ...patch } : reading))
          .sort((a, b) => a.date.localeCompare(b.date));
        return { ...well, readings };
      }),
    }));
  };

  const deleteReading = (wellId: string, readingId: string) => {
    updateDataset((prev) => ({
      ...prev,
      wells: prev.wells.map((well) =>
        well.id === wellId
          ? { ...well, readings: well.readings.filter((reading) => reading.id !== readingId) }
          : well
      ),
    }));
  };

  const handleAddWell = () => {
    const index = dataset.wells.length;
    const well: MonitoringWellSeries = {
      id: newMonitoringId(),
      name: `Monitoring Well ${index + 1}`,
      color: WELL_COLORS[index % WELL_COLORS.length],
      measurementKind: 'depth_bgl',
      readings: [],
    };
    updateDataset((prev) => ({ ...prev, wells: [...prev.wells, well] }));
    setSelectedWellId(well.id);
    setStatus({ tone: 'ok', text: `Added ${well.name}. Add its readings below.` });
  };

  const handleDeleteWell = (well: MonitoringWellSeries) => {
    if (
      !window.confirm(
        `Delete well "${well.name}" and its ${well.readings.length} reading${
          well.readings.length === 1 ? '' : 's'
        }?`
      )
    ) {
      return;
    }
    updateDataset((prev) => ({ ...prev, wells: prev.wells.filter((item) => item.id !== well.id) }));
    setHiddenWellIds((prev) => prev.filter((id) => id !== well.id));
    if (selectedWellId === well.id) setSelectedWellId(null);
    setStatus({ tone: 'info', text: `Deleted ${well.name}.` });
  };

  const handleToggleWell = (wellId: string) => {
    setHiddenWellIds((prev) =>
      prev.includes(wellId) ? prev.filter((id) => id !== wellId) : [...prev, wellId]
    );
  };

  const handleAddReading = () => {
    if (!activeWell) {
      setStatus({ tone: 'error', text: 'Add a monitoring well before adding readings.' });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(readingDate)) {
      setStatus({ tone: 'error', text: 'Choose a valid measurement date.' });
      return;
    }
    const value = Number(readingValue);
    if (readingValue.trim() === '' || !isFinite(value)) {
      setStatus({ tone: 'error', text: 'Enter a valid water level in metres.' });
      return;
    }
    let rainfall: number | null = null;
    if (readingRainfall.trim() !== '') {
      const parsed = Number(readingRainfall);
      if (!isFinite(parsed)) {
        setStatus({ tone: 'error', text: 'Enter a valid rainfall value in millimetres, or leave it blank.' });
        return;
      }
      rainfall = parsed;
    }
    const reading: MonitoringReading = {
      id: newMonitoringId(),
      date: readingDate,
      value,
      rainfallMm: rainfall,
    };
    updateWell(activeWell.id, {
      readings: [...activeWell.readings, reading].sort((a, b) => a.date.localeCompare(b.date)),
    });
    setReadingValue('');
    setReadingRainfall('');
    setStatus({
      tone: 'ok',
      text: `Added ${formatMonth(readingDate)} reading to ${activeWell.name}.`,
    });
  };

  const handleLoadSample = () => {
    if (
      dataset.wells.length > 0 &&
      !window.confirm(
        'Replace the current monitoring data with DEMONSTRATION DATA (synthetic, not for reporting)?'
      )
    ) {
      return;
    }
    const sample = createSampleMonitoringDataset();
    setDataset(sample);
    setSelectedWellId(sample.wells[0]?.id ?? null);
    setStatus({
      tone: 'info',
      text: 'DEMONSTRATION DATA loaded (synthetic). Do not use for project reporting or storage-change claims.',
    });
  };

  const handleClear = () => {
    if (dataset.wells.length === 0) return;
    if (!window.confirm('Clear all monitoring wells and readings? This cannot be undone.')) return;
    const empty = createEmptyMonitoringDataset();
    setDataset(empty);
    setSelectedWellId(null);
    setHiddenWellIds([]);
    setStatus({ tone: 'info', text: 'All monitoring data cleared.' });
  };

  const handleImport = async (file: File) => {
    setBusy(true);
    setStatus(null);
    try {
      const result = await parseMonitoringFile(file, importKind);
      if (result.wells.length === 0) {
        setStatus({
          tone: 'error',
          text: result.errors[0] ?? 'No usable monitoring wells were found in the file.',
        });
        return;
      }
      if (
        dataset.wells.length > 0 &&
        !window.confirm(
          `Replace ${dataset.wells.length} existing well(s) with ${result.wells.length} imported well(s)?`
        )
      ) {
        return;
      }
      const importedReadings = result.wells.reduce((sum, well) => sum + well.readings.length, 0);
      updateDataset((prev) => ({
        ...prev,
        name: result.suggestedName || prev.name,
        wells: result.wells,
      }));
      setSelectedWellId(result.wells[0]?.id ?? null);
      setHiddenWellIds([]);
      setStatus({
        tone: result.errors.length > 0 ? 'info' : 'ok',
        text: `Imported ${result.wells.length} well(s) and ${importedReadings} reading(s) from ${file.name}.${
          result.errors.length > 0 ? ` ${result.errors.length} row(s) skipped.` : ''
        }`,
      });
    } catch {
      setStatus({ tone: 'error', text: 'Could not import the spreadsheet.' });
    } finally {
      setBusy(false);
    }
  };

  const handleTemplate = async () => {
    setBusy(true);
    try {
      await downloadMonitoringTemplate(exportFormat);
      setStatus({ tone: 'ok', text: `Monitoring template downloaded as ${exportFormat.toUpperCase()}.` });
    } catch {
      setStatus({ tone: 'error', text: 'Could not generate the monitoring template.' });
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async () => {
    if (dataset.name.toLowerCase().includes('demonstration')) {
      setStatus({ tone: 'error', text: 'Demonstration data cannot be exported for reporting. Replace it with project data.' });
      return;
    }
    if (dataset.wells.length === 0) {
      setStatus({ tone: 'error', text: 'Add at least one well before exporting.' });
      return;
    }
    setBusy(true);
    try {
      await exportMonitoringDataset(dataset, exportFormat);
      setStatus({ tone: 'ok', text: `Monitoring dataset and analysis exported as ${exportFormat.toUpperCase()}.` });
    } catch {
      setStatus({ tone: 'error', text: 'Could not export the monitoring dataset.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-extrabold text-slate-900 flex items-center gap-2">
            <Activity size={20} className="text-indigo-600" />
            Groundwater monitoring
          </h2>
          <p className="text-xs text-slate-500 mt-1 max-w-2xl">
            Upload well readings, inspect hydrographs, compare seasons, test rainfall association, and
            screen storage-change before/after construction. Results are indicative, not attribution.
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
            disabled={dataset.wells.length === 0}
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

      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-6">
            <label
              htmlFor="monitoring-name"
              className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1.5"
            >
              Dataset name
            </label>
            <input
              id="monitoring-name"
              type="text"
              value={dataset.name}
              onChange={(event) => updateDataset((prev) => ({ ...prev, name: event.target.value }))}
              className="w-full px-3 py-2 text-sm font-medium bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            />
            {dataset.name.toLowerCase().includes('demonstration') && (
              <p className="mt-1 text-[9px] text-amber-700">
                DEMONSTRATION DATA (synthetic). Not saved to operational storage; do not use for reporting.
              </p>
            )}
          </div>
          <div className="md:col-span-3">
            <label
              htmlFor="construction-date"
              className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1.5"
            >
              Construction date
            </label>
            <input
              id="construction-date"
              type="date"
              value={dataset.constructionDate ?? ''}
              onChange={(event) =>
                updateDataset((prev) => ({ ...prev, constructionDate: event.target.value || null }))
              }
              className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            />
          </div>
          <div className="md:col-span-3">
            <span className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1.5">
              Calculator inputs
            </span>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[10px] font-mono text-slate-500">
              <div className="flex justify-between gap-2">
                <span>Sy</span>
                <span className="text-slate-700">{syValid ? specificYield.toFixed(3) : 'not set'}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Area</span>
                <span className="text-slate-700">
                  {areaValid ? `${formatNumber(areaInfluenceM2, 0)} m²` : 'not set'}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onNavigateToCalculator}
              className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
            >
              Edit in calculator <ArrowRight size={11} />
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 xl:grid-cols-5 gap-3">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Wells</span>
          <div className="flex items-baseline gap-1.5 mt-1">
            <span className="text-3xl font-extrabold font-mono text-slate-900">{dataset.wells.length}</span>
            <span className="text-xs text-slate-400 font-medium">monitored</span>
          </div>
          <p className="text-[10px] text-slate-400 mt-2">
            {dataset.wells.filter((well) => well.measurementKind === 'depth_bgl').length} depth BGL ·{' '}
            {dataset.wells.filter((well) => well.measurementKind === 'elevation').length} elevation
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Readings</span>
          <div className="flex items-baseline gap-1.5 mt-1">
            <span className="text-3xl font-extrabold font-mono text-slate-900">
              {stats.totalReadings.toLocaleString()}
            </span>
            <span className="text-xs text-slate-400 font-medium">measurements</span>
          </div>
          <p className="text-[10px] text-slate-400 mt-2">{formatDateRange(stats.startDate, stats.endDate)}</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Monitoring period</span>
          <div className="flex items-baseline gap-1.5 mt-1">
            <span className="text-lg font-extrabold font-mono text-slate-900 leading-tight">
              {formatDateRange(stats.startDate, stats.endDate)}
            </span>
          </div>
          <p className="text-[10px] text-slate-400 mt-2 flex items-center gap-1">
            <CalendarRange size={11} /> Monthly and raw views available
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Avg water-table trend
          </span>
          <div className={`flex items-baseline gap-1.5 mt-1 ${activeTrend.tone}`}>
            <ActiveTrendIcon size={22} />
            <span className="text-2xl font-extrabold font-mono">{formatSigned(stats.avgTrend, 3)}</span>
            <span className="text-xs font-medium">m/yr</span>
          </div>
          <p className="text-[10px] text-slate-400 mt-2">
            {stats.avgTrend === null ? 'Add readings to compute' : activeTrend.label}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Avg seasonal rise
          </span>
          <div className="flex items-baseline gap-1.5 mt-1">
            <Waves size={22} className="text-sky-600" />
            <span className="text-2xl font-extrabold font-mono text-slate-900">
              {formatSigned(stats.avgSeasonalRise, 2)}
            </span>
            <span className="text-xs text-slate-400 font-medium">m</span>
          </div>
          <p className="text-[10px] text-slate-400 mt-2">Post-monsoon minus pre-monsoon</p>
        </div>
      </div>

      {activeStats &&
        (activeStats.duplicateDateCount > 0 ||
          activeStats.possibleOutlierCount > 0 ||
          activeStats.largeGapCount > 0) && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800 flex items-start gap-2">
            <AlertTriangle size={14} className="mt-0.5 shrink-0" />
            <span>
              Data-quality screening for {activeStats.well.name}: {activeStats.duplicateDateCount} date(s) with
              duplicate readings; {activeStats.possibleOutlierCount} possible IQR outlier(s);{' '}
              {activeStats.largeGapCount} gap(s) over 90 days (largest {activeStats.maxGapDays} days). Review and
              document exclusions before interpretation.
            </span>
          </div>
        )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8 space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display font-bold text-slate-800 text-sm flex items-center gap-2">
                  <LineChart size={16} className="text-indigo-600" />
                  Hydrograph
                </h3>
                <p className="text-[10px] text-slate-400 mt-0.5">
                  Water level over time, grouped by measurement type.
                </p>
              </div>
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                <button
                  type="button"
                  onClick={() => setChartMode('monthly')}
                  className={`px-2.5 py-1 text-[10px] font-bold rounded-md transition-colors cursor-pointer ${
                    chartMode === 'monthly' ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-400'
                  }`}
                >
                  Monthly avg
                </button>
                <button
                  type="button"
                  onClick={() => setChartMode('raw')}
                  className={`px-2.5 py-1 text-[10px] font-bold rounded-md transition-colors cursor-pointer ${
                    chartMode === 'raw' ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-400'
                  }`}
                >
                  Raw readings
                </button>
              </div>
            </div>

            <div className="px-5 py-3 border-b border-slate-100">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 mr-0.5">
                  Wells
                </span>
                {dataset.wells.length === 0 && (
                  <span className="text-[10px] text-slate-400">No wells yet — add one on the right.</span>
                )}
                {dataset.wells.map((well) => {
                  const visible = !hiddenWellIds.includes(well.id);
                  return (
                    <button
                      key={well.id}
                      type="button"
                      onClick={() => handleToggleWell(well.id)}
                      title={visible ? 'Hide from chart' : 'Show on chart'}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-[10px] font-semibold transition-colors cursor-pointer ${
                        visible
                          ? 'border-slate-300 bg-white text-slate-700'
                          : 'border-slate-200 bg-slate-50 text-slate-400 line-through'
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: well.color, opacity: visible ? 1 : 0.25 }}
                      />
                      {well.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {chartGroups.length > 1 && (
              <div className="mx-4 mt-3 flex items-start gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[10px] text-sky-700">
                <Info size={12} className="mt-0.5 shrink-0" />
                Depth and elevation wells use different datums, so they are charted separately.
              </div>
            )}

            <div className="px-4 py-4 space-y-5">
              {chartGroups.length === 0 ? (
                <div className="h-40 flex flex-col items-center justify-center text-center text-slate-400">
                  <LineChart size={28} className="text-slate-300 mb-2" />
                  <p className="text-sm font-medium text-slate-500">No wells selected for the chart.</p>
                  <p className="text-xs mt-1">Show a well above or add readings to begin plotting.</p>
                </div>
              ) : (
                chartGroups.map((group) => {
                  const readingCount = group.series.reduce((sum, item) => sum + item.points.length, 0);
                  return (
                    <div key={group.kind}>
                      <div className="flex items-center justify-between gap-2 mb-1 px-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          {measurementKindLabel(group.kind)}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400">
                          {readingCount.toLocaleString()} points
                        </span>
                      </div>
                      <TimeseriesChart
                        series={group.series}
                        measurementKind={group.kind}
                        rainfall={group.rainfall}
                      />
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h3 className="font-display font-bold text-slate-800 text-sm flex items-center gap-2">
                <Gauge size={16} className="text-indigo-600" />
                Indicative storage change before vs after construction
              </h3>
              <span className="text-[10px] font-mono text-slate-400">
                {dataset.constructionDate ? formatMonth(dataset.constructionDate) : 'Construction date not set'}
              </span>
            </div>

            {!dataset.constructionDate ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center">
                <CalendarRange size={26} className="mx-auto text-slate-300 mb-2" />
                <p className="text-sm font-medium text-slate-500">Set a construction date above.</p>
                <p className="text-xs text-slate-400 mt-1">
                  Seasonal groundwater storage change is compared before and after recharge works. The construction year is
                  excluded from both periods. Compare nearby and control wells, and account for rainfall, pumping, and the
                  pre-event trend before attributing any change to the structures.
                </p>
              </div>
            ) : beforeAfter.beforeRise === null && beforeAfter.afterRise === null ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center">
                <Info size={26} className="mx-auto text-slate-300 mb-2" />
                <p className="text-sm font-medium text-slate-500">
                  Not enough seasonal pairs to compare.
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  Each period needs both pre-monsoon (Jan–May) and post-monsoon (Oct–Dec) readings, with
                  at least one full year on each side of the construction date.
                </p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <span className="text-[9px] font-bold uppercase tracking-widest text-slate-400">
                      Before construction
                    </span>
                    <div className="mt-1 flex items-baseline gap-1">
                      <span className="text-xl font-extrabold font-mono text-slate-900">
                        {formatSigned(beforeAfter.beforeRise, 2)}
                      </span>
                      <span className="text-[10px] text-slate-400">m avg rise</span>
                    </div>
                    <p className="text-[10px] text-slate-400 mt-1">
                      {beforeAfter.beforeYears.length > 0
                        ? beforeAfter.beforeYears.join(', ')
                        : 'No year data'}{' '}
                      · {beforeAfter.beforeWellCount} well(s)
                    </p>
                    <p className="mt-2 text-xs font-semibold font-mono text-slate-700">
                      {beforeAfter.beforeRecharge !== null
                        ? `${formatNumber(beforeAfter.beforeRecharge, 0)} m³`
                        : '—'}
                    </p>
                    <p className="text-[9px] text-slate-400">indicative storage change</p>
                  </div>

                  <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3">
                    <span className="text-[9px] font-bold uppercase tracking-widest text-indigo-400">
                      After construction
                    </span>
                    <div className="mt-1 flex items-baseline gap-1">
                      <span className="text-xl font-extrabold font-mono text-indigo-900">
                        {formatSigned(beforeAfter.afterRise, 2)}
                      </span>
                      <span className="text-[10px] text-indigo-400">m avg rise</span>
                    </div>
                    <p className="text-[10px] text-indigo-400 mt-1">
                      {beforeAfter.afterYears.length > 0
                        ? beforeAfter.afterYears.join(', ')
                        : 'No year data'}{' '}
                      · {beforeAfter.afterWellCount} well(s)
                    </p>
                    <p className="mt-2 text-xs font-semibold font-mono text-indigo-800">
                      {beforeAfter.afterRecharge !== null
                        ? `${formatNumber(beforeAfter.afterRecharge, 0)} m³`
                        : '—'}
                    </p>
                    <p className="text-[9px] text-indigo-400">indicative storage change</p>
                  </div>

                  <div
                    className={`rounded-xl border p-3 ${
                      beforeAfter.change === null
                        ? 'border-slate-200 bg-slate-50'
                        : beforeAfter.change >= 0
                          ? 'border-emerald-200 bg-emerald-50/50'
                          : 'border-rose-200 bg-rose-50/50'
                    }`}
                  >
                    <span className="text-[9px] font-bold uppercase tracking-widest text-slate-400">
                      Change
                    </span>
                    <div className="mt-1 flex items-baseline gap-1">
                      <span
                        className={`text-xl font-extrabold font-mono ${
                          beforeAfter.change === null
                            ? 'text-slate-500'
                            : beforeAfter.change >= 0
                              ? 'text-emerald-700'
                              : 'text-rose-700'
                        }`}
                      >
                        {beforeAfter.change !== null ? formatSigned(beforeAfter.change, 0) : '—'}
                      </span>
                      <span className="text-[10px] text-slate-400">m³</span>
                    </div>
                    <p
                      className={`text-[10px] font-mono mt-1 ${
                        beforeAfter.change === null
                          ? 'text-slate-400'
                          : beforeAfter.change >= 0
                            ? 'text-emerald-600'
                            : 'text-rose-600'
                      }`}
                    >
                      {beforeAfter.percentChange !== null
                        ? `${formatSigned(beforeAfter.percentChange, 1)}%`
                        : '—'}
                    </p>
                    <p className="text-[9px] text-slate-400 mt-2">after vs before</p>
                  </div>
                </div>

                {!syValid || !areaValid ? (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[10px] text-amber-700">
                    <span className="flex items-start gap-1.5">
                      <AlertTriangle size={12} className="mt-0.5 shrink-0" />
                      Set a valid Specific Yield (Sy) and Area of Influence in the calculator to convert
                      seasonal rise into an indicative storage-change volume.
                    </span>
                    <button
                      type="button"
                      onClick={onNavigateToCalculator}
                      className="inline-flex items-center gap-1 font-semibold underline underline-offset-2 cursor-pointer"
                    >
                      Go to calculator <ArrowRight size={11} />
                    </button>
                  </div>
                ) : (
                  <div className="mt-3 space-y-1 text-[10px] text-slate-400">
                    <p>
                      Indicative storage change = Sy × average seasonal rise × area ({formatNumber(areaInfluenceM2, 0)} m²).
                      Uses Sy = {specificYield.toFixed(3)}. The construction year is excluded from both
                      periods.
                    </p>
                    <p className="text-amber-700">
                      Before DPR use, reconcile one monitored rainfall event with a water balance (rainfall volume,
                      inflow, overflow, metered bore volume, and storage change). This screen does not perform that
                      reconciliation automatically.
                    </p>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        <div className="xl:col-span-4 space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="font-display font-bold text-slate-800 text-sm flex items-center gap-2">
                <Droplets size={16} className="text-indigo-600" />
                Monitoring wells
                <span className="text-[10px] font-mono font-normal text-slate-400">
                  {dataset.wells.length}
                </span>
              </h3>
              <button
                type="button"
                onClick={handleAddWell}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[10px] font-bold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 transition-colors cursor-pointer"
              >
                <Plus size={12} /> Add well
              </button>
            </div>

            {dataset.wells.length === 0 ? (
              <div className="text-center py-6 text-slate-400">
                <Droplets size={28} className="mx-auto text-slate-300 mb-2" />
                <p className="text-xs font-medium text-slate-500">No monitoring wells yet.</p>
                <p className="text-[10px] mt-1">Add a well or import a spreadsheet to begin.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {dataset.wells.map((well) => {
                  const wellStats = stats.wells.find((item) => item.well.id === well.id);
                  const active = activeWell?.id === well.id;
                  const visible = !hiddenWellIds.includes(well.id);
                  return (
                    <div
                      key={well.id}
                      className={`rounded-xl border p-2.5 transition-colors ${
                        active ? 'border-indigo-300 bg-indigo-50/40' : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleWell(well.id)}
                          title={visible ? 'Hide from chart' : 'Show on chart'}
                          className="shrink-0 cursor-pointer"
                          aria-label={`${visible ? 'Hide' : 'Show'} ${well.name} on chart`}
                        >
                          <span
                            className="block w-3 h-3 rounded-full border-2 border-white shadow-xs"
                            style={{ backgroundColor: well.color, opacity: visible ? 1 : 0.3 }}
                          />
                        </button>
                        <input
                          type="text"
                          value={well.name}
                          onChange={(event) => updateWell(well.id, { name: event.target.value })}
                          className="min-w-0 flex-1 px-1.5 py-1 text-xs font-semibold text-slate-800 bg-transparent border border-transparent hover:border-slate-200 focus:border-indigo-500 focus:bg-white rounded focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleDeleteWell(well)}
                          className="text-slate-300 hover:text-red-600 transition-colors cursor-pointer"
                          aria-label={`Delete ${well.name}`}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                      <div className="flex items-center gap-2 mt-1.5">
                        <select
                          value={well.measurementKind}
                          title="Changing the measurement type reinterprets all readings for this well"
                          onChange={(event) =>
                            updateWell(well.id, {
                              measurementKind: event.target.value as WaterLevelMeasurementKind,
                            })
                          }
                          className="px-1.5 py-0.5 text-[10px] bg-white border border-slate-200 rounded-md focus:outline-none focus:border-indigo-500 cursor-pointer"
                        >
                          <option value="depth_bgl">Depth BGL</option>
                          <option value="elevation">Elevation</option>
                        </select>
                        <span className="text-[10px] font-mono text-slate-400">
                          {wellStats?.readingCount ?? 0} readings
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedWellId(well.id)}
                          className={`ml-auto text-[10px] font-semibold cursor-pointer ${
                            active ? 'text-indigo-600' : 'text-slate-400 hover:text-indigo-600'
                          }`}
                        >
                          {active ? 'Editing readings' : 'Edit readings'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {activeWell && (
              <div className="mt-4 pt-4 border-t border-slate-100">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-800 truncate">{activeWell.name}</p>
                    <p className="text-[9px] text-slate-400">{measurementKindLabel(activeWell.measurementKind)}</p>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 shrink-0">
                    {activeWell.readings.length} rows
                  </span>
                </div>

                <div className="grid grid-cols-12 gap-1 mb-1 px-0.5 text-[8px] font-bold uppercase tracking-wider text-slate-400">
                  <span className="col-span-4">Date</span>
                  <span className="col-span-3 text-right">Level (m)</span>
                  <span className="col-span-3 text-right">Rain (mm)</span>
                  <span className="col-span-2" />
                </div>

                <div className="max-h-64 overflow-y-auto pr-1 space-y-1">
                  {activeWell.readings.length === 0 ? (
                    <p className="text-[10px] text-slate-400 py-2 text-center">
                      No readings yet. Add the first one below.
                    </p>
                  ) : (
                    [...activeWell.readings]
                      .sort((a, b) => a.date.localeCompare(b.date))
                      .map((reading) => (
                        <div key={reading.id} className="grid grid-cols-12 gap-1 items-center">
                          <input
                            type="date"
                            value={reading.date}
                            onChange={(event) => {
                              const date = event.target.value;
                              if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
                                updateReading(activeWell.id, reading.id, { date });
                              }
                            }}
                            className="col-span-4 px-1 py-1 text-[10px] font-mono bg-white border border-slate-200 rounded focus:outline-none focus:border-indigo-500"
                          />
                          <input
                            key={`level-${reading.id}-${reading.value}`}
                            type="number"
                            step="0.01"
                            defaultValue={reading.value}
                            onBlur={(event) => {
                              const text = event.target.value.trim();
                              const next = Number(text);
                              if (text !== '' && isFinite(next)) {
                                updateReading(activeWell.id, reading.id, { value: next });
                              } else {
                                event.target.value = String(reading.value);
                              }
                            }}
                            className="col-span-3 px-1 py-1 text-[10px] font-mono text-right bg-white border border-slate-200 rounded focus:outline-none focus:border-indigo-500"
                          />
                          <input
                            key={`rain-${reading.id}-${reading.rainfallMm ?? ''}`}
                            type="number"
                            step="0.1"
                            defaultValue={reading.rainfallMm ?? ''}
                            placeholder="—"
                            onBlur={(event) => {
                              const text = event.target.value.trim();
                              if (text === '') {
                                updateReading(activeWell.id, reading.id, { rainfallMm: null });
                                return;
                              }
                              const next = Number(text);
                              if (isFinite(next)) {
                                updateReading(activeWell.id, reading.id, { rainfallMm: next });
                              } else {
                                event.target.value = reading.rainfallMm !== null ? String(reading.rainfallMm) : '';
                              }
                            }}
                            className="col-span-3 px-1 py-1 text-[10px] font-mono text-right bg-white border border-slate-200 rounded focus:outline-none focus:border-indigo-500"
                          />
                          <button
                            type="button"
                            onClick={() => deleteReading(activeWell.id, reading.id)}
                            className="col-span-2 flex items-center justify-center text-slate-300 hover:text-red-600 transition-colors cursor-pointer"
                            aria-label={`Delete reading from ${reading.date}`}
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      ))
                  )}
                </div>

                <div className="mt-3 pt-3 border-t border-slate-100">
                  <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                    Add reading
                  </p>
                  <div className="grid grid-cols-12 gap-1">
                    <input
                      type="date"
                      value={readingDate}
                      onChange={(event) => setReadingDate(event.target.value)}
                      className="col-span-4 px-1 py-1 text-[10px] font-mono bg-white border border-slate-200 rounded focus:outline-none focus:border-indigo-500"
                    />
                    <input
                      type="number"
                      step="0.01"
                      value={readingValue}
                      onChange={(event) => setReadingValue(event.target.value)}
                      placeholder="Level"
                      className="col-span-3 px-1 py-1 text-[10px] font-mono text-right bg-white border border-slate-200 rounded focus:outline-none focus:border-indigo-500"
                    />
                    <input
                      type="number"
                      step="0.1"
                      value={readingRainfall}
                      onChange={(event) => setReadingRainfall(event.target.value)}
                      placeholder="Rain"
                      className="col-span-3 px-1 py-1 text-[10px] font-mono text-right bg-white border border-slate-200 rounded focus:outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={handleAddReading}
                      className="col-span-2 flex items-center justify-center rounded-md bg-indigo-600 text-white hover:bg-indigo-700 transition-colors cursor-pointer"
                      aria-label="Add reading"
                    >
                      <Plus size={13} />
                    </button>
                  </div>
                  <p className="text-[9px] text-slate-400 mt-1">
                    Level is in metres for this well&apos;s measurement type. Rain is optional.
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="font-display font-bold text-slate-800 text-sm flex items-center gap-2">
                <CloudRain size={16} className="text-indigo-600" />
                Rainfall correlation
              </h3>
              {activeWell && (
                <span className="text-[10px] font-mono text-slate-400 truncate max-w-[120px]">
                  {activeWell.name}
                </span>
              )}
            </div>

            {!activeStats ? (
              <p className="text-xs text-slate-400 py-4 text-center">
                Select a well with rainfall readings to test correlation.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-2 mb-3">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-center">
                    <div className="text-[8px] font-bold uppercase tracking-wider text-slate-400">Lag-0 r</div>
                    <div className="text-lg font-extrabold font-mono text-slate-900">
                      {activeStats.rainfall.lag0 !== null ? activeStats.rainfall.lag0.toFixed(2) : '—'}
                    </div>
                    <div className="text-[8px] text-slate-400">{strengthLabel(activeStats.rainfall.lag0)}</div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-center">
                    <div className="text-[8px] font-bold uppercase tracking-wider text-slate-400">Lag-1 r</div>
                    <div className="text-lg font-extrabold font-mono text-slate-900">
                      {activeStats.rainfall.lag1 !== null ? activeStats.rainfall.lag1.toFixed(2) : '—'}
                    </div>
                    <div className="text-[8px] text-slate-400">one-month lag</div>
                  </div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-center">
                    <div className="text-[8px] font-bold uppercase tracking-wider text-slate-400">Rain months</div>
                    <div className="text-lg font-extrabold font-mono text-slate-900">
                      {activeStats.rainfall.monthsWithRainfall}
                    </div>
                    <div className="text-[8px] text-slate-400">
                      {formatNumber(activeStats.rainfall.totalRainfall, 0)} mm
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                    Scatter plot
                  </span>
                  <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5">
                    <button
                      type="button"
                      onClick={() => setScatterLag(0)}
                      className={`px-2 py-0.5 text-[9px] font-bold rounded transition-colors cursor-pointer ${
                        scatterLag === 0 ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-400'
                      }`}
                    >
                      Lag 0
                    </button>
                    <button
                      type="button"
                      onClick={() => setScatterLag(1)}
                      className={`px-2 py-0.5 text-[9px] font-bold rounded transition-colors cursor-pointer ${
                        scatterLag === 1 ? 'bg-white text-indigo-600 shadow-xs' : 'text-slate-400'
                      }`}
                    >
                      Lag 1
                    </button>
                  </div>
                </div>

                <ScatterChart
                  points={activeScatter}
                  color={activeWell.color}
                  correlation={scatterCorrelation}
                  xLabel={scatterLag === 0 ? 'Rainfall (mm)' : 'Previous-month rainfall (mm)'}
                />

                <p className="text-[10px] text-slate-400 mt-2">
                  Positive r means wetter months tend to coincide with a higher water table. Lag 0 uses
                  this month&apos;s rainfall; lag 1 uses last month&apos;s rainfall with this month&apos;s
                  water level.
                </p>
              </>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
            <h3 className="font-display font-bold text-slate-800 text-sm flex items-center gap-2">
              <FileSpreadsheet size={16} className="text-indigo-600" />
              Excel import &amp; export
            </h3>
            <p className="text-[10px] text-slate-400 leading-relaxed">
              Columns are auto-detected from names such as <code className="font-mono">Well Name, Date, Water Level, Measurement Type,
              Rainfall (mm)</code>; extra columns are ignored. CSV, TSV and TXT files are also accepted.
            </p>
            <div>
              <label className="block text-[9px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                Default measurement type
              </label>
              <select
                value={importKind}
                onChange={(event) => setImportKind(event.target.value as WaterLevelMeasurementKind)}
                className="w-full px-2 py-1.5 text-[11px] bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500 cursor-pointer"
              >
                <option value="depth_bgl">Depth below ground (m bgl)</option>
                <option value="elevation">Groundwater elevation (m amsl)</option>
              </select>
              <p className="text-[9px] text-slate-400 mt-1">
                Used only when the file has no measurement-type column.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <label
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[10px] font-semibold rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer ${
                  busy ? 'opacity-50 pointer-events-none' : ''
                }`}
              >
                <Upload size={12} /> Import Excel / CSV
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                  className="sr-only"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) void handleImport(file);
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
                disabled={busy || dataset.wells.length === 0}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[10px] font-semibold rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <Download size={12} /> Export analysis
              </button>
            </div>
            <p className="text-[10px] text-slate-400">Monitoring data is saved automatically in this browser.</p>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display font-bold text-slate-800 text-sm flex items-center gap-2">
            <Table2 size={16} className="text-indigo-600" />
            Seasonal comparison
          </h3>
          <span className="text-[10px] text-slate-400">
            Pre-monsoon Jan–May · Monsoon Jun–Sep · Post-monsoon Oct–Dec
          </span>
        </div>
        {seasonalRows.length === 0 ? (
          <div className="px-5 py-10 text-center text-slate-400">
            <Table2 size={28} className="mx-auto text-slate-300 mb-2" />
            <p className="text-sm font-medium text-slate-500">No seasonal averages yet.</p>
            <p className="text-xs mt-1">Add monthly readings spanning pre- and post-monsoon months.</p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-400 sticky top-0 z-10">
                  <tr>
                    <th className="text-left font-bold uppercase tracking-wider text-[9px] px-3 py-2 min-w-[140px]">
                      Well
                    </th>
                    <th className="text-left font-bold uppercase tracking-wider text-[9px] px-2 py-2">Type</th>
                    <th className="text-right font-bold uppercase tracking-wider text-[9px] px-2 py-2">Year</th>
                    <th className="text-right font-bold uppercase tracking-wider text-[9px] px-2 py-2 min-w-[90px]">
                      Pre-monsoon
                    </th>
                    <th className="text-right font-bold uppercase tracking-wider text-[9px] px-2 py-2 min-w-[80px]">
                      Monsoon
                    </th>
                    <th className="text-right font-bold uppercase tracking-wider text-[9px] px-2 py-2 min-w-[90px]">
                      Post-monsoon
                    </th>
                    <th className="text-right font-bold uppercase tracking-wider text-[9px] px-2 py-2 min-w-[110px]">
                      Net rise
                    </th>
                    <th className="text-right font-bold uppercase tracking-wider text-[9px] px-2 py-2 min-w-[90px]">
                      Fluctuation
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {seasonalRows.map((row) => (
                    <tr key={`${row.wellId}-${row.year}`} className="hover:bg-slate-50/60">
                      <td className="px-3 py-2">
                        <span className="flex items-center gap-1.5 text-slate-700 font-medium">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: row.color }}
                          />
                          <span className="truncate">{row.wellName}</span>
                        </span>
                      </td>
                      <td className="px-2 py-2">
                        <span className="inline-flex rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold text-slate-500">
                          {measurementKindShort(row.measurementKind)}
                        </span>
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-slate-600">{row.year}</td>
                      <td className="px-2 py-2 text-right font-mono text-slate-600">
                        {formatNumber(row.preRawAvg, 2)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-slate-600">
                        {formatNumber(row.monsoonRawAvg, 2)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-slate-600">
                        {formatNumber(row.postRawAvg, 2)}
                      </td>
                      <td className="px-2 py-2 text-right">
                        <RiseBadge value={row.netRise} />
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-slate-500">
                        {formatNumber(row.amplitude, 2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="px-5 py-2 border-t border-slate-100 text-[10px] text-slate-400">
              Averages are shown in each well&apos;s measurement type. Net rise is post-monsoon minus
              pre-monsoon water-table level; positive means a higher water table for both depth and
              elevation wells. Fluctuation is the yearly range of monthly water-table levels.
            </p>
          </>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100">
            <h3 className="font-display font-bold text-slate-800 text-sm flex items-center gap-2">
              <TrendingUp size={16} className="text-indigo-600" />
              Annual water-table trends
            </h3>
            <p className="text-[10px] text-slate-400 mt-0.5">Monthly averages, metres per year.</p>
          </div>
          {stats.wells.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">Add wells and readings to compute trends.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-400">
                  <tr>
                    <th className="text-left font-bold uppercase tracking-wider text-[9px] px-3 py-2">Well</th>
                    <th className="text-left font-bold uppercase tracking-wider text-[9px] px-2 py-2">Period</th>
                    <th className="text-right font-bold uppercase tracking-wider text-[9px] px-2 py-2">
                      Trend
                    </th>
                    <th className="text-left font-bold uppercase tracking-wider text-[9px] px-2 py-2">
                      Direction
                    </th>
                    <th className="text-right font-bold uppercase tracking-wider text-[9px] px-2 py-2">
                      Avg rise
                    </th>
                    <th className="text-right font-bold uppercase tracking-wider text-[9px] px-2 py-2">
                      Fluctuation
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stats.wells.map((item) => (
                    <tr key={item.well.id} className="hover:bg-slate-50/60">
                      <td className="px-3 py-2">
                        <span className="flex items-center gap-1.5 text-slate-700 font-medium">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: item.well.color }}
                          />
                          <span className="truncate">{item.well.name}</span>
                        </span>
                        <span className="text-[9px] text-slate-400 font-mono">
                          {measurementKindShort(item.well.measurementKind)}
                        </span>
                      </td>
                      <td className="px-2 py-2 text-[10px] text-slate-500 font-mono">
                        {formatDateRange(item.firstDate, item.lastDate)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono font-semibold text-slate-700">
                        {formatSigned(item.trend.slopePerYear, 3)}
                      </td>
                      <td className="px-2 py-2">
                        <TrendBadge value={item.trend.slopePerYear} compact />
                      </td>
                      <td className="px-2 py-2 text-right">
                        <RiseBadge value={item.avgSeasonalRise} />
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-slate-500">
                        {formatNumber(item.avgAmplitude, 2)} m
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="px-5 py-2 border-t border-slate-100 text-[10px] text-slate-400">
            Trend is fitted to water-table level, so positive means a rising water table even for depth
            wells. Fluctuation is the average annual range.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100">
            <h3 className="font-display font-bold text-slate-800 text-sm flex items-center gap-2">
              <CloudRain size={16} className="text-indigo-600" />
              Rainfall correlation by well
            </h3>
            <p className="text-[10px] text-slate-400 mt-0.5">Pearson r using monthly water-table level.</p>
          </div>
          {stats.wells.length === 0 ? (
            <p className="text-xs text-slate-400 py-8 text-center">Add wells and readings to test correlation.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-400">
                  <tr>
                    <th className="text-left font-bold uppercase tracking-wider text-[9px] px-3 py-2">Well</th>
                    <th className="text-right font-bold uppercase tracking-wider text-[9px] px-2 py-2">
                      Rain months
                    </th>
                    <th className="text-right font-bold uppercase tracking-wider text-[9px] px-2 py-2">
                      Lag-0 r
                    </th>
                    <th className="text-left font-bold uppercase tracking-wider text-[9px] px-2 py-2">
                      Strength
                    </th>
                    <th className="text-right font-bold uppercase tracking-wider text-[9px] px-2 py-2">
                      Lag-1 r
                    </th>
                    <th className="text-right font-bold uppercase tracking-wider text-[9px] px-2 py-2">
                      Total rain
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stats.wells.map((item) => (
                    <tr key={item.well.id} className="hover:bg-slate-50/60">
                      <td className="px-3 py-2">
                        <span className="flex items-center gap-1.5 text-slate-700 font-medium">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: item.well.color }}
                          />
                          <span className="truncate">{item.well.name}</span>
                        </span>
                        <span className="text-[9px] text-slate-400 font-mono">
                          {measurementKindShort(item.well.measurementKind)}
                        </span>
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-slate-600">
                        {item.rainfall.monthsWithRainfall}
                      </td>
                      <td className="px-2 py-2 text-right font-mono font-semibold text-slate-700">
                        {item.rainfall.lag0 !== null ? item.rainfall.lag0.toFixed(2) : '—'}
                      </td>
                      <td className="px-2 py-2">
                        <span className="inline-flex rounded-full bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold text-slate-500">
                          {strengthLabel(item.rainfall.lag0)}
                        </span>
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-slate-600">
                        {item.rainfall.lag1 !== null ? item.rainfall.lag1.toFixed(2) : '—'}
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-slate-500">
                        {formatNumber(item.rainfall.totalRainfall, 0)} mm
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="px-5 py-2 border-t border-slate-100 text-[10px] text-slate-400">
            Correlation needs rainfall values for at least three months. Lag-1 relates last month&apos;s
            rainfall to this month&apos;s water level.
          </p>
        </div>
      </div>
    </div>
  );
}
