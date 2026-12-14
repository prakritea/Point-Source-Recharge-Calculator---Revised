import type {
  CrsProvenance,
  GeoPolygon,
  ProjectStructure,
  StructureCategory,
  StructureCategoryId,
  StructureProject,
} from '../types';
import { STRUCTURE_CATEGORIES } from '../types';
import {
  parseGeoPolygonInput,
  polygonAreaM2,
  polygonIntersectionAreaM2,
} from './geo';
import { readTabularRows, saveWorkbook, type ExportFormat } from './tabular';
import { type ColumnSpec, findBestColumn } from './columns';

const STORAGE_KEY = 'gw-recharge-project-v1';

export function newProjectId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function structureTotal(structure: ProjectStructure): number {
  const count = Number.isFinite(structure.count) ? Math.max(0, structure.count) : 0;
  const recharge = Number.isFinite(structure.rechargePerStructure)
    ? Math.max(0, structure.rechargePerStructure)
    : 0;
  return count * recharge;
}

export interface StructureBreakdown {
  structure: ProjectStructure;
  total: number;
  percent: number;
}

export interface CategoryBreakdown {
  category: StructureCategory;
  entries: number;
  count: number;
  total: number;
  percent: number;
  averagePerStructure: number;
}

export interface StructureGeometryInfo {
  id: string;
  name: string;
  areaM2: number | null;
}

export interface StructureOverlap {
  structureAId: string;
  structureAName: string;
  structureBId: string;
  structureBName: string;
  overlapAreaM2: number;
}

export interface ProjectSummary {
  totalRecharge: number;
  totalStructures: number;
  totalEntries: number;
  litres: number;
  millionLitres: number;
  structures: StructureBreakdown[];
  categories: CategoryBreakdown[];
  maxStructureTotal: number;
  maxCategoryTotal: number;
  warnings: string[];
  structuresWithGeometry: number;
  unmappedStructures: number;
  combinedMappedAreaM2: number;
  overlappingAreaM2: number;
  potentialDoubleCountAreaM2: number;
  geometry: StructureGeometryInfo[];
  overlaps: StructureOverlap[];
  overlapDetected: boolean;
}

export function computeProjectSummary(structures: ProjectStructure[]): ProjectSummary {
  const safeStructures = structures.map((structure) => ({
    ...structure,
    count: Number.isFinite(structure.count) ? Math.max(0, structure.count) : 0,
    rechargePerStructure: Number.isFinite(structure.rechargePerStructure)
      ? Math.max(0, structure.rechargePerStructure)
      : 0,
  }));

  const totalRecharge = safeStructures.reduce((sum, structure) => sum + structureTotal(structure), 0);
  const totalStructures = safeStructures.reduce((sum, structure) => sum + structure.count, 0);

  const structureBreakdown: StructureBreakdown[] = safeStructures.map((structure) => {
    const total = structureTotal(structure);
    return {
      structure,
      total,
      percent: totalRecharge > 0 ? (total / totalRecharge) * 100 : 0,
    };
  });

  const categoryMap = new Map<StructureCategoryId, CategoryBreakdown>();
  for (const category of STRUCTURE_CATEGORIES) {
    categoryMap.set(category.id, {
      category,
      entries: 0,
      count: 0,
      total: 0,
      percent: 0,
      averagePerStructure: 0,
    });
  }

  for (const item of structureBreakdown) {
    const entry = categoryMap.get(item.structure.category) ?? categoryMap.get('other')!;
    entry.entries += 1;
    entry.count += item.structure.count;
    entry.total += item.total;
  }

  const categories = [...categoryMap.values()]
    .filter((entry) => entry.entries > 0)
    .map((entry) => ({
      ...entry,
      percent: totalRecharge > 0 ? (entry.total / totalRecharge) * 100 : 0,
      averagePerStructure: entry.count > 0 ? entry.total / entry.count : 0,
    }))
    .sort((a, b) => b.total - a.total);

  const warnings: string[] = [];
  const duplicateGroups = new Map<string, { name: string; entries: number; total: number }>();
  for (const structure of safeStructures) {
    if (structure.count <= 0) continue;
    const key = `${structure.category}|${structure.name.trim().toLowerCase()}`;
    const entry = duplicateGroups.get(key) ?? { name: structure.name, entries: 0, total: 0 };
    entry.entries += 1;
    entry.total += structureTotal(structure);
    duplicateGroups.set(key, entry);
    if (!Number.isInteger(structure.count)) {
      warnings.push(`"${structure.name}" has a fractional count (${structure.count}); confirm this is intentional.`);
    }
  }
  for (const group of duplicateGroups.values()) {
    if (group.entries > 1) {
      warnings.push(
        `"${group.name}" appears in ${group.entries} separate rows totalling ${group.total.toLocaleString(undefined, { maximumFractionDigits: 2 })} m³. Confirm these are distinct structures and that influence areas do not overlap; the project total remains provisional until this is resolved.`
      );
    }
  }

  const geometry: StructureGeometryInfo[] = safeStructures.map((structure) => ({
    id: structure.id,
    name: structure.name,
    areaM2: polygonAreaM2(structure.influencePolygon ?? null),
  }));
  const withGeometry = safeStructures
    .map((structure, index) => ({
      structure,
      polygon: structure.influencePolygon ?? null,
      areaM2: geometry[index].areaM2,
    }))
    .filter((entry) => entry.polygon && entry.areaM2 !== null && entry.areaM2 > 0);

  const overlaps: StructureOverlap[] = [];
  for (let i = 0; i < withGeometry.length; i += 1) {
    for (let j = i + 1; j < withGeometry.length; j += 1) {
      const a = withGeometry[i];
      const b = withGeometry[j];
      const overlapAreaM2 = polygonIntersectionAreaM2(a.polygon, b.polygon);
      if (overlapAreaM2 <= 0) continue;
      const smallerArea = Math.min(a.areaM2 ?? 0, b.areaM2 ?? 0);
      // Ignore sub-metre slivers; flag meaningful geometric overlap only.
      if (overlapAreaM2 < 1 || (smallerArea > 0 && overlapAreaM2 / smallerArea < 0.001)) continue;
      overlaps.push({
        structureAId: a.structure.id,
        structureAName: a.structure.name,
        structureBId: b.structure.id,
        structureBName: b.structure.name,
        overlapAreaM2,
      });
      warnings.push(
        `Influence areas for "${a.structure.name}" and "${b.structure.name}" overlap by approximately ${overlapAreaM2.toLocaleString(undefined, { maximumFractionDigits: 0 })} m². Volumes are not auto-adjusted; review overlap and double-counting before reporting.`
      );
    }
  }

  const combinedMappedAreaM2 = withGeometry.reduce((sum, entry) => sum + (entry.areaM2 ?? 0), 0);
  const overlappingAreaM2 = overlaps.reduce((sum, entry) => sum + entry.overlapAreaM2, 0);

  // Pairwise overlap sums can double count where three or more influence areas
  // coincide. Flag that instead of silently converting overlap into a volume.
  if (overlaps.length > 1) {
    warnings.push(
      'Multiple influence-area overlaps were detected. The summed overlap area is a screening indicator only; where three or more areas coincide the pairwise sum can exceed the true union, so do not convert it to a volume without an approved attribution method.'
    );
  }

  return {
    totalRecharge,
    totalStructures,
    totalEntries: structures.length,
    litres: totalRecharge * 1000,
    millionLitres: (totalRecharge * 1000) / 1_000_000,
    structures: structureBreakdown,
    categories,
    maxStructureTotal: structureBreakdown.reduce((max, item) => Math.max(max, item.total), 0),
    maxCategoryTotal: categories.reduce((max, item) => Math.max(max, item.total), 0),
    warnings,
    structuresWithGeometry: withGeometry.length,
    unmappedStructures: safeStructures.length - withGeometry.length,
    combinedMappedAreaM2,
    overlappingAreaM2,
    potentialDoubleCountAreaM2: overlappingAreaM2,
    geometry,
    overlaps,
    overlapDetected: overlaps.length > 0,
  };
}

export function createEmptyProject(): StructureProject {
  const now = new Date().toISOString();
  return {
    id: newProjectId(),
    name: 'Untitled Recharge Project',
    structures: [],
    crsProvenance: null,
    createdAt: now,
    updatedAt: now,
  };
}

export function createSampleProject(): StructureProject {
  const project = createEmptyProject();
  return {
    ...project,
    name: 'DEMONSTRATION PROJECT — not for reporting',
    structures: [
      {
        id: newProjectId(),
        name: 'Recharge shaft',
        category: 'recharge_shaft',
        count: 10,
        rechargePerStructure: 120,
      },
      {
        id: newProjectId(),
        name: 'Check dam',
        category: 'check_dam',
        count: 5,
        rechargePerStructure: 350,
      },
      {
        id: newProjectId(),
        name: 'Percolation tank',
        category: 'percolation_tank',
        count: 3,
        rechargePerStructure: 200,
      },
      {
        id: newProjectId(),
        name: 'Recharge pit',
        category: 'recharge_pit',
        count: 15,
        rechargePerStructure: 25,
      },
    ],
  };
}

function sanitizeStructure(value: unknown): ProjectStructure | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Partial<ProjectStructure>;
  const category = STRUCTURE_CATEGORIES.some((item) => item.id === raw.category)
    ? (raw.category as StructureCategoryId)
    : inferCategoryId(String(raw.category ?? raw.name ?? ''));
  const count = Number(raw.count);
  const rechargePerStructure = Number(raw.rechargePerStructure);
  if (!isFinite(count) || count <= 0 || !isFinite(rechargePerStructure) || rechargePerStructure < 0) {
    return null;
  }
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : newProjectId(),
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : categoryLabel(category),
    category,
    count,
    rechargePerStructure,
    influencePolygon: sanitizeInfluencePolygon(raw.influencePolygon),
    crsProvenance: sanitizeCrsProvenance(raw.crsProvenance),
  };
}

function sanitizeCrsProvenance(value: unknown): CrsProvenance | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Partial<CrsProvenance>;
  const validationStatuses = ['unvalidated', 'validated', 'failed'];
  const approvalStatuses = ['pending', 'approved', 'rejected'];
  return {
    declaredCrsName: typeof raw.declaredCrsName === 'string' ? raw.declaredCrsName.trim() : '',
    epsgCode: typeof raw.epsgCode === 'string' ? raw.epsgCode.trim() : '',
    coordinateUnits: typeof raw.coordinateUnits === 'string' ? raw.coordinateUnits.trim() : '',
    source: typeof raw.source === 'string' ? raw.source.trim() : '',
    transformationHistory: typeof raw.transformationHistory === 'string' ? raw.transformationHistory.trim() : '',
    geometryValidationStatus: validationStatuses.includes(String(raw.geometryValidationStatus))
      ? (raw.geometryValidationStatus as CrsProvenance['geometryValidationStatus'])
      : 'unvalidated',
    reviewer: typeof raw.reviewer === 'string' ? raw.reviewer.trim() : '',
    reviewDate: typeof raw.reviewDate === 'string' ? raw.reviewDate : '',
    approvalStatus: approvalStatuses.includes(String(raw.approvalStatus))
      ? (raw.approvalStatus as CrsProvenance['approvalStatus'])
      : 'pending',
    notes: typeof raw.notes === 'string' ? raw.notes : '',
  };
}

function sanitizeReview(value: unknown): import('../types').HydrogeologistReview | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Partial<import('../types').HydrogeologistReview>;
  const statuses = ['pending', 'reviewed', 'approved', 'not_required'];
  const status = statuses.includes(String(raw.status))
    ? (raw.status as import('../types').HydrogeologistReviewStatus)
    : 'pending';
  const overlapStatuses = ['pending', 'approved', 'rejected'];
  const overlapRuleStatus = overlapStatuses.includes(String(raw.overlapRuleStatus))
    ? (raw.overlapRuleStatus as import('../types').OverlapRuleStatus)
    : 'pending';
  return {
    reviewer: typeof raw.reviewer === 'string' ? raw.reviewer.trim() : '',
    date: typeof raw.date === 'string' ? raw.date : '',
    status,
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    overlapRule: typeof raw.overlapRule === 'string' ? raw.overlapRule : '',
    overlapRuleStatus,
  };
}

function sanitizeInfluencePolygon(value: unknown): GeoPolygon | null {
  if (!value) return null;
  try {
    return parseGeoPolygonInput(JSON.stringify(value)).polygon;
  } catch {
    return null;
  }
}

export function loadLocalProject(): StructureProject | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StructureProject>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.structures)) return null;
    const structures = parsed.structures
      .map(sanitizeStructure)
      .filter((item): item is ProjectStructure => item !== null);
    const now = new Date().toISOString();
    return {
      id: typeof parsed.id === 'string' && parsed.id ? parsed.id : newProjectId(),
      name: typeof parsed.name === 'string' && parsed.name.trim() ? parsed.name.trim() : 'Untitled Recharge Project',
      structures,
      review: sanitizeReview((parsed as Partial<StructureProject>).review),
      crsProvenance: sanitizeCrsProvenance((parsed as Partial<StructureProject>).crsProvenance),
      createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : now,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : now,
    };
  } catch {
    return null;
  }
}

export function saveLocalProject(project: StructureProject): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(project));
  } catch {
    // Storage may be unavailable (private mode / full quota); ignore quietly.
  }
}

export function categoryLabel(id: StructureCategoryId): string {
  return STRUCTURE_CATEGORIES.find((category) => category.id === id)?.name ?? 'Other Structure';
}

export function categoryColor(id: StructureCategoryId): string {
  return STRUCTURE_CATEGORIES.find((category) => category.id === id)?.color ?? '#6B7E90';
}

const CATEGORY_KEYWORDS: [StructureCategoryId, string[]][] = [
  ['check_dam', ['check dam', 'checkdam', 'check-dam', 'check_dam']],
  ['percolation_tank', ['percolation tank', 'percolation', 'perc tank', 'perctank', 'percolation_tank']],
  ['recharge_shaft', ['recharge shaft', 'recharge_shaft', 'shaft']],
  ['recharge_pit', ['recharge pit', 'recharge_pit', 'pit']],
  ['bore_well', ['recharge bore well', 'bore well', 'borewell', 'bore_well']],
  ['open_well', ['open well', 'dug well', 'open_well', 'dug_well']],
  ['farm_pond', ['farm pond', 'farm_pond', 'pond']],
];

export function inferCategoryId(value: string): StructureCategoryId {
  const normalized = value.trim().toLowerCase();
  if (!normalized) return 'other';
  for (const [id, keywords] of CATEGORY_KEYWORDS) {
    if (keywords.some((keyword) => normalized.includes(keyword))) return id;
  }
  return 'other';
}

function normalizeHeader(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

const COLUMN_SPECS = {
  name: {
    include: [
      'structure_name',
      'structure_label',
      'structure',
      'name',
      'label',
      'description',
      'item',
      'asset',
    ],
    exclude: ['category', 'type', 'count', 'number', 'quantity', 'recharge', 'volume'],
  } as ColumnSpec,
  category: {
    include: [
      'structure_category',
      'structure_type',
      'category_name',
      'category',
      'class',
      'type',
    ],
  } as ColumnSpec,
  count: {
    include: [
      'number_of_structures',
      'number_of_structure',
      'number_of_units',
      'no_of_structures',
      'structures_count',
      'structure_count',
      'count',
      'number',
      'quantity',
      'qty',
      'units',
      'num',
      'no',
    ],
    exclude: ['recharge', 'volume', 'capacity', 'm3'],
  } as ColumnSpec,
  recharge: {
    include: [
      'recharge_per_structure',
      'recharge_per_structure_m3',
      'recharge_per_structure_cum',
      'recharge_per_unit',
      'recharge_structure',
      'unit_recharge',
      'recharge_m3',
      'recharge_cum',
      'recharge_volume',
      'recharge',
      'volume',
      'capacity',
      'storage',
      'per_structure',
      'q_m3',
      'q',
    ],
    exclude: ['number', 'count', 'no', 'quantity'],
  } as ColumnSpec,
} satisfies Record<string, ColumnSpec>;

function findColumn(headers: string[], field: keyof typeof COLUMN_SPECS): number {
  return findBestColumn(headers, COLUMN_SPECS[field])?.index ?? -1;
}

function parseNumber(value: unknown): number {
  if (typeof value === 'number') return value;
  const match = String(value ?? '')
    .replace(/,/g, '')
    .match(/-?\d+(?:\.\d+)?/);
  return match ? Number(match[0]) : NaN;
}

export interface ParseStructuresResult {
  structures: ProjectStructure[];
  errors: string[];
}

export async function parseStructuresFile(file: File): Promise<ParseStructuresResult> {
  const errors: string[] = [];
  const { rows, error } = await readTabularRows(file);
  if (error) {
    return { structures: [], errors: [error] };
  }
  if (rows.length < 2) {
    return {
      structures: [],
      errors: ['The sheet must contain a header row and at least one structure row.'],
    };
  }

  let headerRowIndex = 0;
  for (let i = 0; i < Math.min(rows.length, 15); i += 1) {
    const candidate = (rows[i] ?? []).map(normalizeHeader);
    if (
      findColumn(candidate, 'recharge') !== -1 ||
      findColumn(candidate, 'count') !== -1 ||
      findColumn(candidate, 'category') !== -1
    ) {
      headerRowIndex = i;
      break;
    }
  }

  const headers = (rows[headerRowIndex] ?? []).map(normalizeHeader);
  const nameCol = findColumn(headers, 'name');
  const categoryCol = findColumn(headers, 'category');
  const countCol = findColumn(headers, 'count');
  const rechargeCol = findColumn(headers, 'recharge');

  if (rechargeCol === -1) {
    return {
      structures: [],
      errors: [
        'Missing required column: recharge per structure. Expected a header such as "Recharge per Structure (m³)".',
      ],
    };
  }

  const structures: ProjectStructure[] = [];
  for (let i = headerRowIndex + 1; i < rows.length; i += 1) {
    const cells = rows[i] ?? [];
    const rowLabel = `Row ${i + 1}`;
    const nameText = nameCol >= 0 ? String(cells[nameCol] ?? '').trim() : '';
    const categoryText = categoryCol >= 0 ? String(cells[categoryCol] ?? '').trim() : '';
    const countText = countCol >= 0 ? cells[countCol] : '';
    const rechargeText = cells[rechargeCol];

    if (!nameText && !categoryText && String(countText ?? '').trim() === '' && String(rechargeText ?? '').trim() === '') {
      continue;
    }
    if (/^(total|grand total|grand_total|sum)$/i.test(nameText)) continue;

    const countRaw = String(countText ?? '').trim() === '' ? 1 : parseNumber(countText);
    if (!isFinite(countRaw) || countRaw <= 0) {
      errors.push(`${rowLabel}: count must be a positive number.`);
      continue;
    }

    const recharge = parseNumber(rechargeText);
    if (!isFinite(recharge) || recharge < 0) {
      errors.push(`${rowLabel}: recharge per structure must be a non-negative number.`);
      continue;
    }

    const category = inferCategoryId(categoryText || nameText);
    const name = nameText || categoryLabel(category);
    if (!nameText && !categoryText) {
      errors.push(`${rowLabel}: structure name or category is required.`);
      continue;
    }

    structures.push({
      id: newProjectId(),
      name,
      category,
      count: Math.max(1, Math.round(countRaw)),
      rechargePerStructure: recharge,
    });
  }

  if (structures.length === 0 && errors.length === 0) {
    errors.push('No valid structure rows were found in the sheet.');
  }

  return { structures, errors };
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'recharge-project'
  );
}

function setColumnWidths(sheet: Record<string, unknown>, widths: number[]): void {
  sheet['!cols'] = widths.map((width) => ({ wch: width }));
}

export async function downloadStructureTemplate(format: ExportFormat = 'xlsx'): Promise<void> {
  const XLSX = await import('xlsx');
  const workbook = XLSX.utils.book_new();

  const headers = [
    'Structure Name',
    'Category',
    'Count',
    'Recharge per Structure (m³)',
    'Notes',
  ];
  const sampleRows = [
    ['Recharge shaft', 'Recharge Shaft', 10, 120, 'Illustrative value'],
    ['Check dam', 'Check Dam', 5, 350, 'Illustrative value'],
    ['Percolation tank', 'Percolation Tank', 3, 200, 'Illustrative value'],
    ['Recharge pit', 'Recharge Pit', 15, 25, 'Illustrative value'],
  ];
  const structureSheet = XLSX.utils.aoa_to_sheet([headers, ...sampleRows]);
  setColumnWidths(structureSheet, [28, 20, 10, 28, 28]);
  XLSX.utils.book_append_sheet(workbook, structureSheet, 'Structures');

  const instructionRows = [
    ['Column', 'Required', 'Description'],
    ['Structure Name', 'Optional', 'A label for the structure (e.g. Recharge shaft A).'],
    ['Category', 'Recommended', 'Recharge Shaft, Check Dam, Percolation Tank, Recharge Pit, Bore Well, Open Well, Farm Pond or Other.'],
    ['Count', 'Required', 'Number of structures of this type. Defaults to 1 when blank.'],
    ['Recharge per Structure (m³)', 'Required', 'Recharge volume contributed by one structure, in cubic metres.'],
    ['Notes', 'Optional', 'Ignored during import; useful for documentation.'],
  ];
  const instructionSheet = XLSX.utils.aoa_to_sheet(instructionRows);
  setColumnWidths(instructionSheet, [30, 14, 78]);
  XLSX.utils.book_append_sheet(workbook, instructionSheet, 'Instructions');

  saveWorkbook(XLSX, workbook, 'recharge-structures-template', format);
}

export async function exportProjectData(
  project: StructureProject,
  summary: ProjectSummary,
  format: ExportFormat = 'xlsx'
): Promise<void> {
  const XLSX = await import('xlsx');
  const workbook = XLSX.utils.book_new();

  const structureHeaders = [
    'Structure Name',
    'Category',
    'Count',
    'Recharge per Structure (m³)',
    'Indicative storage change (m³)',
    'Contribution (%)',
  ];
  const structureRows = summary.structures.map((item) => [
    item.structure.name,
    categoryLabel(item.structure.category),
    item.structure.count,
    item.structure.rechargePerStructure,
    Number(item.total.toFixed(3)),
    Number(item.percent.toFixed(2)),
  ]);
  structureRows.push([
    'TOTAL',
    '',
    summary.totalStructures,
    '',
    Number(summary.totalRecharge.toFixed(3)),
    100,
  ] as unknown as (string | number)[]);
  const structureSheet = XLSX.utils.aoa_to_sheet([structureHeaders, ...structureRows]);
  setColumnWidths(structureSheet, [28, 20, 10, 28, 22, 18]);
  XLSX.utils.book_append_sheet(workbook, structureSheet, 'Structures');

  const categoryHeaders = [
    'Category',
    'Entries',
    'Count',
    'Indicative storage change (m³)',
    'Share (%)',
    'Average per Structure (m³)',
  ];
  const categoryRows = summary.categories.map((item) => [
    item.category.name,
    item.entries,
    item.count,
    Number(item.total.toFixed(3)),
    Number(item.percent.toFixed(2)),
    Number(item.averagePerStructure.toFixed(3)),
  ]);
  const categorySheet = XLSX.utils.aoa_to_sheet([categoryHeaders, ...categoryRows]);
  setColumnWidths(categorySheet, [24, 10, 10, 22, 12, 28]);
  XLSX.utils.book_append_sheet(workbook, categorySheet, 'Category Summary');

  const projectRows = [
    ['Project', project.name],
    ['Generated', new Date().toISOString()],
    ['Total structures', summary.totalStructures],
    ['Structure entries', summary.totalEntries],
    ['Provisional total indicative storage change (m³)', Number(summary.totalRecharge.toFixed(3))],
    ['Provisional total indicative storage change (litres)', Number(summary.litres.toFixed(0))],
    ['Provisional total indicative storage change (ML)', Number(summary.millionLitres.toFixed(6))],
    ['Status', 'PROVISIONAL — influence-area overlap / double-counting must be reviewed before reporting'],
  ];
  const projectSheet = XLSX.utils.aoa_to_sheet(projectRows);
  setColumnWidths(projectSheet, [34, 34]);
  XLSX.utils.book_append_sheet(workbook, projectSheet, 'Project Summary');

  saveWorkbook(XLSX, workbook, `${slugify(project.name)}-recharge-summary`, format);
}
