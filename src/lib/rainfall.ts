import type {
  MonitoringDataset,
  MonitoringWellSeries,
  RainfallDataset,
  RainfallEntry,
  RainfallResolution,
} from '../types';
import {
  type DateParseState,
  type RainfallScatterPoint,
  formatMonth,
  monthlySeries,
  parseMonitoringDate,
  parseNumber,
  pearson,
  waterTableValue,
} from './monitoring';
import {
  type ColumnMatch,
  type ColumnSpec,
  findBestColumn,
  rankColumns,
} from './columns';
import { readTabularSheets, saveWorkbook, type ExportFormat } from './tabular';

const STORAGE_KEY = 'gw-rainfall-dataset-v1';

const MONTH_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const RAINFALL_RESOLUTIONS: RainfallResolution[] = ['daily', 'monthly', 'annual'];

export function newRainfallId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `rain-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function monthKey(date: string): string {
  return date.slice(0, 7);
}

function normalizeEntryDate(date: string, resolution: RainfallResolution): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  if (resolution === 'daily') return date;
  if (resolution === 'monthly') return `${date.slice(0, 7)}-01`;
  return `${date.slice(0, 4)}-01-01`;
}

function sanitizeEntry(value: unknown): RainfallEntry | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Partial<RainfallEntry>;
  const resolution: RainfallResolution =
    raw.resolution === 'daily' || raw.resolution === 'monthly' || raw.resolution === 'annual'
      ? raw.resolution
      : 'daily';
  if (typeof raw.date !== 'string') return null;
  const date = normalizeEntryDate(raw.date, resolution);
  if (!date) return null;
  const amount = Number(raw.amountMm);
  if (!isFinite(amount)) return null;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : newRainfallId(),
    date,
    amountMm: Math.max(0, amount),
    resolution,
  };
}

export function createEmptyRainfallDataset(): RainfallDataset {
  const now = new Date().toISOString();
  return {
    id: newRainfallId(),
    name: 'Untitled Rainfall Dataset',
    entries: [],
    createdAt: now,
    updatedAt: now,
  };
}

const MONTHLY_RAIN_BASE = [1, 3, 8, 21, 54, 148, 234, 268, 172, 58, 14, 3];

function seededUnit(seed: number): number {
  const value = Math.sin(seed * 12.9898) * 43758.5453;
  return value - Math.floor(value);
}

function sampleMonthlyTotal(year: number, month: number): number {
  const factor = 1 + ((year * 7 + month * 11) % 9 - 4) / 100;
  return Math.round(MONTHLY_RAIN_BASE[month - 1] * factor);
}

function distributeDailyRain(year: number, month: number, totalMm: number): number[] {
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const weights = Array.from({ length: days }, (_, index) => 0.15 + seededUnit(year * 1000 + month * 100 + index));
  const weightSum = weights.reduce((sum, weight) => sum + weight, 0);
  return weights.map((weight) => roundTo((totalMm * weight) / weightSum, 1));
}

export function createSampleRainfallDataset(): RainfallDataset {
  const dataset = createEmptyRainfallDataset();
  const entries: RainfallEntry[] = [];

  for (const year of [2023, 2025]) {
    for (let month = 1; month <= 12; month += 1) {
      entries.push({
        id: newRainfallId(),
        date: `${year}-${pad2(month)}-01`,
        amountMm: sampleMonthlyTotal(year, month),
        resolution: 'monthly',
      });
    }
  }

  for (let month = 1; month <= 12; month += 1) {
    const monthlyTotal = sampleMonthlyTotal(2024, month);
    const dailyValues = distributeDailyRain(2024, month, monthlyTotal);
    for (let day = 1; day <= dailyValues.length; day += 1) {
      entries.push({
        id: newRainfallId(),
        date: `2024-${pad2(month)}-${pad2(day)}`,
        amountMm: dailyValues[day - 1],
        resolution: 'daily',
      });
    }
  }

  const annual2023 = entries
    .filter((entry) => entry.resolution === 'monthly' && entry.date.startsWith('2023-'))
    .reduce((sum, entry) => sum + entry.amountMm, 0);
  const annual2024 = entries
    .filter((entry) => entry.resolution === 'daily' && entry.date.startsWith('2024-'))
    .reduce((sum, entry) => sum + entry.amountMm, 0);
  const annual2025 = entries
    .filter((entry) => entry.resolution === 'monthly' && entry.date.startsWith('2025-'))
    .reduce((sum, entry) => sum + entry.amountMm, 0);

  entries.push(
    {
      id: newRainfallId(),
      date: '2023-01-01',
      amountMm: Math.round(annual2023 * 1.02),
      resolution: 'annual',
    },
    {
      id: newRainfallId(),
      date: '2024-01-01',
      amountMm: Math.round(annual2024),
      resolution: 'annual',
    },
    {
      id: newRainfallId(),
      date: '2025-01-01',
      amountMm: Math.round(annual2025 * 0.985),
      resolution: 'annual',
    }
  );

  entries.sort((a, b) => a.date.localeCompare(b.date) || a.resolution.localeCompare(b.resolution));

  return {
    ...dataset,
    name: 'DEMONSTRATION Rainfall Dataset — synthetic, not for reporting',
    entries,
  };
}

export function loadLocalRainfallDataset(): RainfallDataset | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RainfallDataset>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.entries)) return null;
    const entries = parsed.entries
      .map(sanitizeEntry)
      .filter((entry): entry is RainfallEntry => entry !== null)
      .sort((a, b) => a.date.localeCompare(b.date));
    const now = new Date().toISOString();
    return {
      id: typeof parsed.id === 'string' && parsed.id ? parsed.id : newRainfallId(),
      name:
        typeof parsed.name === 'string' && parsed.name.trim()
          ? parsed.name.trim()
          : 'Untitled Rainfall Dataset',
      entries,
      createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : now,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : now,
    };
  } catch {
    return null;
  }
}

export function saveLocalRainfallDataset(dataset: RainfallDataset): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(dataset));
  } catch {
    // Storage may be unavailable (private mode / full quota); ignore quietly.
  }
}

export interface MonthlyRainfallPoint {
  date: string; // YYYY-MM-01
  mm: number;
  source: 'daily' | 'monthly';
  rainDays: number;
}

export interface MonthlyRainfallResult {
  points: MonthlyRainfallPoint[];
  warnings: string[];
}

export function computeMonthlyRainfall(dataset: RainfallDataset): MonthlyRainfallResult {
  const warnings: string[] = [];
  const dailyBuckets = new Map<string, { sum: number; wetDays: Set<string> }>();
  const monthlyEntries = new Map<string, RainfallEntry>();

  for (const entry of dataset.entries) {
    if (entry.resolution === 'daily') {
      const key = monthKey(entry.date);
      const bucket = dailyBuckets.get(key) ?? { sum: 0, wetDays: new Set<string>() };
      bucket.sum += entry.amountMm;
      if (entry.amountMm > 0) bucket.wetDays.add(entry.date);
      dailyBuckets.set(key, bucket);
    } else if (entry.resolution === 'monthly') {
      const key = monthKey(entry.date);
      if (monthlyEntries.has(key)) {
        warnings.push(`${formatMonth(`${key}-01`)} has multiple monthly totals; the last entry was used.`);
      }
      monthlyEntries.set(key, entry);
    }
  }

  const keys = [...new Set([...dailyBuckets.keys(), ...monthlyEntries.keys()])].sort();
  const points: MonthlyRainfallPoint[] = [];

  for (const key of keys) {
    const daily = dailyBuckets.get(key);
    if (daily) {
      if (monthlyEntries.has(key)) {
        warnings.push(
          `${formatMonth(`${key}-01`)} has both daily and monthly entries; the daily records were summed and the monthly total was ignored.`
        );
      }
      points.push({
        date: `${key}-01`,
        mm: roundTo(daily.sum, 1),
        source: 'daily',
        rainDays: daily.wetDays.size,
      });
    } else {
      const entry = monthlyEntries.get(key);
      if (entry) {
        points.push({
          date: `${key}-01`,
          mm: roundTo(entry.amountMm, 1),
          source: 'monthly',
          rainDays: 0,
        });
      }
    }
  }

  return { points, warnings };
}

export interface AnnualRainfallRow {
  year: number;
  monthlyDerivedMm: number | null;
  reportedAnnualMm: number | null;
  usedMm: number | null;
  differenceMm: number | null;
  monthsWithData: number;
  rainDays: number;
  source: 'monthly' | 'annual' | 'mixed' | 'none';
}

export interface AnnualRainfallResult {
  rows: AnnualRainfallRow[];
  warnings: string[];
}

export function computeAnnualRainfall(
  dataset: RainfallDataset,
  monthlyPoints: MonthlyRainfallPoint[]
): AnnualRainfallResult {
  const warnings: string[] = [];
  const monthlyByYear = new Map<number, { sum: number; months: number }>();
  const wetDaysByYear = new Map<number, Set<string>>();
  const annualEntries = new Map<number, RainfallEntry>();

  for (const point of monthlyPoints) {
    const year = Number(point.date.slice(0, 4));
    const bucket = monthlyByYear.get(year) ?? { sum: 0, months: 0 };
    bucket.sum += point.mm;
    bucket.months += 1;
    monthlyByYear.set(year, bucket);
  }

  for (const entry of dataset.entries) {
    if (entry.resolution === 'daily' && entry.amountMm > 0) {
      const year = Number(entry.date.slice(0, 4));
      const days = wetDaysByYear.get(year) ?? new Set<string>();
      days.add(entry.date);
      wetDaysByYear.set(year, days);
    } else if (entry.resolution === 'annual') {
      const year = Number(entry.date.slice(0, 4));
      if (annualEntries.has(year)) {
        warnings.push(`Multiple annual totals were found for ${year}; the last entry was used.`);
      }
      annualEntries.set(year, entry);
    }
  }

  const years = [...new Set([...monthlyByYear.keys(), ...annualEntries.keys()])].sort();
  const rows: AnnualRainfallRow[] = years.map((year) => {
    const monthly = monthlyByYear.get(year);
    const monthlyDerivedMm = monthly ? roundTo(monthly.sum, 1) : null;
    const reported = annualEntries.get(year);
    const reportedAnnualMm = reported ? roundTo(reported.amountMm, 1) : null;
    const usedMm = monthlyDerivedMm !== null ? monthlyDerivedMm : reportedAnnualMm;
    const differenceMm =
      monthlyDerivedMm !== null && reportedAnnualMm !== null
        ? roundTo(reportedAnnualMm - monthlyDerivedMm, 1)
        : null;
    const source: AnnualRainfallRow['source'] =
      monthlyDerivedMm !== null
        ? reportedAnnualMm !== null
          ? 'mixed'
          : 'monthly'
        : reportedAnnualMm !== null
          ? 'annual'
          : 'none';
    return {
      year,
      monthlyDerivedMm,
      reportedAnnualMm,
      usedMm,
      differenceMm,
      monthsWithData: monthly?.months ?? 0,
      rainDays: wetDaysByYear.get(year)?.size ?? 0,
      source,
    };
  });

  return { rows, warnings };
}

export interface SeasonalRainfallRow {
  year: number;
  preMm: number | null;
  monsoonMm: number | null;
  postMm: number | null;
  totalMm: number | null;
  prePct: number | null;
  monsoonPct: number | null;
  postPct: number | null;
}

export function computeSeasonalRainfall(monthlyPoints: MonthlyRainfallPoint[]): SeasonalRainfallRow[] {
  const byYear = new Map<
    number,
    {
      pre: { sum: number; months: number };
      monsoon: { sum: number; months: number };
      post: { sum: number; months: number };
    }
  >();

  for (const point of monthlyPoints) {
    const year = Number(point.date.slice(0, 4));
    const month = Number(point.date.slice(5, 7));
    const bucket =
      byYear.get(year) ?? {
        pre: { sum: 0, months: 0 },
        monsoon: { sum: 0, months: 0 },
        post: { sum: 0, months: 0 },
      };
    const season = month >= 1 && month <= 5 ? bucket.pre : month >= 6 && month <= 9 ? bucket.monsoon : bucket.post;
    season.sum += point.mm;
    season.months += 1;
    byYear.set(year, bucket);
  }

  return [...byYear.entries()]
    .map(([year, bucket]) => {
      const preMm = bucket.pre.months > 0 ? roundTo(bucket.pre.sum, 1) : null;
      const monsoonMm = bucket.monsoon.months > 0 ? roundTo(bucket.monsoon.sum, 1) : null;
      const postMm = bucket.post.months > 0 ? roundTo(bucket.post.sum, 1) : null;
      const totalMm = (preMm ?? 0) + (monsoonMm ?? 0) + (postMm ?? 0);
      const share = (value: number | null) =>
        value === null || totalMm <= 0 ? null : roundTo((value / totalMm) * 100, 1);
      return {
        year,
        preMm,
        monsoonMm,
        postMm,
        totalMm: totalMm > 0 ? roundTo(totalMm, 1) : null,
        prePct: share(preMm),
        monsoonPct: share(monsoonMm),
        postPct: share(postMm),
      };
    })
    .sort((a, b) => a.year - b.year);
}

export interface MonthlyClimatologyRow {
  month: number;
  label: string;
  avgMm: number | null;
  years: number;
}

export function computeMonthlyClimatology(monthlyPoints: MonthlyRainfallPoint[]): MonthlyClimatologyRow[] {
  const buckets = new Map<number, number[]>();
  for (const point of monthlyPoints) {
    const month = Number(point.date.slice(5, 7));
    const values = buckets.get(month) ?? [];
    values.push(point.mm);
    buckets.set(month, values);
  }
  return MONTH_LONG.map((label, index) => {
    const values = buckets.get(index + 1) ?? [];
    return {
      month: index + 1,
      label,
      avgMm: values.length > 0 ? roundTo(mean(values) ?? 0, 1) : null,
      years: values.length,
    };
  });
}

export interface RainfallSummary {
  entryCount: number;
  dailyCount: number;
  monthlyCount: number;
  annualCount: number;
  rainDayCount: number;
  totalUsedMm: number;
  totalMonthlyMm: number;
  startDate: string | null;
  endDate: string | null;
  years: number[];
  warnings: string[];
}

export interface RainfallAnalysis {
  monthly: MonthlyRainfallPoint[];
  annual: AnnualRainfallRow[];
  seasonal: SeasonalRainfallRow[];
  climatology: MonthlyClimatologyRow[];
  summary: RainfallSummary;
  warnings: string[];
}

export function computeRainfallAnalysis(dataset: RainfallDataset): RainfallAnalysis {
  const monthlyResult = computeMonthlyRainfall(dataset);
  const annualResult = computeAnnualRainfall(dataset, monthlyResult.points);
  const seasonal = computeSeasonalRainfall(monthlyResult.points);
  const climatology = computeMonthlyClimatology(monthlyResult.points);
  const warnings = [...new Set([...monthlyResult.warnings, ...annualResult.warnings])];

  const dailyDates = new Set<string>();
  for (const entry of dataset.entries) {
    if (entry.resolution === 'daily' && entry.amountMm > 0) dailyDates.add(entry.date);
  }

  const totalUsedMm = annualResult.rows.reduce(
    (sum, row) => sum + (row.usedMm !== null ? row.usedMm : 0),
    0
  );
  const totalMonthlyMm = monthlyResult.points.reduce((sum, point) => sum + point.mm, 0);
  const years = annualResult.rows.map((row) => row.year);
  const startDate =
    monthlyResult.points[0]?.date ?? (years.length > 0 ? `${years[0]}-01-01` : null);
  const endDate =
    monthlyResult.points[monthlyResult.points.length - 1]?.date ??
    (years.length > 0 ? `${years[years.length - 1]}-12-01` : null);

  return {
    monthly: monthlyResult.points,
    annual: annualResult.rows,
    seasonal,
    climatology,
    warnings,
    summary: {
      entryCount: dataset.entries.length,
      dailyCount: dataset.entries.filter((entry) => entry.resolution === 'daily').length,
      monthlyCount: dataset.entries.filter((entry) => entry.resolution === 'monthly').length,
      annualCount: dataset.entries.filter((entry) => entry.resolution === 'annual').length,
      rainDayCount: dailyDates.size,
      totalUsedMm: roundTo(totalUsedMm, 1),
      totalMonthlyMm: roundTo(totalMonthlyMm, 1),
      startDate,
      endDate,
      years,
      warnings,
    },
  };
}

function shiftMonthKey(key: string, offset: number): string {
  const year = Number(key.slice(0, 4));
  const month = Number(key.slice(5, 7));
  const total = year * 12 + (month - 1) + offset;
  const shiftedYear = Math.floor(total / 12);
  const shiftedMonth = ((total % 12) + 12) % 12;
  return `${shiftedYear}-${pad2(shiftedMonth + 1)}`;
}

interface PairedRainfall {
  date: string;
  rainfall: number;
  waterValue: number;
  anomaly: number;
}

function collectPairs(
  monthlyPoints: MonthlyRainfallPoint[],
  well: MonitoringWellSeries,
  lag: number
): PairedRainfall[] {
  const rainMap = new Map(monthlyPoints.map((point) => [monthKey(point.date), point.mm]));
  const wellMonthly = monthlySeries(well);
  const waterValues = wellMonthly.map((point) => waterTableValue(well.measurementKind, point.value));
  const average = mean(waterValues);
  if (average === null) return [];

  const pairs: PairedRainfall[] = [];
  for (const point of wellMonthly) {
    const rainfall = rainMap.get(shiftMonthKey(monthKey(point.date), -lag));
    if (rainfall === undefined) continue;
    const waterValue = waterTableValue(well.measurementKind, point.value);
    pairs.push({
      date: point.date,
      rainfall,
      waterValue,
      anomaly: waterValue - average,
    });
  }
  return pairs;
}

export interface LagRainfallAnalysis {
  lag: number;
  r: number | null;
  pairCount: number;
}

export interface RainfallResponse {
  medianRainfallMm: number | null;
  wetCount: number;
  dryCount: number;
  wetAvgAnomaly: number | null;
  dryAvgAnomaly: number | null;
  difference: number | null;
}

export interface WellRainfallAnalysis {
  well: MonitoringWellSeries;
  lags: LagRainfallAnalysis[];
  bestLag: number | null;
  bestR: number | null;
  bestPairCount: number;
  responses: Record<number, RainfallResponse>;
  wellMonthlyCount: number;
}

function computeResponse(pairs: PairedRainfall[]): RainfallResponse | null {
  const threshold = median(pairs.map((pair) => pair.rainfall));
  if (threshold === null) return null;
  const wet = pairs.filter((pair) => pair.rainfall > threshold);
  const dry = pairs.filter((pair) => pair.rainfall <= threshold);
  if (wet.length < 3 || dry.length < 3) return null;
  const wetAvgAnomaly = mean(wet.map((pair) => pair.anomaly));
  const dryAvgAnomaly = mean(dry.map((pair) => pair.anomaly));
  return {
    medianRainfallMm: roundTo(threshold, 1),
    wetCount: wet.length,
    dryCount: dry.length,
    wetAvgAnomaly,
    dryAvgAnomaly,
    difference:
      wetAvgAnomaly !== null && dryAvgAnomaly !== null ? wetAvgAnomaly - dryAvgAnomaly : null,
  };
}

export function computeWellRainfallAnalysis(
  monthlyPoints: MonthlyRainfallPoint[],
  well: MonitoringWellSeries,
  maxLag: number
): WellRainfallAnalysis {
  const safeMaxLag = Math.max(0, Math.min(12, Math.round(maxLag)));
  const lags: LagRainfallAnalysis[] = [];
  const responses: Record<number, RainfallResponse> = {};

  for (let lag = 0; lag <= safeMaxLag; lag += 1) {
    const pairs = collectPairs(monthlyPoints, well, lag);
    lags.push({
      lag,
      r: pearson(
        pairs.map((pair) => pair.rainfall),
        pairs.map((pair) => pair.waterValue)
      ),
      pairCount: pairs.length,
    });
    const response = computeResponse(pairs);
    if (response) responses[lag] = response;
  }

  let bestLag: number | null = null;
  let bestR: number | null = null;
  let bestPairCount = 0;
  for (const item of lags) {
    if (item.r === null || item.pairCount < 3) continue;
    if (bestR === null || Math.abs(item.r) > Math.abs(bestR)) {
      bestLag = item.lag;
      bestR = item.r;
      bestPairCount = item.pairCount;
    }
  }

  return {
    well,
    lags,
    bestLag,
    bestR,
    bestPairCount,
    responses,
    wellMonthlyCount: monthlySeries(well).length,
  };
}

export function computeWellRainfallScatter(
  monthlyPoints: MonthlyRainfallPoint[],
  well: MonitoringWellSeries,
  lag: number
): RainfallScatterPoint[] {
  return collectPairs(monthlyPoints, well, lag).map((pair) => ({
    date: pair.date,
    rainfall: pair.rainfall,
    anomaly: pair.anomaly,
  }));
}

const DATE_SPEC: ColumnSpec = {
  include: [
    'date',
    'period',
    'month',
    'year',
    'time',
    'day',
    'datetime',
    'reading_date',
    'rainfall_date',
    'observation_date',
    'measured_on',
    'month_year',
    'year_month',
    'date_period',
  ],
  exclude: ['normal', 'departure', 'anomaly', 'category', 'percent', 'index', 'deficit', 'surplus'],
};

const RAINFALL_SPEC: ColumnSpec = {
  include: [
    'rainfall',
    'rain',
    'precipitation',
    'precip',
    'rainfall_mm',
    'rain_mm',
    'precipitation_mm',
    'precip_mm',
    'actual',
    'amount',
    'amount_mm',
    'total_rainfall',
    'rainfall_amount',
    'rainfall_total',
    'monthly_rainfall',
    'annual_rainfall',
    'mm',
    'depth',
  ],
  exclude: [
    'normal',
    'departure',
    'anomaly',
    'percent',
    'percentage',
    'category',
    'index',
    'deficit',
    'surplus',
    'average',
    'avg',
    'mean',
    'median',
    'maximum',
    'max',
    'minimum',
    'min',
    'sd',
    'std',
    'cv',
    'days',
    'count',
    'number',
  ],
  bonus: ['mm', 'actual'],
};

const RESOLUTION_SPEC: ColumnSpec = {
  include: [
    'resolution',
    'period_type',
    'periodtype',
    'frequency',
    'interval',
    'scale',
    'type',
    'resolution_type',
    'granularity',
    'time_step',
    'timestep',
  ],
};

function parseResolutionText(value: unknown): RainfallResolution | null {
  const text = String(value ?? '')
    .trim()
    .toLowerCase();
  if (!text) return null;
  if (/(daily|\bday\b|\bdy\b)/.test(text)) return 'daily';
  if (/(monthly|month|\bmon\b)/.test(text)) return 'monthly';
  if (/(annual|annually|yearly|year|\byr\b|\byearly\b)/.test(text)) return 'annual';
  return null;
}

function inferResolution(
  rawDate: unknown,
  rawResolution: unknown,
  dateHeader: string
): RainfallResolution {
  const explicit = parseResolutionText(rawResolution);
  if (explicit) return explicit;

  const headerHint = parseResolutionText(dateHeader);
  if (headerHint) return headerHint;

  if (typeof rawDate === 'number' && isFinite(rawDate)) {
    if (Number.isInteger(rawDate) && rawDate >= 1900 && rawDate <= 2100) return 'annual';
    if (Number.isInteger(rawDate) && rawDate >= 190001 && rawDate <= 210012) return 'monthly';
    return 'daily';
  }

  if (rawDate instanceof Date) return 'daily';

  const text = String(rawDate ?? '').trim();
  if (/^\d{4}$/.test(text)) return 'annual';
  if (/^\d{6}$/.test(text)) {
    const month = Number(text.slice(4, 6));
    if (month >= 1 && month <= 12) return 'monthly';
  }
  if (/^\d{4}[-/.]\d{1,2}$/.test(text)) return 'monthly';
  if (/^[A-Za-z]{3,9}[\s,.'-]+\d{2,4}$/.test(text)) return 'monthly';
  return 'daily';
}

function parseRainfallDate(
  value: unknown,
  resolution: RainfallResolution,
  state: DateParseState
): string | null {
  if (resolution === 'annual') {
    if (typeof value === 'number' && Number.isInteger(value) && value >= 1900 && value <= 2100) {
      return `${value}-01-01`;
    }
    const text = String(value ?? '').trim();
    if (/^\d{4}$/.test(text)) return `${text}-01-01`;
    const parsed = parseMonitoringDate(value, state);
    return parsed ? `${parsed.slice(0, 4)}-01-01` : null;
  }

  if (resolution === 'monthly') {
    if (typeof value === 'number' && Number.isInteger(value) && value >= 190001 && value <= 210012) {
      const year = Math.floor(value / 100);
      const month = value % 100;
      if (month >= 1 && month <= 12) return `${year}-${pad2(month)}-01`;
    }
    const text = String(value ?? '').trim();
    const compact = text.match(/^(\d{4})(\d{2})$/);
    if (compact) {
      const year = Number(compact[1]);
      const month = Number(compact[2]);
      if (month >= 1 && month <= 12) return `${year}-${pad2(month)}-01`;
    }
    const parsed = parseMonitoringDate(value, state);
    return parsed ? `${parsed.slice(0, 7)}-01` : null;
  }

  return parseMonitoringDate(value, state);
}

export interface ParsedRainfallResult {
  entries: RainfallEntry[];
  errors: string[];
  suggestedName: string;
}

interface RainfallColumns {
  headerRowIndex: number;
  dateCol: number;
  rainfallCol: number;
  resolutionCol: number;
  dateHeader: string;
  rainfallHeader: string;
}

const HEADER_SCAN_LIMIT = 40;

interface ColumnPair {
  date: ColumnMatch;
  value: ColumnMatch;
  score: number;
}

function pairColumns(dateMatches: ColumnMatch[], valueMatches: ColumnMatch[]): ColumnPair[] {
  const pairs: ColumnPair[] = [];
  for (const date of dateMatches.slice(0, 6)) {
    for (const value of valueMatches.slice(0, 6)) {
      if (date.index === value.index) continue;
      const shared = date.tokens.filter((token) => value.tokens.includes(token));
      const resolutionHint = parseResolutionText(`${date.header} ${value.header}`);
      let score = date.score + value.score;
      if (resolutionHint) score += 40;
      if (value.tokens.some((token) => ['rainfall', 'rain', 'precipitation', 'precip'].includes(token))) {
        score += 15;
      }
      if (value.tokens.includes('mm')) score += 10;
      if (shared.includes('cumulative')) score -= 5;
      pairs.push({ date, value, score });
    }
  }
  return pairs.sort((a, b) => b.score - a.score);
}

function findRainfallColumns(rows: unknown[][]): RainfallColumns | null {
  for (let i = 0; i < Math.min(rows.length, HEADER_SCAN_LIMIT); i += 1) {
    const headers = (rows[i] ?? []).map((cell) => String(cell ?? ''));
    const dateMatches = rankColumns(headers, DATE_SPEC);
    const valueMatches = rankColumns(headers, RAINFALL_SPEC);
    if (dateMatches.length === 0 || valueMatches.length === 0) continue;

    const best = pairColumns(dateMatches, valueMatches)[0];
    if (!best) continue;
    const resolutionCol = findBestColumn(headers, RESOLUTION_SPEC);

    return {
      headerRowIndex: i,
      dateCol: best.date.index,
      rainfallCol: best.value.index,
      resolutionCol: resolutionCol?.index ?? -1,
      dateHeader: best.date.header,
      rainfallHeader: best.value.header,
    };
  }
  return null;
}

function describeDetectedHeaders(sheets: { rows: unknown[][] }[]): string {
  for (const sheet of sheets) {
    const row = sheet.rows.find((cells) => cells.some((cell) => String(cell ?? '').trim() !== ''));
    if (!row) continue;
    const labels = row
      .map((cell) => String(cell ?? '').trim())
      .filter((cell) => cell !== '')
      .slice(0, 8);
    if (labels.length > 0) {
      return ` Detected: ${labels.map((label) => `"${label}"`).join(', ')}.`;
    }
  }
  return '';
}

export async function parseRainfallFile(file: File): Promise<ParsedRainfallResult> {
  const errors: string[] = [];
  const suggestedName =
    file.name
      .replace(/\.[^.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .trim() || 'Rainfall Dataset';
  const { sheets, error } = await readTabularSheets(file);
  if (error) {
    return { entries: [], errors: [error], suggestedName };
  }

  let rows: unknown[][] = [];
  let columns: RainfallColumns | null = null;
  for (const sheet of sheets) {
    if (sheet.rows.length < 2) continue;
    const found = findRainfallColumns(sheet.rows);
    if (found) {
      rows = sheet.rows;
      columns = found;
      break;
    }
    if (rows.length === 0) rows = sheet.rows;
  }

  if (!columns) {
    return {
      entries: [],
      errors: [
        `Could not find date and rainfall columns. Expected headers such as "Date / Period" and "Rainfall (mm)".${describeDetectedHeaders(sheets)}`,
      ],
      suggestedName,
    };
  }

  if (rows.length < 2) {
    return {
      entries: [],
      errors: ['The sheet must contain a header row and at least one rainfall row.'],
      suggestedName,
    };
  }

  const { headerRowIndex, dateCol, rainfallCol, resolutionCol, dateHeader, rainfallHeader } = columns;
  const dateState: DateParseState = {
    lastYear: new Date().getFullYear(),
    lastMonth: 0,
  };
  const resolutionHint = `${dateHeader} ${rainfallHeader}`;
  const entries: RainfallEntry[] = [];

  for (let i = headerRowIndex + 1; i < rows.length; i += 1) {
    const cells = rows[i] ?? [];
    const rowLabel = `Row ${i + 1}`;
    const rawDate = cells[dateCol];
    const rawRainfall = cells[rainfallCol];
    const rawResolution = resolutionCol >= 0 ? cells[resolutionCol] : '';

    if (String(rawDate ?? '').trim() === '' && String(rawRainfall ?? '').trim() === '') continue;
    if (/^(total|grand total|grand_total|sum|average|avg)$/i.test(String(rawDate ?? '').trim())) {
      continue;
    }

    const resolution = inferResolution(rawDate, rawResolution, resolutionHint);
    const date = parseRainfallDate(rawDate, resolution, dateState);
    if (!date) {
      errors.push(`${rowLabel}: invalid or missing date "${String(rawDate ?? '')}".`);
      continue;
    }

    const amountMm = parseNumber(rawRainfall);
    if (!isFinite(amountMm)) {
      errors.push(`${rowLabel}: invalid rainfall amount "${String(rawRainfall ?? '')}".`);
      continue;
    }
    if (amountMm < 0) {
      errors.push(`${rowLabel}: rainfall cannot be negative.`);
      continue;
    }

    entries.push({
      id: newRainfallId(),
      date,
      amountMm: roundTo(amountMm, 1),
      resolution,
    });
  }

  entries.sort((a, b) => a.date.localeCompare(b.date) || a.resolution.localeCompare(b.resolution));

  if (entries.length === 0 && errors.length === 0) {
    errors.push('No valid rainfall rows were found in the sheet.');
  }

  return { entries, errors, suggestedName };
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'rainfall-analysis'
  );
}

function setColumnWidths(sheet: Record<string, unknown>, widths: number[]): void {
  sheet['!cols'] = widths.map((width) => ({ wch: width }));
}

export async function downloadRainfallTemplate(format: ExportFormat = 'xlsx'): Promise<void> {
  const XLSX = await import('xlsx');
  const workbook = XLSX.utils.book_new();

  const headers = ['Resolution', 'Date / Period', 'Rainfall (mm)'];
  const sampleRows = [
    ['daily', '2024-06-01', 12.5],
    ['daily', '2024-06-02', 0],
    ['monthly', '2024-06-01', 148.2],
    ['monthly', '2024-07-01', 234.0],
    ['annual', '2024-01-01', 1010.4],
  ];
  const rainfallSheet = XLSX.utils.aoa_to_sheet([headers, ...sampleRows]);
  setColumnWidths(rainfallSheet, [16, 20, 18]);
  XLSX.utils.book_append_sheet(workbook, rainfallSheet, 'Rainfall');

  const instructionRows = [
    ['Column', 'Required', 'Description'],
    ['Resolution', 'Optional', 'daily, monthly, or annual. Inferred from the date column and values when blank.'],
    [
      'Date / Period',
      'Required',
      'Daily: YYYY-MM-DD or an Excel date. Monthly: YYYY-MM, YYYYMM, or Month YYYY. Annual: YYYY.',
    ],
    ['Rainfall (mm)', 'Required', 'Rainfall amount in millimetres for the stated period.'],
    ['', '', ''],
    ['How entries combine', '', ''],
    [
      'Daily records',
      '',
      'Daily rainfall is summed into monthly totals. Multiple entries on the same date are added together.',
    ],
    [
      'Monthly totals',
      '',
      'A monthly total is used only when no daily records exist for that month. Daily records take precedence on overlap.',
    ],
    [
      'Annual totals',
      '',
      'Reported annual totals are shown beside monthly-derived totals but are used only when no monthly data exists for that year.',
    ],
    ['', '', ''],
    [
      'Interpretation caution',
      '',
      'Rainfall and water-level correlation is a statistical association. It does not quantify recharge attribution or recharge volume.',
    ],
  ];
  const instructionSheet = XLSX.utils.aoa_to_sheet(instructionRows);
  setColumnWidths(instructionSheet, [26, 12, 96]);
  XLSX.utils.book_append_sheet(workbook, instructionSheet, 'Instructions');

  saveWorkbook(XLSX, workbook, 'rainfall-data-template', format);
}

function resolutionLabel(value: RainfallResolution): string {
  return value === 'daily' ? 'Daily' : value === 'monthly' ? 'Monthly' : 'Annual';
}

export async function exportRainfallAnalysis(
  dataset: RainfallDataset,
  monitoring: MonitoringDataset | null,
  maxLag: number,
  format: ExportFormat = 'xlsx'
): Promise<void> {
  const XLSX = await import('xlsx');
  const workbook = XLSX.utils.book_new();
  const analysis = computeRainfallAnalysis(dataset);

  const entryHeaders = ['Resolution', 'Date', 'Rainfall (mm)'];
  const entryRows = [...dataset.entries]
    .sort((a, b) => a.date.localeCompare(b.date) || a.resolution.localeCompare(b.resolution))
    .map((entry) => [resolutionLabel(entry.resolution), entry.date, entry.amountMm]);
  const entriesSheet = XLSX.utils.aoa_to_sheet([entryHeaders, ...entryRows]);
  setColumnWidths(entriesSheet, [14, 16, 16]);
  XLSX.utils.book_append_sheet(workbook, entriesSheet, 'Rainfall Entries');

  const monthlyHeaders = ['Month', 'Rainfall (mm)', 'Source', 'Wet days'];
  const monthlyRows = analysis.monthly.map((point) => [
    point.date,
    point.mm,
    point.source === 'daily' ? 'Daily records' : 'Monthly total',
    point.rainDays,
  ]);
  const monthlySheet = XLSX.utils.aoa_to_sheet([monthlyHeaders, ...monthlyRows]);
  setColumnWidths(monthlySheet, [14, 16, 18, 12]);
  XLSX.utils.book_append_sheet(workbook, monthlySheet, 'Monthly Rainfall');

  const annualHeaders = [
    'Year',
    'Monthly-derived (mm)',
    'Reported annual (mm)',
    'Used total (mm)',
    'Difference (mm)',
    'Months with data',
    'Wet days',
    'Source',
  ];
  const annualRows = analysis.annual.map((row) => [
    row.year,
    row.monthlyDerivedMm ?? '',
    row.reportedAnnualMm ?? '',
    row.usedMm ?? '',
    row.differenceMm ?? '',
    row.monthsWithData,
    row.rainDays,
    row.source,
  ]);
  const annualSheet = XLSX.utils.aoa_to_sheet([annualHeaders, ...annualRows]);
  setColumnWidths(annualSheet, [8, 22, 22, 18, 16, 18, 12, 14]);
  XLSX.utils.book_append_sheet(workbook, annualSheet, 'Annual Totals');

  const seasonalHeaders = [
    'Year',
    'Pre-monsoon (mm)',
    'Monsoon (mm)',
    'Post-monsoon (mm)',
    'Total (mm)',
    'Pre-monsoon %',
    'Monsoon %',
    'Post-monsoon %',
  ];
  const seasonalRows = analysis.seasonal.map((row) => [
    row.year,
    row.preMm ?? '',
    row.monsoonMm ?? '',
    row.postMm ?? '',
    row.totalMm ?? '',
    row.prePct ?? '',
    row.monsoonPct ?? '',
    row.postPct ?? '',
  ]);
  const seasonalSheet = XLSX.utils.aoa_to_sheet([seasonalHeaders, ...seasonalRows]);
  setColumnWidths(seasonalSheet, [8, 20, 16, 20, 14, 16, 14, 18]);
  XLSX.utils.book_append_sheet(workbook, seasonalSheet, 'Seasonal Rainfall');

  const climatologyHeaders = ['Month', 'Average rainfall (mm)', 'Years with data'];
  const climatologyRows = analysis.climatology.map((row) => [
    row.label,
    row.avgMm ?? '',
    row.years,
  ]);
  const climatologySheet = XLSX.utils.aoa_to_sheet([climatologyHeaders, ...climatologyRows]);
  setColumnWidths(climatologySheet, [16, 22, 16]);
  XLSX.utils.book_append_sheet(workbook, climatologySheet, 'Monthly Climatology');

  const wells = monitoring?.wells ?? [];
  const analyses = wells.map((well) => computeWellRainfallAnalysis(analysis.monthly, well, maxLag));

  const correlationHeaders = [
    'Well',
    'Measurement type',
    'Best lag (months)',
    'Best r',
    'Pairs at best lag',
    'Lag-0 r',
    'Max lag analysed',
  ];
  const correlationRows = analyses.map((item) => [
    item.well.name,
    item.well.measurementKind === 'depth_bgl' ? 'Depth BGL' : 'Elevation',
    item.bestLag ?? '',
    item.bestR !== null ? Number(item.bestR.toFixed(3)) : '',
    item.bestPairCount,
    item.lags.find((lag) => lag.lag === 0)?.r ?? '',
    maxLag,
  ]);
  const correlationSheet = XLSX.utils.aoa_to_sheet([correlationHeaders, ...correlationRows]);
  setColumnWidths(correlationSheet, [24, 18, 18, 12, 18, 12, 18]);
  XLSX.utils.book_append_sheet(workbook, correlationSheet, 'Groundwater Correlation');

  const lagHeaders = ['Well', 'Lag (months)', 'Pearson r', 'Pairs'];
  const lagRows = analyses.flatMap((item) =>
    item.lags.map((lag) => [
      item.well.name,
      lag.lag,
      lag.r !== null ? Number(lag.r.toFixed(3)) : '',
      lag.pairCount,
    ])
  );
  const lagSheet = XLSX.utils.aoa_to_sheet([lagHeaders, ...lagRows]);
  setColumnWidths(lagSheet, [24, 14, 12, 10]);
  XLSX.utils.book_append_sheet(workbook, lagSheet, 'Lag Details');

  const responseHeaders = [
    'Well',
    'Lag (months)',
    'Wet avg anomaly (m)',
    'Dry avg anomaly (m)',
    'Difference (m)',
    'Wet months',
    'Dry months',
    'Median rainfall (mm)',
  ];
  const responseRows = analyses.flatMap((item) =>
    item.lags
      .filter((lag) => item.responses[lag.lag] !== undefined)
      .map((lag) => {
        const response = item.responses[lag.lag];
        return [
          item.well.name,
          lag.lag,
          response.wetAvgAnomaly !== null ? Number(response.wetAvgAnomaly.toFixed(3)) : '',
          response.dryAvgAnomaly !== null ? Number(response.dryAvgAnomaly.toFixed(3)) : '',
          response.difference !== null ? Number(response.difference.toFixed(3)) : '',
          response.wetCount,
          response.dryCount,
          response.medianRainfallMm ?? '',
        ];
      })
  );
  const responseSheet = XLSX.utils.aoa_to_sheet([responseHeaders, ...responseRows]);
  setColumnWidths(responseSheet, [24, 14, 20, 20, 16, 12, 12, 20]);
  XLSX.utils.book_append_sheet(workbook, responseSheet, 'Response Comparison');

  const notesRows = [
    ['Rainfall dataset', dataset.name],
    ['Generated', new Date().toISOString()],
    ['Entries', analysis.summary.entryCount],
    ['Daily entries', analysis.summary.dailyCount],
    ['Monthly entries', analysis.summary.monthlyCount],
    ['Annual entries', analysis.summary.annualCount],
    ['Wet days (daily records)', analysis.summary.rainDayCount],
    ['Total rainfall used (mm)', analysis.summary.totalUsedMm],
    ['Monthly rainfall recorded (mm)', analysis.summary.totalMonthlyMm],
    ['Period', `${analysis.summary.startDate ?? '—'} to ${analysis.summary.endDate ?? '—'}`],
    ['', ''],
    ['Important caveat', ''],
    [
      'Correlation is not recharge',
      'Rainfall and water-table correlation is a statistical association. It does not establish causation, recharge attribution, or recharge volume.',
    ],
    [
      'Entry precedence',
      'Daily records are summed into months. Monthly totals are used only where no daily records exist. Reported annual totals are used only where no monthly data exist for that year.',
    ],
    [
      'Water-table anomaly',
      'The response comparison uses water-table values relative to the mean of each well. Positive anomalies indicate a higher water table.',
    ],
  ];
  const notesSheet = XLSX.utils.aoa_to_sheet(notesRows);
  setColumnWidths(notesSheet, [32, 110]);
  XLSX.utils.book_append_sheet(workbook, notesSheet, 'Notes');

  saveWorkbook(XLSX, workbook, `${slugify(dataset.name)}-rainfall-analysis`, format);
}
