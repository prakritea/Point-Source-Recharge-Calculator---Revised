import type {
  MonitoringDataset,
  MonitoringReading,
  MonitoringWellSeries,
  WaterLevelMeasurementKind,
} from '../types';
import { readTabularRows, saveWorkbook, type ExportFormat } from './tabular';
import { type ColumnSpec, findBestColumn } from './columns';

const STORAGE_KEY = 'gw-monitoring-dataset-v1';

const YEAR_MS = 365.25 * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const WELL_COLORS = [
  '#1A5FA8',
  '#059669',
  '#0E3A60',
  '#d97706',
  '#e11d48',
  '#0d9488',
  '#7c3aed',
  '#6B7E90',
  '#3572AC',
  '#65a30d',
];

export function newMonitoringId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function measurementKindLabel(kind: WaterLevelMeasurementKind): string {
  return kind === 'depth_bgl'
    ? 'Depth below ground level (m bgl)'
    : 'Groundwater elevation (m amsl)';
}

export function measurementKindShort(kind: WaterLevelMeasurementKind): string {
  return kind === 'depth_bgl' ? 'Depth BGL' : 'Elevation';
}

export function waterTableValue(kind: WaterLevelMeasurementKind, value: number): number {
  return kind === 'depth_bgl' ? -value : value;
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function countIqrOutliers(values: number[]): number {
  if (values.length < 8) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const quartile = (position: number) => {
    const index = (sorted.length - 1) * position;
    const lower = Math.floor(index);
    const upper = Math.ceil(index);
    if (lower === upper) return sorted[lower];
    return sorted[lower] + (sorted[upper] - sorted[lower]) * (index - lower);
  };
  const q1 = quartile(0.25);
  const q3 = quartile(0.75);
  const iqr = q3 - q1;
  if (!isFinite(iqr) || iqr === 0) return 0;
  const lowerFence = q1 - 1.5 * iqr;
  const upperFence = q3 + 1.5 * iqr;
  return values.filter((value) => value < lowerFence || value > upperFence).length;
}

export function pearson(xs: number[], ys: number[]): number | null {
  if (xs.length < 3 || xs.length !== ys.length) return null;
  const mx = mean(xs);
  const my = mean(ys);
  if (mx === null || my === null) return null;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < xs.length; i += 1) {
    const x = xs[i] - mx;
    const y = ys[i] - my;
    num += x * y;
    dx += x * x;
    dy += y * y;
  }
  const denom = Math.sqrt(dx * dy);
  if (denom === 0) return null;
  return num / denom;
}

function timeFromIso(iso: string): number {
  return Date.parse(`${iso}T00:00:00Z`);
}

function monthKey(date: string): string {
  return date.slice(0, 7);
}

function previousMonthKey(date: string): string | null {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) return null;
  const previous = new Date(Date.UTC(year, month - 2, 1));
  return `${previous.getUTCFullYear()}-${String(previous.getUTCMonth() + 1).padStart(2, '0')}`;
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatMonth(iso: string): string {
  const year = iso.slice(0, 4);
  const month = Number(iso.slice(5, 7));
  if (!year || !month || month < 1 || month > 12) return iso;
  return `${MONTH_SHORT[month - 1]} ${year}`;
}

export function formatDateDisplay(iso: string | null | undefined): string {
  if (!iso) return '—';
  return formatMonth(iso);
}

export function formatMonthTick(iso: string): string {
  const year = iso.slice(0, 4);
  const month = Number(iso.slice(5, 7));
  if (!year || !month || month < 1 || month > 12) return iso;
  return `${MONTH_SHORT[month - 1]} ${year.slice(2)}`;
}

export function formatDateRange(start: string | null, end: string | null): string {
  if (!start && !end) return '—';
  if (start && end) return `${formatMonth(start)} – ${formatMonth(end)}`;
  return formatMonth(start ?? end ?? '');
}

function sanitizeReading(value: unknown): MonitoringReading | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Partial<MonitoringReading>;
  if (typeof raw.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.date)) return null;
  const level = Number(raw.value);
  if (!isFinite(level)) return null;
  const rainfall = raw.rainfallMm === null || raw.rainfallMm === undefined ? null : Number(raw.rainfallMm);
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : newMonitoringId(),
    date: raw.date,
    value: level,
    rainfallMm: rainfall !== null && isFinite(rainfall) ? rainfall : null,
  };
}

function sanitizeWell(value: unknown, index: number): MonitoringWellSeries | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Partial<MonitoringWellSeries>;
  const kind: WaterLevelMeasurementKind =
    raw.measurementKind === 'elevation' || raw.measurementKind === 'depth_bgl'
      ? raw.measurementKind
      : 'depth_bgl';
  const readings = Array.isArray(raw.readings)
    ? raw.readings
        .map(sanitizeReading)
        .filter((reading): reading is MonitoringReading => reading !== null)
        .sort((a, b) => a.date.localeCompare(b.date))
    : [];
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : newMonitoringId(),
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : `Monitoring Well ${index + 1}`,
    color:
      typeof raw.color === 'string' && raw.color
        ? raw.color
        : WELL_COLORS[index % WELL_COLORS.length],
    measurementKind: kind,
    readings,
  };
}

export function createEmptyMonitoringDataset(): MonitoringDataset {
  const now = new Date().toISOString();
  return {
    id: newMonitoringId(),
    name: 'Untitled Groundwater Monitoring Dataset',
    wells: [],
    constructionDate: null,
    createdAt: now,
    updatedAt: now,
  };
}

export function createSampleMonitoringDataset(): MonitoringDataset {
  const dataset = createEmptyMonitoringDataset();
  const wellConfigs: {
    name: string;
    kind: WaterLevelMeasurementKind;
    base: number;
    amplitude: number;
    afterTrend: number;
    offset: number;
  }[] = [
    {
      name: 'PZ-1 (depth)',
      kind: 'depth_bgl',
      base: 15.5,
      amplitude: 2.2,
      afterTrend: -0.035,
      offset: 0,
    },
    {
      name: 'PZ-2 (depth)',
      kind: 'depth_bgl',
      base: 18.2,
      amplitude: 1.7,
      afterTrend: -0.025,
      offset: 3,
    },
    {
      name: 'OW-1 (elevation)',
      kind: 'elevation',
      base: 231.5,
      amplitude: 2.0,
      afterTrend: 0.035,
      offset: 6,
    },
  ];

  const constructionDate = '2024-07-01';
  const constructionIndex = 18;

  const wells: MonitoringWellSeries[] = wellConfigs.map((config, wellIndex) => {
    const readings: MonitoringReading[] = [];
    for (let i = 0; i < 36; i += 1) {
      const year = 2023 + Math.floor(i / 12);
      const month = (i % 12) + 1;
      const date = `${year}-${String(month).padStart(2, '0')}-01`;
      const seasonal = Math.cos((((month - 1) - 10) / 12) * 2 * Math.PI);
      const trend = i >= constructionIndex ? (i - constructionIndex) * config.afterTrend : 0;
      const noise = (((i * (wellIndex + 3)) % 7) - 3) * 0.015;
      const value =
        config.kind === 'depth_bgl'
          ? config.base - config.amplitude * seasonal + trend + noise
          : config.base + config.amplitude * seasonal + trend + noise;
      const rainfall = Math.max(
        0,
        Math.round(175 * Math.sin((((month - 1) - 4) / 12) * 2 * Math.PI) + ((i * 13) % 17))
      );
      readings.push({
        id: newMonitoringId(),
        date,
        value: Number(value.toFixed(2)),
        rainfallMm: rainfall,
      });
    }
    return {
      id: newMonitoringId(),
      name: config.name,
      color: WELL_COLORS[wellIndex % WELL_COLORS.length],
      measurementKind: config.kind,
      readings,
    };
  });

  return {
    ...dataset,
    name: 'DEMONSTRATION Groundwater Dataset — synthetic, not for reporting',
    wells,
    constructionDate,
  };
}

export function loadLocalMonitoringDataset(): MonitoringDataset | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MonitoringDataset>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.wells)) return null;
    const wells = parsed.wells
      .map(sanitizeWell)
      .filter((well): well is MonitoringWellSeries => well !== null);
    const now = new Date().toISOString();
    return {
      id: typeof parsed.id === 'string' && parsed.id ? parsed.id : newMonitoringId(),
      name:
        typeof parsed.name === 'string' && parsed.name.trim()
          ? parsed.name.trim()
          : 'Untitled Groundwater Monitoring Dataset',
      wells,
      constructionDate:
        typeof parsed.constructionDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.constructionDate)
          ? parsed.constructionDate
          : null,
      createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : now,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : now,
    };
  } catch {
    return null;
  }
}

export function saveLocalMonitoringDataset(dataset: MonitoringDataset): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(dataset));
  } catch {
    // Storage may be unavailable (private mode / full quota); ignore quietly.
  }
}

export interface MonthlyPoint {
  date: string;
  value: number;
  rainfall: number | null;
}

export function monthlySeries(well: MonitoringWellSeries): MonthlyPoint[] {
  const buckets = new Map<
    string,
    { sum: number; count: number; rainSum: number; rainCount: number }
  >();
  for (const reading of well.readings) {
    const key = monthKey(reading.date);
    const bucket = buckets.get(key) ?? { sum: 0, count: 0, rainSum: 0, rainCount: 0 };
    bucket.sum += reading.value;
    bucket.count += 1;
    if (reading.rainfallMm !== null && reading.rainfallMm !== undefined && isFinite(reading.rainfallMm)) {
      bucket.rainSum += reading.rainfallMm;
      bucket.rainCount += 1;
    }
    buckets.set(key, bucket);
  }
  return [...buckets.entries()]
    .map(([key, bucket]) => ({
      date: `${key}-01`,
      value: bucket.sum / bucket.count,
      rainfall: bucket.rainCount > 0 ? bucket.rainSum / bucket.rainCount : null,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export type TrendDirection = 'rising' | 'declining' | 'stable';

export interface TrendResult {
  slopePerYear: number | null;
  direction: TrendDirection | null;
  totalChange: number | null;
  startDate: string | null;
  endDate: string | null;
  pointCount: number;
}

export function computeTrend(points: { date: string; value: number }[]): TrendResult {
  const sorted = [...points]
    .filter((point) => isFinite(point.value) && /^\d{4}-\d{2}-\d{2}$/.test(point.date))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (sorted.length < 2) {
    return {
      slopePerYear: null,
      direction: null,
      totalChange: null,
      startDate: sorted[0]?.date ?? null,
      endDate: sorted[sorted.length - 1]?.date ?? null,
      pointCount: sorted.length,
    };
  }

  const t0 = timeFromIso(sorted[0].date);
  const xs = sorted.map((point) => (timeFromIso(point.date) - t0) / YEAR_MS);
  const ys = sorted.map((point) => point.value);
  const mx = mean(xs) ?? 0;
  const my = mean(ys) ?? 0;
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i += 1) {
    const dx = xs[i] - mx;
    num += dx * (ys[i] - my);
    den += dx * dx;
  }
  const slope = den === 0 ? null : num / den;
  const span = xs[xs.length - 1] - xs[0];
  const direction: TrendDirection | null =
    slope === null ? null : slope > 0.02 ? 'rising' : slope < -0.02 ? 'declining' : 'stable';
  return {
    slopePerYear: slope,
    direction,
    totalChange: slope !== null ? slope * span : null,
    startDate: sorted[0].date,
    endDate: sorted[sorted.length - 1].date,
    pointCount: sorted.length,
  };
}

export interface SeasonalYear {
  year: number;
  preAvg: number | null;
  monsoonAvg: number | null;
  postAvg: number | null;
  preRawAvg: number | null;
  monsoonRawAvg: number | null;
  postRawAvg: number | null;
  netRise: number | null;
  amplitude: number | null;
}

export function computeSeasonal(monthly: MonthlyPoint[], kind: WaterLevelMeasurementKind): SeasonalYear[] {
  const byYear = new Map<
    number,
    {
      pre: number[];
      monsoon: number[];
      post: number[];
      all: number[];
      preRaw: number[];
      monsoonRaw: number[];
      postRaw: number[];
    }
  >();
  for (const point of monthly) {
    const year = Number(point.date.slice(0, 4));
    const month = Number(point.date.slice(5, 7));
    const value = waterTableValue(kind, point.value);
    const bucket =
      byYear.get(year) ?? {
        pre: [],
        monsoon: [],
        post: [],
        all: [],
        preRaw: [],
        monsoonRaw: [],
        postRaw: [],
      };
    if (month >= 1 && month <= 5) {
      bucket.pre.push(value);
      bucket.preRaw.push(point.value);
    } else if (month >= 6 && month <= 9) {
      bucket.monsoon.push(value);
      bucket.monsoonRaw.push(point.value);
    } else if (month >= 10 && month <= 12) {
      bucket.post.push(value);
      bucket.postRaw.push(point.value);
    }
    bucket.all.push(value);
    byYear.set(year, bucket);
  }

  return [...byYear.entries()]
    .map(([year, bucket]) => {
      const preAvg = mean(bucket.pre);
      const monsoonAvg = mean(bucket.monsoon);
      const postAvg = mean(bucket.post);
      const netRise = preAvg !== null && postAvg !== null ? postAvg - preAvg : null;
      const amplitude =
        bucket.all.length > 0 ? Math.max(...bucket.all) - Math.min(...bucket.all) : null;
      return {
        year,
        preAvg,
        monsoonAvg,
        postAvg,
        preRawAvg: mean(bucket.preRaw),
        monsoonRawAvg: mean(bucket.monsoonRaw),
        postRawAvg: mean(bucket.postRaw),
        netRise,
        amplitude,
      };
    })
    .sort((a, b) => a.year - b.year);
}

export interface RainfallCorrelation {
  pairCount: number;
  lag0: number | null;
  lag1: number | null;
  totalRainfall: number;
  avgRainfall: number | null;
  monthsWithRainfall: number;
}

export function computeRainfallCorrelation(
  monthly: MonthlyPoint[],
  kind: WaterLevelMeasurementKind
): RainfallCorrelation {
  const xs0: number[] = [];
  const ys0: number[] = [];
  const xs1: number[] = [];
  const ys1: number[] = [];
  const rainValues: number[] = [];
  const byMonth = new Map(monthly.map((point) => [monthKey(point.date), point]));

  for (const point of monthly) {
    if (point.rainfall === null || point.rainfall === undefined || !isFinite(point.rainfall)) continue;
    rainValues.push(point.rainfall);
    xs0.push(point.rainfall);
    ys0.push(waterTableValue(kind, point.value));

    const previousKey = previousMonthKey(point.date);
    if (!previousKey) continue;
    const previous = byMonth.get(previousKey);
    if (
      previous &&
      previous.rainfall !== null &&
      previous.rainfall !== undefined &&
      isFinite(previous.rainfall)
    ) {
      xs1.push(previous.rainfall);
      ys1.push(waterTableValue(kind, point.value));
    }
  }

  return {
    pairCount: xs0.length,
    lag0: pearson(xs0, ys0),
    lag1: pearson(xs1, ys1),
    totalRainfall: rainValues.reduce((sum, value) => sum + value, 0),
    avgRainfall: mean(rainValues),
    monthsWithRainfall: rainValues.length,
  };
}

export interface WellStats {
  well: MonitoringWellSeries;
  readingCount: number;
  monthly: MonthlyPoint[];
  firstDate: string | null;
  lastDate: string | null;
  min: number | null;
  max: number | null;
  avg: number | null;
  duplicateDateCount: number;
  possibleOutlierCount: number;
  largeGapCount: number;
  maxGapDays: number;
  trend: TrendResult;
  seasonal: SeasonalYear[];
  avgSeasonalRise: number | null;
  avgAmplitude: number | null;
  rainfall: RainfallCorrelation;
}

export function computeWellStats(well: MonitoringWellSeries): WellStats {
  const readings = [...well.readings]
    .filter((reading) => isFinite(reading.value))
    .sort((a, b) => a.date.localeCompare(b.date));
  const monthly = monthlySeries(well);
  const trend = computeTrend(
    monthly.map((point) => ({
      date: point.date,
      value: waterTableValue(well.measurementKind, point.value),
    }))
  );
  const seasonal = computeSeasonal(monthly, well.measurementKind);
  const rises = seasonal.map((row) => row.netRise).filter((value): value is number => value !== null);
  const amplitudes = seasonal
    .map((row) => row.amplitude)
    .filter((value): value is number => value !== null);
  const values = readings.map((reading) => waterTableValue(well.measurementKind, reading.value));
  const dateCounts = new Map<string, number>();
  for (const reading of readings) {
    dateCounts.set(reading.date, (dateCounts.get(reading.date) ?? 0) + 1);
  }
  const duplicateDateCount = [...dateCounts.values()].filter((count) => count > 1).length;
  const possibleOutlierCount = countIqrOutliers(values);
  let largeGapCount = 0;
  let maxGapDays = 0;
  for (let i = 1; i < readings.length; i += 1) {
    const previous = Date.parse(`${readings[i - 1].date}T00:00:00Z`);
    const current = Date.parse(`${readings[i].date}T00:00:00Z`);
    if (!Number.isFinite(previous) || !Number.isFinite(current)) continue;
    const gapDays = Math.round((current - previous) / 86_400_000);
    if (gapDays > maxGapDays) maxGapDays = gapDays;
    if (gapDays > 90) largeGapCount += 1;
  }

  return {
    well,
    readingCount: readings.length,
    monthly,
    firstDate: readings[0]?.date ?? null,
    lastDate: readings[readings.length - 1]?.date ?? null,
    min: values.length > 0 ? Math.min(...values) : null,
    max: values.length > 0 ? Math.max(...values) : null,
    avg: mean(values),
    duplicateDateCount,
    possibleOutlierCount,
    largeGapCount,
    maxGapDays,
    trend,
    seasonal,
    avgSeasonalRise: mean(rises),
    avgAmplitude: mean(amplitudes),
    rainfall: computeRainfallCorrelation(monthly, well.measurementKind),
  };
}

export interface DatasetStats {
  wells: WellStats[];
  totalReadings: number;
  startDate: string | null;
  endDate: string | null;
  avgTrend: number | null;
  avgSeasonalRise: number | null;
  avgRainfallCorrelation: number | null;
}

export function computeDatasetStats(dataset: MonitoringDataset): DatasetStats {
  const wells = dataset.wells.map(computeWellStats);
  const startDates = wells.map((well) => well.firstDate).filter((value): value is string => Boolean(value));
  const endDates = wells.map((well) => well.lastDate).filter((value): value is string => Boolean(value));
  const trends = wells
    .map((well) => well.trend.slopePerYear)
    .filter((value): value is number => value !== null);
  const rises = wells
    .map((well) => well.avgSeasonalRise)
    .filter((value): value is number => value !== null);
  const correlations = wells
    .map((well) => well.rainfall.lag0)
    .filter((value): value is number => value !== null);

  return {
    wells,
    totalReadings: wells.reduce((sum, well) => sum + well.readingCount, 0),
    startDate: startDates.length > 0 ? startDates.sort()[0] : null,
    endDate: endDates.length > 0 ? endDates.sort()[endDates.length - 1] : null,
    avgTrend: mean(trends),
    avgSeasonalRise: mean(rises),
    avgRainfallCorrelation: mean(correlations),
  };
}

export interface SeasonalRow extends SeasonalYear {
  wellId: string;
  wellName: string;
  color: string;
  measurementKind: WaterLevelMeasurementKind;
}

export function computeSeasonalRows(dataset: MonitoringDataset): SeasonalRow[] {
  const rows: SeasonalRow[] = [];
  for (const well of dataset.wells) {
    const stats = computeWellStats(well);
    for (const year of stats.seasonal) {
      rows.push({
        ...year,
        wellId: well.id,
        wellName: well.name,
        color: well.color,
        measurementKind: well.measurementKind,
      });
    }
  }
  return rows.sort((a, b) => b.year - a.year || a.wellName.localeCompare(b.wellName));
}

export interface BeforeAfterResult {
  constructionDate: string | null;
  beforeRise: number | null;
  afterRise: number | null;
  beforeRecharge: number | null;
  afterRecharge: number | null;
  change: number | null;
  percentChange: number | null;
  beforeYears: number[];
  afterYears: number[];
  beforeWellCount: number;
  afterWellCount: number;
}

export function computeBeforeAfter(
  dataset: MonitoringDataset,
  specificYield: number | null,
  areaM2: number | null
): BeforeAfterResult {
  const empty: BeforeAfterResult = {
    constructionDate: dataset.constructionDate ?? null,
    beforeRise: null,
    afterRise: null,
    beforeRecharge: null,
    afterRecharge: null,
    change: null,
    percentChange: null,
    beforeYears: [],
    afterYears: [],
    beforeWellCount: 0,
    afterWellCount: 0,
  };
  if (!dataset.constructionDate) return empty;

  const constructionYear = Number(dataset.constructionDate.slice(0, 4));
  const beforeRises: number[] = [];
  const afterRises: number[] = [];
  const beforeYears = new Set<number>();
  const afterYears = new Set<number>();
  let beforeWellCount = 0;
  let afterWellCount = 0;

  for (const well of dataset.wells) {
    const stats = computeWellStats(well);
    let hasBefore = false;
    let hasAfter = false;
    for (const year of stats.seasonal) {
      if (year.netRise === null) continue;
      if (year.year < constructionYear) {
        beforeRises.push(year.netRise);
        beforeYears.add(year.year);
        hasBefore = true;
      } else if (year.year > constructionYear) {
        afterRises.push(year.netRise);
        afterYears.add(year.year);
        hasAfter = true;
      }
    }
    if (hasBefore) beforeWellCount += 1;
    if (hasAfter) afterWellCount += 1;
  }

  const beforeRise = mean(beforeRises);
  const afterRise = mean(afterRises);
  const validSy = specificYield !== null && isFinite(specificYield) && specificYield > 0;
  const validArea = areaM2 !== null && isFinite(areaM2) && areaM2 > 0;
  const beforeRecharge =
    beforeRise !== null && validSy && validArea ? specificYield * beforeRise * areaM2 : null;
  const afterRecharge =
    afterRise !== null && validSy && validArea ? specificYield * afterRise * areaM2 : null;
  const change =
    beforeRecharge !== null && afterRecharge !== null ? afterRecharge - beforeRecharge : null;
  const percentChange =
    beforeRecharge !== null && beforeRecharge !== 0 && change !== null
      ? (change / beforeRecharge) * 100
      : null;

  return {
    constructionDate: dataset.constructionDate,
    beforeRise,
    afterRise,
    beforeRecharge,
    afterRecharge,
    change,
    percentChange,
    beforeYears: [...beforeYears].sort(),
    afterYears: [...afterYears].sort(),
    beforeWellCount,
    afterWellCount,
  };
}

export interface RainfallScatterPoint {
  date: string;
  rainfall: number;
  anomaly: number;
}

export function computeRainfallScatter(
  well: MonitoringWellSeries,
  lag: 0 | 1 = 0
): RainfallScatterPoint[] {
  const monthly = monthlySeries(well);
  const values = monthly.map((point) => waterTableValue(well.measurementKind, point.value));
  const avg = mean(values);
  if (avg === null) return [];
  const byMonth = new Map(monthly.map((point) => [monthKey(point.date), point]));
  const points: RainfallScatterPoint[] = [];
  for (const point of monthly) {
    const previousKey = previousMonthKey(point.date);
    const rainPoint = lag === 1 ? (previousKey ? byMonth.get(previousKey) : undefined) : point;
    if (!rainPoint) continue;
    if (
      rainPoint.rainfall === null ||
      rainPoint.rainfall === undefined ||
      !isFinite(rainPoint.rainfall)
    ) {
      continue;
    }
    points.push({
      date: point.date,
      rainfall: rainPoint.rainfall,
      anomaly: waterTableValue(well.measurementKind, point.value) - avg,
    });
  }
  return points;
}

export function parseNumber(value: unknown): number {
  if (typeof value === 'number') return value;
  const match = String(value ?? '')
    .replace(/,/g, '')
    .match(/-?\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : NaN;
}

export function normalizeHeader(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

const COLUMN_SPECS = {
  well: {
    include: [
      'well_name',
      'well',
      'wellname',
      'monitoring_well',
      'observation_well',
      'well_id',
      'borehole',
      'bore',
      'piezometer',
      'site_name',
      'site',
      'station',
      'location',
      'name',
      'id',
    ],
    exclude: ['date', 'year', 'month', 'rainfall', 'rain', 'water', 'level'],
  } as ColumnSpec,
  date: {
    include: [
      'date',
      'measured_on',
      'measurement_date',
      'reading_date',
      'sampling_date',
      'sample_date',
      'observation_date',
      'year_month',
      'month_year',
      'reading_month',
      'month',
      'period',
      'time',
      'datetime',
      'day',
    ],
    exclude: ['water', 'level', 'rainfall', 'rain', 'precip'],
  } as ColumnSpec,
  waterLevel: {
    include: [
      'water_level',
      'water_level_m',
      'groundwater_level',
      'ground_water_level',
      'groundwater_level_m',
      'groundwater',
      'level',
      'depth',
      'depth_to_water',
      'depth_to_water_level',
      'depth_below_ground_level',
      'depth_below_ground',
      'static_water_level',
      'gwl',
      'water_depth',
      'elevation',
      'groundwater_elevation',
      'water_level_elevation',
      'water_table_elevation',
      'water_table',
      'water_table_level',
      'water_altitude',
      'head',
      'm_bgl',
      'm_amsl',
      'mbgl',
      'mamsl',
    ],
    exclude: [
      'rainfall',
      'rain',
      'precip',
      'precipitation',
      'temperature',
      'quality',
      'tds',
      'ph',
      'ec',
      'date',
      'year',
    ],
  } as ColumnSpec,
  kind: {
    include: [
      'measurement_kind',
      'measurement_type',
      'level_type',
      'level_kind',
      'water_level_type',
      'datum',
      'kind',
      'measurement',
      'type',
    ],
    exclude: ['rainfall', 'date'],
  } as ColumnSpec,
  rainfall: {
    include: [
      'rainfall_mm',
      'rainfall',
      'rain',
      'rain_mm',
      'precipitation_mm',
      'precipitation',
      'precip_mm',
      'precip',
    ],
  } as ColumnSpec,
} satisfies Record<string, ColumnSpec>;

function findColumn(headers: string[], field: keyof typeof COLUMN_SPECS): number {
  return findBestColumn(headers, COLUMN_SPECS[field])?.index ?? -1;
}

function parseMeasurementKind(value: unknown): WaterLevelMeasurementKind | null {
  const text = String(value ?? '').trim().toLowerCase();
  if (!text) return null;
  if (/(elev|amsl|asl|msl|above|reduced|\brl\b)/.test(text)) return 'elevation';
  if (/(depth|bgl|below)/.test(text)) return 'depth_bgl';
  return null;
}

export interface DateParseState {
  lastYear: number;
  lastMonth: number;
}

const MONTH_NAMES: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function isoFromParts(year: number, month: number, day: number): string | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseMonitoringDate(value: unknown, state: DateParseState): string | null {
  if (value instanceof Date && !isNaN(value.getTime())) {
    const iso = isoFromParts(value.getFullYear(), value.getMonth() + 1, value.getDate());
    if (iso) {
      state.lastYear = Number(iso.slice(0, 4));
      state.lastMonth = Number(iso.slice(5, 7));
    }
    return iso;
  }

  if (typeof value === 'number' && isFinite(value)) {
    if (Number.isInteger(value) && value >= 1 && value <= 12) {
      let year = state.lastYear;
      if (state.lastMonth > 0 && value < state.lastMonth) year += 1;
      const iso = isoFromParts(year, value, 1);
      if (iso) {
        state.lastYear = year;
        state.lastMonth = value;
      }
      return iso;
    }
    const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * DAY_MS);
    if (!isNaN(date.getTime())) {
      const iso = isoFromParts(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
      if (iso) {
        state.lastYear = Number(iso.slice(0, 4));
        state.lastMonth = Number(iso.slice(5, 7));
      }
      return iso;
    }
    return null;
  }

  const raw = String(value ?? '').trim();
  if (!raw) return null;

  let match = raw.match(/^(\d{4})[-/.](\d{1,2})(?:[-/.](\d{1,2}))?$/);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = match[3] ? Number(match[3]) : 1;
    const iso = isoFromParts(year, month, day);
    if (iso) {
      state.lastYear = year;
      state.lastMonth = month;
      return iso;
    }
  }

  match = raw.match(/^(\d{4})[\s,'-]+([A-Za-z]{3,9})$/);
  if (match) {
    const year = Number(match[1]);
    const month = MONTH_NAMES[match[2].toLowerCase()];
    if (month) {
      const iso = isoFromParts(year, month, 1);
      if (iso) {
        state.lastYear = year;
        state.lastMonth = month;
        return iso;
      }
    }
  }

  match = raw.match(/^([A-Za-z]{3,9})(?:[\s,'-]+(\d{2,4}))?$/);
  if (match) {
    const month = MONTH_NAMES[match[1].toLowerCase()];
    if (month) {
      let year = state.lastYear;
      if (match[2]) {
        year = Number(match[2]);
        if (year < 100) year += 2000;
      } else if (state.lastMonth > 0 && month < state.lastMonth) {
        year += 1;
      }
      const iso = isoFromParts(year, month, 1);
      if (iso) {
        state.lastYear = year;
        state.lastMonth = month;
        return iso;
      }
    }
  }

  match = raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (match) {
    const first = Number(match[1]);
    const second = Number(match[2]);
    let year = Number(match[3]);
    if (year < 100) year += 2000;
    const candidates: { month: number; day: number }[] = [];
    if (first >= 1 && first <= 12) candidates.push({ month: first, day: second });
    if (second >= 1 && second <= 12) candidates.push({ month: second, day: first });
    for (const candidate of candidates) {
      const iso = isoFromParts(year, candidate.month, candidate.day);
      if (iso) {
        state.lastYear = year;
        state.lastMonth = candidate.month;
        return iso;
      }
    }
  }

  const parsed = new Date(raw);
  if (!isNaN(parsed.getTime())) {
    const iso = isoFromParts(parsed.getFullYear(), parsed.getMonth() + 1, parsed.getDate());
    if (iso) {
      state.lastYear = Number(iso.slice(0, 4));
      state.lastMonth = Number(iso.slice(5, 7));
    }
    return iso;
  }

  return null;
}

export interface ParsedMonitoringResult {
  wells: MonitoringWellSeries[];
  errors: string[];
  suggestedName: string;
}

export async function parseMonitoringFile(
  file: File,
  defaultKind: WaterLevelMeasurementKind
): Promise<ParsedMonitoringResult> {
  const errors: string[] = [];
  const suggestedName =
    file.name
      .replace(/\.[^.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .trim() || 'Groundwater Monitoring Dataset';

  const { rows, error } = await readTabularRows(file);
  if (error) {
    return { wells: [], errors: [error], suggestedName };
  }
  if (rows.length < 2) {
    return {
      wells: [],
      errors: ['The sheet must contain a header row and at least one measurement row.'],
      suggestedName,
    };
  }

  let headerRowIndex = -1;
  for (let i = 0; i < Math.min(rows.length, 15); i += 1) {
    const candidate = (rows[i] ?? []).map(normalizeHeader);
    if (findColumn(candidate, 'date') !== -1 && findColumn(candidate, 'waterLevel') !== -1) {
      headerRowIndex = i;
      break;
    }
  }
  if (headerRowIndex === -1) {
    return {
      wells: [],
      errors: [
        'Could not find date and water-level columns. Expected headers such as "Date" and "Groundwater Level".',
      ],
      suggestedName,
    };
  }

  const headers = (rows[headerRowIndex] ?? []).map(normalizeHeader);
  const wellCol = findColumn(headers, 'well');
  const dateCol = findColumn(headers, 'date');
  const waterCol = findColumn(headers, 'waterLevel');
  const kindCol = findColumn(headers, 'kind');
  const rainfallCol = findColumn(headers, 'rainfall');

  if (dateCol === -1 || waterCol === -1) {
    const missing: string[] = [];
    if (dateCol === -1) missing.push('date');
    if (waterCol === -1) missing.push('water level');
    return {
      wells: [],
      errors: [`Missing required column(s): ${missing.join(', ')}.`],
      suggestedName,
    };
  }

  const headerKind = parseMeasurementKind(headers[waterCol]);
  const defaultWellName = suggestedName || 'Monitoring Well 1';
  const dateState: DateParseState = {
    lastYear: new Date().getFullYear(),
    lastMonth: 0,
  };

  const groups = new Map<
    string,
    { name: string; kind: WaterLevelMeasurementKind; readings: MonitoringReading[] }
  >();

  for (let i = headerRowIndex + 1; i < rows.length; i += 1) {
    const cells = rows[i] ?? [];
    const rowLabel = `Row ${i + 1}`;
    const rawDate = cells[dateCol];
    const rawWater = cells[waterCol];
    const rawWell = wellCol >= 0 ? String(cells[wellCol] ?? '').trim() : '';
    const rawKind = kindCol >= 0 ? cells[kindCol] : '';
    const rawRainfall = rainfallCol >= 0 ? cells[rainfallCol] : '';

    if (
      String(rawDate ?? '').trim() === '' &&
      String(rawWater ?? '').trim() === '' &&
      rawWell === ''
    ) {
      continue;
    }
    if (/^(total|grand total|grand_total|sum)$/i.test(rawWell)) continue;

    const date = parseMonitoringDate(rawDate, dateState);
    if (!date) {
      errors.push(`${rowLabel}: invalid or missing date "${String(rawDate ?? '')}".`);
      continue;
    }

    const value = parseNumber(rawWater);
    if (!isFinite(value)) {
      errors.push(`${rowLabel}: invalid water level "${String(rawWater ?? '')}".`);
      continue;
    }

    let rainfall: number | null = null;
    if (String(rawRainfall ?? '').trim() !== '') {
      const parsedRainfall = parseNumber(rawRainfall);
      if (isFinite(parsedRainfall)) rainfall = parsedRainfall;
    }

    const kind = parseMeasurementKind(rawKind) ?? headerKind ?? defaultKind;
    const name = rawWell || defaultWellName;
    const key = `${name.toLowerCase()}::${kind}`;
    const group = groups.get(key) ?? { name, kind, readings: [] };
    group.readings.push({
      id: newMonitoringId(),
      date,
      value,
      rainfallMm: rainfall,
    });
    groups.set(key, group);
  }

  const nameCounts = new Map<string, number>();
  for (const group of groups.values()) {
    nameCounts.set(group.name.toLowerCase(), (nameCounts.get(group.name.toLowerCase()) ?? 0) + 1);
  }

  const wells: MonitoringWellSeries[] = [...groups.values()]
    .map((group, index) => {
      const duplicateName = (nameCounts.get(group.name.toLowerCase()) ?? 0) > 1;
      const name = duplicateName
        ? `${group.name} (${group.kind === 'depth_bgl' ? 'depth BGL' : 'elevation'})`
        : group.name;
      group.readings.sort((a, b) => a.date.localeCompare(b.date));
      return {
        id: newMonitoringId(),
        name,
        color: WELL_COLORS[index % WELL_COLORS.length],
        measurementKind: group.kind,
        readings: group.readings,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  if (wells.length === 0 && errors.length === 0) {
    errors.push('No valid measurement rows were found in the sheet.');
  }

  return { wells, errors, suggestedName };
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'groundwater-monitoring'
  );
}

function setColumnWidths(sheet: Record<string, unknown>, widths: number[]): void {
  sheet['!cols'] = widths.map((width) => ({ wch: width }));
}

export async function downloadMonitoringTemplate(format: ExportFormat = 'xlsx'): Promise<void> {
  const XLSX = await import('xlsx');
  const workbook = XLSX.utils.book_new();

  const headers = ['Well Name', 'Date', 'Water Level', 'Measurement Type', 'Rainfall (mm)'];
  const sampleRows = [
    ['PZ-1', '2024-01-01', 15.2, 'depth_bgl', 0],
    ['PZ-1', '2024-02-01', 15.5, 'depth_bgl', 2],
    ['PZ-1', '2024-03-01', 16.1, 'depth_bgl', 8],
    ['PZ-1', '2024-04-01', 15.8, 'depth_bgl', 15],
    ['PZ-1', '2024-05-01', 14.9, 'depth_bgl', 45],
    ['OW-1', '2024-01-01', 232.4, 'elevation', 0],
    ['OW-1', '2024-02-01', 232.1, 'elevation', 2],
    ['OW-1', '2024-03-01', 231.5, 'elevation', 8],
  ];
  const readingsSheet = XLSX.utils.aoa_to_sheet([headers, ...sampleRows]);
  setColumnWidths(readingsSheet, [18, 16, 16, 20, 16]);
  XLSX.utils.book_append_sheet(workbook, readingsSheet, 'Readings');

  const instructionRows = [
    ['Column', 'Required', 'Description'],
    ['Well Name', 'Optional', 'Monitoring well identifier. Defaults to the file name when blank.'],
    ['Date', 'Required', 'Date of measurement. Accepts YYYY-MM-DD, YYYY-MM, month names, or Excel dates.'],
    [
      'Water Level',
      'Required',
      'Measured value in metres. Use one consistent measurement type per well.',
    ],
    [
      'Measurement Type',
      'Optional',
      'depth_bgl for depth below ground level, or elevation for groundwater elevation (m amsl). Defaults to the import setting.',
    ],
    ['Rainfall (mm)', 'Optional', 'Rainfall for the measurement period, used for correlation analysis.'],
    ['', '', ''],
    ['Sign convention', '', 'Depth BGL increases downward. Elevation increases upward.'],
    [
      'Why it matters',
      '',
      'A rising water table means depth BGL decreases but elevation increases. The app converts both to a water-table trend before analysis.',
    ],
    [
      'Multiple wells',
      '',
      'Include multiple well names in one file. Wells of the same measurement type are plotted together.',
    ],
  ];
  const instructionSheet = XLSX.utils.aoa_to_sheet(instructionRows);
  setColumnWidths(instructionSheet, [24, 12, 92]);
  XLSX.utils.book_append_sheet(workbook, instructionSheet, 'Instructions');

  saveWorkbook(XLSX, workbook, 'groundwater-monitoring-template', format);
}

export async function exportMonitoringDataset(
  dataset: MonitoringDataset,
  format: ExportFormat = 'xlsx'
): Promise<void> {
  const XLSX = await import('xlsx');
  const workbook = XLSX.utils.book_new();
  const stats = computeDatasetStats(dataset);

  const readingHeaders = [
    'Well Name',
    'Measurement Type',
    'Date',
    'Water Level (m)',
    'Rainfall (mm)',
    'Water-table value (m)',
  ];
  const readingRows = dataset.wells.flatMap((well) =>
    [...well.readings]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((reading) => [
        well.name,
        measurementKindShort(well.measurementKind),
        reading.date,
        reading.value,
        reading.rainfallMm ?? '',
        Number(waterTableValue(well.measurementKind, reading.value).toFixed(3)),
      ])
  );
  const readingsSheet = XLSX.utils.aoa_to_sheet([readingHeaders, ...readingRows]);
  setColumnWidths(readingsSheet, [22, 16, 14, 16, 14, 22]);
  XLSX.utils.book_append_sheet(workbook, readingsSheet, 'Readings');

  const summaryHeaders = [
    'Well Name',
    'Measurement Type',
    'Readings',
    'Start',
    'End',
    'Trend (m/year)',
    'Trend direction',
    'Avg seasonal rise (m)',
    'Avg seasonal fluctuation (m)',
    'Rainfall lag-0 r',
    'Rainfall lag-1 r',
    'Total rainfall (mm)',
  ];
  const summaryRows = stats.wells.map((well) => [
    well.well.name,
    measurementKindShort(well.well.measurementKind),
    well.readingCount,
    well.firstDate ?? '',
    well.lastDate ?? '',
    well.trend.slopePerYear !== null ? Number(well.trend.slopePerYear.toFixed(4)) : '',
    well.trend.direction ?? '',
    well.avgSeasonalRise !== null ? Number(well.avgSeasonalRise.toFixed(3)) : '',
    well.avgAmplitude !== null ? Number(well.avgAmplitude.toFixed(3)) : '',
    well.rainfall.lag0 !== null ? Number(well.rainfall.lag0.toFixed(3)) : '',
    well.rainfall.lag1 !== null ? Number(well.rainfall.lag1.toFixed(3)) : '',
    Number(well.rainfall.totalRainfall.toFixed(1)),
  ]);
  const summarySheet = XLSX.utils.aoa_to_sheet([summaryHeaders, ...summaryRows]);
  setColumnWidths(summarySheet, [22, 16, 10, 14, 14, 14, 16, 20, 24, 16, 16, 18]);
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Well Summary');

  const seasonalHeaders = [
    'Well Name',
    'Measurement Type',
    'Year',
    'Pre-monsoon avg (m)',
    'Monsoon avg (m)',
    'Post-monsoon avg (m)',
    'Net seasonal rise (m)',
    'Seasonal fluctuation (m)',
  ];
  const seasonalRows = computeSeasonalRows(dataset).map((row) => [
    row.wellName,
    measurementKindShort(row.measurementKind),
    row.year,
    row.preRawAvg !== null ? Number(row.preRawAvg.toFixed(3)) : '',
    row.monsoonRawAvg !== null ? Number(row.monsoonRawAvg.toFixed(3)) : '',
    row.postRawAvg !== null ? Number(row.postRawAvg.toFixed(3)) : '',
    row.netRise !== null ? Number(row.netRise.toFixed(3)) : '',
    row.amplitude !== null ? Number(row.amplitude.toFixed(3)) : '',
  ]);
  const seasonalSheet = XLSX.utils.aoa_to_sheet([seasonalHeaders, ...seasonalRows]);
  setColumnWidths(seasonalSheet, [22, 16, 10, 22, 18, 22, 22, 24]);
  XLSX.utils.book_append_sheet(workbook, seasonalSheet, 'Seasonal Comparison');

  const projectRows = [
    ['Dataset', dataset.name],
    ['Construction date', dataset.constructionDate ?? ''],
    ['Total wells', stats.wells.length],
    ['Total readings', stats.totalReadings],
    ['Start', stats.startDate ?? ''],
    ['End', stats.endDate ?? ''],
    ['Average trend (m/year)', stats.avgTrend !== null ? Number(stats.avgTrend.toFixed(4)) : ''],
    [
      'Average seasonal rise (m)',
      stats.avgSeasonalRise !== null ? Number(stats.avgSeasonalRise.toFixed(3)) : '',
    ],
    ['Generated', new Date().toISOString()],
  ];
  const projectSheet = XLSX.utils.aoa_to_sheet(projectRows);
  setColumnWidths(projectSheet, [32, 40]);
  XLSX.utils.book_append_sheet(workbook, projectSheet, 'Dataset Summary');

  saveWorkbook(XLSX, workbook, `${slugify(dataset.name)}-monitoring`, format);
}
