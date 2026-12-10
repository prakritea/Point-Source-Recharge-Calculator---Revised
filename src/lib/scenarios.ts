import type { ScenarioDefinition, ScenarioResult, ScenarioSet } from '../types';

const STORAGE_KEY = 'gw-scenario-set-v1';

export const SCENARIO_COLORS = ['#1C2A36', '#1A5FA8', '#0E3A60', '#059669', '#d97706', '#e11d48', '#7c3aed'];

export interface ScenarioBase {
  specificYield: number;
  netRiseM: number;
  apportionmentPct: number;
  areaInfluenceM2: number;
}

export function newScenarioId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `scenario-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function sanitizeScenario(value: unknown, index: number): ScenarioDefinition | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Partial<ScenarioDefinition>;
  const specificYield = Number(raw.specificYield);
  const netRiseM = Number(raw.netRiseM);
  const apportionmentPct = Number(raw.apportionmentPct);
  const areaInfluenceM2 = Number(raw.areaInfluenceM2);
  const structureCount = Number(raw.structureCount);
  const override = raw.rechargePerStructureOverrideM3;
  if (![specificYield, netRiseM, apportionmentPct, areaInfluenceM2, structureCount].every(isFinite)) {
    return null;
  }
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : newScenarioId(),
    name:
      typeof raw.name === 'string' && raw.name.trim()
        ? raw.name.trim().slice(0, 80)
        : `Scenario ${index + 1}`,
    color:
      typeof raw.color === 'string' && /^#[0-9a-f]{6}$/i.test(raw.color)
        ? raw.color
        : SCENARIO_COLORS[index % SCENARIO_COLORS.length],
    structureCount: Math.max(0, Math.round(structureCount)),
    specificYield: clamp(specificYield, 0, 1),
    netRiseM: Math.max(0, netRiseM),
    apportionmentPct: clamp(apportionmentPct, 0, 100),
    areaInfluenceM2: Math.max(0, areaInfluenceM2),
    rechargePerStructureOverrideM3:
      override === null || override === undefined || !isFinite(Number(override))
        ? null
        : Math.max(0, Number(override)),
  };
}

export function createEmptyScenarioSet(base?: ScenarioBase): ScenarioSet {
  const now = new Date().toISOString();
  const safeBase = base ?? {
    specificYield: 0,
    netRiseM: 0,
    apportionmentPct: 0,
    areaInfluenceM2: 0,
  };
  const counts = [5, 10, 15, 20];
  const names = ['Existing condition', 'Scenario A', 'Scenario B', 'Scenario C'];
  return {
    id: newScenarioId(),
    name: 'Recharge scenario comparison',
    scenarios: counts.map((count, index) => ({
      id: newScenarioId(),
      name: names[index],
      color: SCENARIO_COLORS[index % SCENARIO_COLORS.length],
      structureCount: count,
      specificYield: safeBase.specificYield,
      netRiseM: safeBase.netRiseM,
      apportionmentPct: safeBase.apportionmentPct,
      areaInfluenceM2: safeBase.areaInfluenceM2,
      rechargePerStructureOverrideM3: null,
    })),
    createdAt: now,
    updatedAt: now,
  };
}

export function createSampleScenarioSet(base?: ScenarioBase): ScenarioSet {
  const set = createEmptyScenarioSet(base);
  return {
    ...set,
    name: 'DEMONSTRATION what-if analysis — synthetic, not for reporting',
    scenarios: set.scenarios.map((scenario, index) => ({
      ...scenario,
      name: ['Existing condition', 'Scenario A – expand', 'Scenario B – widen', 'Scenario C – maximum'][index],
    })),
  };
}

export function loadLocalScenarioSet(): ScenarioSet | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ScenarioSet>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.scenarios)) return null;
    const scenarios = parsed.scenarios
      .map(sanitizeScenario)
      .filter((scenario): scenario is ScenarioDefinition => scenario !== null);
    if (scenarios.length === 0) return null;
    const now = new Date().toISOString();
    return {
      id: typeof parsed.id === 'string' && parsed.id ? parsed.id : newScenarioId(),
      name:
        typeof parsed.name === 'string' && parsed.name.trim()
          ? parsed.name.trim()
          : 'Recharge scenario comparison',
      scenarios,
      createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : now,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : now,
    };
  } catch {
    return null;
  }
}

export function saveLocalScenarioSet(set: ScenarioSet): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(set));
  } catch {
    // Ignore storage failures (private mode / quota).
  }
}

export function scenarioEffectiveRise(scenario: ScenarioDefinition): number {
  return (scenario.netRiseM * scenario.apportionmentPct) / 100;
}

export function computeScenarioResults(set: ScenarioSet): ScenarioResult[] {
  if (set.scenarios.length === 0) return [];
  const baseline = set.scenarios[0];
  const baselinePer =
    baseline.rechargePerStructureOverrideM3 ??
    baseline.specificYield * scenarioEffectiveRise(baseline) * baseline.areaInfluenceM2;
  const baselineTotal = baselinePer * baseline.structureCount;

  return set.scenarios.map((scenario) => {
    const rechargePerStructureM3 =
      scenario.rechargePerStructureOverrideM3 ??
      scenario.specificYield * scenarioEffectiveRise(scenario) * scenario.areaInfluenceM2;
    const totalRechargeM3 = rechargePerStructureM3 * scenario.structureCount;
    return {
      ...scenario,
      effectiveRiseM: scenarioEffectiveRise(scenario),
      rechargePerStructureM3,
      totalRechargeM3,
      perStructureDeltaM3: rechargePerStructureM3 - baselinePer,
      totalDeltaM3: totalRechargeM3 - baselineTotal,
      changePct: baselineTotal === 0 ? null : ((totalRechargeM3 - baselineTotal) / baselineTotal) * 100,
    };
  });
}

export function createScenarioFromBase(
  base: ScenarioBase,
  name: string,
  index: number
): ScenarioDefinition {
  return {
    id: newScenarioId(),
    name,
    color: SCENARIO_COLORS[index % SCENARIO_COLORS.length],
    structureCount: 1,
    specificYield: base.specificYield,
    netRiseM: base.netRiseM,
    apportionmentPct: base.apportionmentPct,
    areaInfluenceM2: base.areaInfluenceM2,
    rechargePerStructureOverrideM3: null,
  };
}

export async function exportScenarioComparison(set: ScenarioSet): Promise<void> {
  const results = computeScenarioResults(set);
  const XLSX = await import('xlsx');
  const workbook = XLSX.utils.book_new();

  const headers = [
    'Scenario',
    'Structures',
    'Specific Yield (Sy)',
    'Groundwater-level change (m)',
    'Assumed contribution (%)',
    'Apportioned change (m)',
    'Area of Influence (m²)',
    'Indicative storage change per structure (m³)',
    'Total indicative storage change (m³)',
    'Δ per Structure (m³)',
    'Δ Total (m³)',
    'Change vs Baseline (%)',
  ];
  const rows = results.map((result) => [
    result.name,
    result.structureCount,
    result.specificYield,
    result.netRiseM,
    result.apportionmentPct,
    Number(result.effectiveRiseM.toFixed(4)),
    result.areaInfluenceM2,
    Number(result.rechargePerStructureM3.toFixed(3)),
    Number(result.totalRechargeM3.toFixed(3)),
    Number(result.perStructureDeltaM3.toFixed(3)),
    Number(result.totalDeltaM3.toFixed(3)),
    result.changePct === null ? '' : Number(result.changePct.toFixed(2)),
  ]);
  const sheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  sheet['!cols'] = headers.map((header, index) => ({
    wch: index === 0 ? 28 : Math.max(14, header.length + 2),
  }));
  XLSX.utils.book_append_sheet(workbook, sheet, 'Scenario Comparison');

  const assumptions = XLSX.utils.aoa_to_sheet([
    ['Item', 'Value'],
    ['Scenario set', set.name],
    ['Baseline', results[0]?.name ?? '—'],
    ['Formula', 'Indicative storage change per structure = Sy × (Δh × assumed contribution / 100) × area of influence'],
    ['Total indicative storage change', 'Per-structure value × number of structures (provisional until overlap is reviewed)'],
    [
      'Caveat',
      'These are volumetric screening estimates, not simulated groundwater heads. Use the Numerical Model tab for a flow-model preview.',
    ],
  ]);
  assumptions['!cols'] = [{ wch: 24 }, { wch: 110 }];
  XLSX.utils.book_append_sheet(workbook, assumptions, 'Assumptions');

  XLSX.writeFile(workbook, 'groundwater-storage-change-scenarios.xlsx');
}
