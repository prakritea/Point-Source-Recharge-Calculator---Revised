import type { MeasurementSeason } from '../types';
import { type ColumnSpec, findBestColumn } from './columns';

export interface ParsedWellRow {
  wellName: string;
  lat: number;
  lng: number;
  date: string;
  waterLevel: number;
  season: MeasurementSeason;
}

export interface CsvParseResult {
  rows: ParsedWellRow[];
  errors: string[];
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (inQuotes) {
      if (char === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      cells.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  cells.push(current.trim());
  return cells;
}

function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[\s-]+/g, '_').replace(/[^a-z0-9_]/g, '');
}

const COLUMN_SPECS: Record<string, ColumnSpec> = {
  wellName: {
    include: ['well_name', 'well', 'wellname', 'name', 'observation_well', 'well_id', 'site', 'site_name'],
    exclude: ['date', 'water', 'level'],
  },
  lat: { include: ['latitude', 'lat', 'y'] },
  lng: { include: ['longitude', 'lng', 'lon', 'long', 'x'] },
  date: {
    include: ['date', 'measurement_date', 'measured_on', 'reading_date', 'sampled_on', 'sample_date'],
    exclude: ['water', 'level', 'rainfall'],
  },
  waterLevel: {
    include: [
      'water_level',
      'water_level_m',
      'water_level_mbgl',
      'waterlevel',
      'groundwater_level',
      'level',
      'depth',
      'depth_to_water',
      'gwl',
      'm_bgl',
      'mbgl',
    ],
    exclude: ['rainfall', 'rain', 'precip', 'date'],
  },
  season: { include: ['season', 'period', 'measurement_season', 'monsoon_season'] },
};

function findColumn(headers: string[], field: string): number {
  const spec = COLUMN_SPECS[field];
  return spec ? (findBestColumn(headers, spec)?.index ?? -1) : -1;
}

export function normalizeSeason(value: string, date: string): MeasurementSeason {
  const raw = value.trim().toLowerCase();
  if (raw.startsWith('pre')) return 'pre';
  if (raw.startsWith('post')) return 'post';
  if (raw.startsWith('monsoon')) return 'post';
  if (raw === 'other' || raw === '') {
    if (raw === 'other') return 'other';
    const month = Number(date.slice(5, 7));
    if (isFinite(month) && month >= 1 && month <= 12) {
      return month <= 5 ? 'pre' : 'post';
    }
    return 'other';
  }
  return 'other';
}

function normalizeDate(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return new Date().toISOString().slice(0, 10);
  const parsed = new Date(trimmed);
  if (!isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return trimmed;
}

export function parseGroundwaterCsv(text: string): CsvParseResult {
  const errors: string[] = [];
  const rows: ParsedWellRow[] = [];
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length < 2) {
    return { rows, errors: ['CSV must contain a header row and at least one data row.'] };
  }

  const headers = splitCsvLine(lines[0]).map(normalizeHeader);
  const wellCol = findColumn(headers, 'wellName');
  const latCol = findColumn(headers, 'lat');
  const lngCol = findColumn(headers, 'lng');
  const dateCol = findColumn(headers, 'date');
  const levelCol = findColumn(headers, 'waterLevel');
  const seasonCol = findColumn(headers, 'season');

  const missing: string[] = [];
  if (latCol === -1) missing.push('latitude');
  if (lngCol === -1) missing.push('longitude');
  if (levelCol === -1) missing.push('water level');
  if (missing.length > 0) {
    return {
      rows,
      errors: [`Missing required column(s): ${missing.join(', ')}. Expected headers like latitude, longitude, water_level.`],
    };
  }

  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i]);
    const lat = Number(cells[latCol]);
    const lng = Number(cells[lngCol]);
    const waterLevel = Number(cells[levelCol]);
    const date = dateCol >= 0 ? normalizeDate(cells[dateCol] ?? '') : new Date().toISOString().slice(0, 10);
    const rawSeason = seasonCol >= 0 ? cells[seasonCol] ?? '' : '';
    const wellName = wellCol >= 0 && cells[wellCol] ? cells[wellCol] : `Monitoring Well ${i}`;

    if (!isFinite(lat) || lat < -90 || lat > 90) {
      errors.push(`Row ${i + 1}: invalid latitude "${cells[latCol] ?? ''}".`);
      continue;
    }
    if (!isFinite(lng) || lng < -180 || lng > 180) {
      errors.push(`Row ${i + 1}: invalid longitude "${cells[lngCol] ?? ''}".`);
      continue;
    }
    if (!isFinite(waterLevel)) {
      errors.push(`Row ${i + 1}: invalid water level "${cells[levelCol] ?? ''}".`);
      continue;
    }

    rows.push({
      wellName,
      lat,
      lng,
      date,
      waterLevel,
      season: normalizeSeason(rawSeason, date),
    });
  }

  return { rows, errors };
}
