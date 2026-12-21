import type {
  ModflowConfig,
  ModflowPumpingWell,
  ModflowRunResult,
  ModflowStatus,
} from '../types';
import modflowScriptSource from '../../scripts/modflow_model.py?raw';

const STORAGE_KEY = 'gw-modflow-config-v1';

const RAW_API_BASE = import.meta.env.VITE_API_URL;
const API_BASE = (RAW_API_BASE ?? '').replace(/\/+$/, '');

function apiHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return extra;
}

export const MODFLOW_REQUIREMENTS = `numpy>=1.26
scipy>=1.11
flopy>=3.6
matplotlib>=3.8
`;

export function newModflowId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `modflow-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createDefaultPumpingWell(index: number): ModflowPumpingWell {
  return {
    id: newModflowId(),
    name: `Pumping well ${index + 1}`,
    xFraction: index === 0 ? 0.5 : 0.32 + index * 0.18,
    yFraction: index === 0 ? 0.5 : 0.58,
    rateM3Day: index === 0 ? 200 : 80,
  };
}

export function createDefaultModflowConfig(): ModflowConfig {
  const now = new Date().toISOString();
  return {
    id: newModflowId(),
    name: 'Recharge response model',
    gridNx: 30,
    gridNy: 30,
    dxM: 50,
    dyM: 50,
    hydraulicConductivityMday: 5,
    aquiferThicknessM: 20,
    specificYield: 0.15,
    specificStoragePerM: 0.0001,
    initialHeadM: 100,
    rechargeMmYear: 220,
    simulationDays: 730,
    timeSteps: 24,
    boundaryNorth: 'noflow',
    boundarySouth: 'noflow',
    boundaryEast: 'fixed',
    boundaryWest: 'fixed',
    fixedHeadM: 100,
    observationX: 0.5,
    observationY: 0.5,
    pumpingWells: [createDefaultPumpingWell(0)],
    createdAt: now,
    updatedAt: now,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isBoundaryType(value: unknown): value is 'fixed' | 'noflow' {
  return value === 'fixed' || value === 'noflow';
}

function sanitizePumpingWell(value: unknown, index: number): ModflowPumpingWell | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Partial<ModflowPumpingWell>;
  const x = Number(raw.xFraction);
  const y = Number(raw.yFraction);
  const rate = Number(raw.rateM3Day);
  if (![x, y, rate].every(isFinite)) return null;
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : newModflowId(),
    name:
      typeof raw.name === 'string' && raw.name.trim()
        ? raw.name.trim().slice(0, 60)
        : `Pumping well ${index + 1}`,
    xFraction: clamp(x, 0, 1),
    yFraction: clamp(y, 0, 1),
    rateM3Day: Math.max(0, rate),
  };
}

export function loadLocalModflowConfig(): ModflowConfig | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ModflowConfig>;
    if (!parsed || typeof parsed !== 'object') return null;
    const fallback = createDefaultModflowConfig();
    const pumpingWells = Array.isArray(parsed.pumpingWells)
      ? parsed.pumpingWells
          .map(sanitizePumpingWell)
          .filter((well): well is ModflowPumpingWell => well !== null)
      : fallback.pumpingWells;
    const now = new Date().toISOString();
    const numeric = (key: keyof ModflowConfig, min: number, max: number) => {
      const value = Number(parsed[key]);
      return isFinite(value) ? clamp(value, min, max) : (fallback[key] as number);
    };
    return {
      id: typeof parsed.id === 'string' && parsed.id ? parsed.id : newModflowId(),
      name:
        typeof parsed.name === 'string' && parsed.name.trim()
          ? parsed.name.trim()
          : fallback.name,
      gridNx: Math.round(numeric('gridNx', 5, 80)),
      gridNy: Math.round(numeric('gridNy', 5, 80)),
      dxM: numeric('dxM', 5, 2000),
      dyM: numeric('dyM', 5, 2000),
      hydraulicConductivityMday: numeric('hydraulicConductivityMday', 0.000001, 500),
      aquiferThicknessM: numeric('aquiferThicknessM', 0.5, 500),
      specificYield: numeric('specificYield', 0.001, 0.6),
      specificStoragePerM: numeric('specificStoragePerM', 0, 0.01),
      initialHeadM: numeric('initialHeadM', -1000, 5000),
      rechargeMmYear: numeric('rechargeMmYear', 0, 5000),
      simulationDays: Math.round(numeric('simulationDays', 1, 36500)),
      timeSteps: Math.round(numeric('timeSteps', 1, 200)),
      boundaryNorth: isBoundaryType(parsed.boundaryNorth) ? parsed.boundaryNorth : fallback.boundaryNorth,
      boundarySouth: isBoundaryType(parsed.boundarySouth) ? parsed.boundarySouth : fallback.boundarySouth,
      boundaryEast: isBoundaryType(parsed.boundaryEast) ? parsed.boundaryEast : fallback.boundaryEast,
      boundaryWest: isBoundaryType(parsed.boundaryWest) ? parsed.boundaryWest : fallback.boundaryWest,
      fixedHeadM: numeric('fixedHeadM', -1000, 5000),
      observationX: numeric('observationX', 0, 1),
      observationY: numeric('observationY', 0, 1),
      pumpingWells,
      createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : now,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : now,
    };
  } catch {
    return null;
  }
}

export function saveLocalModflowConfig(config: ModflowConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage failures.
  }
}

export interface ModflowValidationIssue {
  field: string;
  message: string;
}

export function validateModflowConfig(config: ModflowConfig): ModflowValidationIssue[] {
  const issues: ModflowValidationIssue[] = [];
  const check = (
    condition: boolean,
    field: string,
    message: string
  ) => {
    if (!condition) issues.push({ field, message });
  };
  check(config.gridNx >= 5 && config.gridNx <= 80, 'gridNx', 'Columns must be between 5 and 80.');
  check(config.gridNy >= 5 && config.gridNy <= 80, 'gridNy', 'Rows must be between 5 and 80.');
  check(config.dxM > 0, 'dxM', 'Column width must be greater than 0 m.');
  check(config.dyM > 0, 'dyM', 'Row width must be greater than 0 m.');
  check(
    config.hydraulicConductivityMday > 0,
    'hydraulicConductivityMday',
    'Hydraulic conductivity must be greater than 0 m/day.'
  );
  check(config.aquiferThicknessM > 0, 'aquiferThicknessM', 'Aquifer thickness must be greater than 0 m.');
  check(
    config.specificYield > 0 && config.specificYield <= 0.6,
    'specificYield',
    'Specific yield must be between 0 and 0.6.'
  );
  check(
    config.specificStoragePerM >= 0 && config.specificStoragePerM <= 0.01,
    'specificStoragePerM',
    'Specific storage must be between 0 and 0.01 1/m.'
  );
  check(config.rechargeMmYear >= 0, 'rechargeMmYear', 'Recharge must be 0 mm/yr or greater.');
  check(config.simulationDays > 0, 'simulationDays', 'Simulation length must be greater than 0 days.');
  check(
    config.timeSteps >= 1 && config.timeSteps <= 200,
    'timeSteps',
    'Time steps must be between 1 and 200.'
  );
  check(
    config.observationX >= 0 && config.observationX <= 1,
    'observationX',
    'Observation X must be between 0 and 1.'
  );
  check(
    config.observationY >= 0 && config.observationY <= 1,
    'observationY',
    'Observation Y must be between 0 and 1.'
  );
  if (config.boundaryNorth === 'fixed' || config.boundarySouth === 'fixed' || config.boundaryEast === 'fixed' || config.boundaryWest === 'fixed') {
    check(isFinite(config.fixedHeadM), 'fixedHeadM', 'A fixed-head boundary requires a valid head value.');
  }
  config.pumpingWells.forEach((well, index) => {
    check(
      well.xFraction >= 0 && well.xFraction <= 1 && well.yFraction >= 0 && well.yFraction <= 1,
      `well-${index}`,
      `${well.name}: location must be inside the model grid.`
    );
    check(well.rateM3Day >= 0, `well-${index}`, `${well.name}: pumping rate cannot be negative.`);
  });
  return issues;
}

export function buildModflowPayload(config: ModflowConfig) {
  return {
    name: config.name,
    grid: {
      nx: Math.round(config.gridNx),
      ny: Math.round(config.gridNy),
      dxM: config.dxM,
      dyM: config.dyM,
    },
    aquifer: {
      hydraulicConductivityMday: config.hydraulicConductivityMday,
      thicknessM: config.aquiferThicknessM,
      specificYield: config.specificYield,
      specificStoragePerM: config.specificStoragePerM,
    },
    initialHeadM: config.initialHeadM,
    rechargeMmYear: config.rechargeMmYear,
    pumpingWells: config.pumpingWells.map((well) => ({
      id: well.id,
      name: well.name,
      xFraction: well.xFraction,
      yFraction: well.yFraction,
      rateM3Day: well.rateM3Day,
    })),
    boundaries: {
      north: config.boundaryNorth,
      south: config.boundarySouth,
      east: config.boundaryEast,
      west: config.boundaryWest,
      fixedHeadM: config.fixedHeadM,
    },
    simulation: {
      days: Math.round(config.simulationDays),
      timeSteps: Math.round(config.timeSteps),
    },
    observation: {
      xFraction: config.observationX,
      yFraction: config.observationY,
    },
  };
}

function offlineStatus(message: string): ModflowStatus {
  return {
    pythonAvailable: false,
    pythonVersion: null,
    numpyAvailable: false,
    scipyAvailable: false,
    flopyAvailable: false,
    modflow6Available: false,
    benchmarkPassed: false,
    benchmarkCheckedAt: null,
    engineNotes: [message],
    checkedAt: new Date().toISOString(),
  };
}

export async function checkModflowStatus(): Promise<ModflowStatus> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(`${API_BASE}/api/modflow/status`, {
      signal: controller.signal,
      headers: apiHeaders({ Accept: 'application/json' }),
      credentials: 'include',
    });
    if (!response.ok) {
      return offlineStatus(`Model API returned HTTP ${response.status}. Start it with npm run server.`);
    }
    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      return offlineStatus('Model API is not reachable. Start the Express server with npm run server.');
    }
    return (await response.json()) as ModflowStatus;
  } catch {
    return offlineStatus('Model API is not reachable. Start the Express server with npm run server.');
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function runModflowModel(config: ModflowConfig): Promise<ModflowRunResult> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 90000);
  try {
    const response = await fetch(`${API_BASE}/api/modflow/run`, {
      method: 'POST',
      headers: apiHeaders({ 'Content-Type': 'application/json', Accept: 'application/json' }),
      body: JSON.stringify(buildModflowPayload(config)),
      signal: controller.signal,
      credentials: 'include',
    });
    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      throw new Error(
        'Model API is not reachable. Start the Express server with npm run server, then try again.'
      );
    }
    const payload = (await response.json()) as ModflowRunResult;
    if (!response.ok || payload.status === 'error') {
      throw new Error(payload?.message || `Model run failed (HTTP ${response.status}).`);
    }
    return payload;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error('The model run timed out. Reduce grid size or time steps and try again.');
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}

function downloadText(filename: string, text: string, mime: string): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function downloadModflowModelJson(config: ModflowConfig): void {
  downloadText('modflow-model-config.json', JSON.stringify(buildModflowPayload(config), null, 2), 'application/json');
}

export function downloadModflowScript(): void {
  downloadText('modflow_model.py', modflowScriptSource, 'text/x-python');
}

export function downloadModflowRequirements(): void {
  downloadText('requirements-modflow.txt', MODFLOW_REQUIREMENTS, 'text/plain');
}
