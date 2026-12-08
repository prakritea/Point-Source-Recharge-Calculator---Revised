import type { AquiferLayer, AquiferLayerKind, AquiferModel } from '../types';

const STORAGE_KEY = 'gw-aquifer-model-v1';

export const AQUIFER_LAYER_PRESETS: Record<
  AquiferLayerKind,
  { name: string; color: string; conductivity: number; specificYield: number; thickness: number }
> = {
  topsoil: {
    name: 'Topsoil',
    color: '#a16207',
    conductivity: 0.5,
    specificYield: 0.12,
    thickness: 1.5,
  },
  clay: {
    name: 'Clay layer',
    color: '#92400e',
    conductivity: 0.01,
    specificYield: 0.03,
    thickness: 3,
  },
  sand: {
    name: 'Sand aquifer',
    color: '#eab308',
    conductivity: 5,
    specificYield: 0.2,
    thickness: 8,
  },
  weathered_rock: {
    name: 'Weathered rock',
    color: '#a8a29e',
    conductivity: 0.8,
    specificYield: 0.06,
    thickness: 6,
  },
  fractured_rock: {
    name: 'Fractured rock',
    color: '#6B7E90',
    conductivity: 0.15,
    specificYield: 0.02,
    thickness: 10,
  },
  fresh_bedrock: {
    name: 'Fresh bedrock',
    color: '#334155',
    conductivity: 0.01,
    specificYield: 0.005,
    thickness: 12,
  },
};

export const AQUIFER_LAYER_KINDS: AquiferLayerKind[] = [
  'topsoil',
  'clay',
  'sand',
  'weathered_rock',
  'fractured_rock',
  'fresh_bedrock',
];

export function newAquiferId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `aquifer-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function aquifersLayerLabel(kind: AquiferLayerKind): string {
  return AQUIFER_LAYER_PRESETS[kind].name;
}

export function createAquiferLayer(kind: AquiferLayerKind): AquiferLayer {
  const preset = AQUIFER_LAYER_PRESETS[kind];
  return {
    id: newAquiferId(),
    name: preset.name,
    kind,
    thicknessM: preset.thickness,
    color: preset.color,
    hydraulicConductivityMday: preset.conductivity,
    specificYield: preset.specificYield,
  };
}

export function createDefaultAquiferModel(): AquiferModel {
  const now = new Date().toISOString();
  return {
    id: newAquiferId(),
    name: 'Conceptual layered aquifer — enter site-specific values',
    groundElevationM: 100,
    staticWaterLevelM: 6,
    rechargeRateMmYear: 220,
    pumpingRateM3Day: 180,
    influenceAreaM2: 0,
    layers: [
      createAquiferLayer('topsoil'),
      createAquiferLayer('clay'),
      createAquiferLayer('sand'),
      createAquiferLayer('weathered_rock'),
      createAquiferLayer('fractured_rock'),
      createAquiferLayer('fresh_bedrock'),
    ],
    createdAt: now,
    updatedAt: now,
  };
}

function sanitizeLayer(value: unknown, index: number): AquiferLayer | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Partial<AquiferLayer>;
  const kind: AquiferLayerKind =
    raw.kind && AQUIFER_LAYER_KINDS.includes(raw.kind) ? raw.kind : 'sand';
  const preset = AQUIFER_LAYER_PRESETS[kind];
  const thickness = Number(raw.thicknessM);
  const conductivity = Number(raw.hydraulicConductivityMday);
  const specificYield = Number(raw.specificYield);
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : newAquiferId(),
    name:
      typeof raw.name === 'string' && raw.name.trim()
        ? raw.name.trim().slice(0, 60)
        : preset.name || `Layer ${index + 1}`,
    kind,
    thicknessM: isFinite(thickness) && thickness > 0 ? thickness : preset.thickness,
    color:
      typeof raw.color === 'string' && /^#[0-9a-f]{6}$/i.test(raw.color)
        ? raw.color
        : preset.color,
    hydraulicConductivityMday:
      isFinite(conductivity) && conductivity >= 0 ? conductivity : preset.conductivity,
    specificYield:
      isFinite(specificYield) && specificYield >= 0 && specificYield <= 1
        ? specificYield
        : preset.specificYield,
  };
}

export function loadLocalAquiferModel(): AquiferModel | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AquiferModel>;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.layers)) return null;
    const layers = parsed.layers
      .map(sanitizeLayer)
      .filter((layer): layer is AquiferLayer => layer !== null);
    if (layers.length === 0) return null;
    const now = new Date().toISOString();
    const ground = Number(parsed.groundElevationM);
    const waterLevel = Number(parsed.staticWaterLevelM);
    const recharge = Number(parsed.rechargeRateMmYear);
    const pumping = Number(parsed.pumpingRateM3Day);
    const area = Number(parsed.influenceAreaM2);
    return {
      id: typeof parsed.id === 'string' && parsed.id ? parsed.id : newAquiferId(),
      name:
        typeof parsed.name === 'string' && parsed.name.trim()
          ? parsed.name.trim()
          : 'Conceptual layered aquifer',
      groundElevationM: isFinite(ground) ? ground : 100,
      staticWaterLevelM: isFinite(waterLevel) && waterLevel >= 0 ? waterLevel : 6,
      rechargeRateMmYear: isFinite(recharge) && recharge >= 0 ? recharge : 220,
      pumpingRateM3Day: isFinite(pumping) && pumping >= 0 ? pumping : 180,
      influenceAreaM2: isFinite(area) && area >= 0 ? area : 0,
      layers,
      createdAt: typeof parsed.createdAt === 'string' ? parsed.createdAt : now,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : now,
    };
  } catch {
    return null;
  }
}

export function saveLocalAquiferModel(model: AquiferModel): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(model));
  } catch {
    // Ignore storage failures (private mode / quota).
  }
}

export interface AquiferLayerAnalysis {
  layer: AquiferLayer;
  topDepthM: number;
  bottomDepthM: number;
  saturatedThicknessM: number;
  transmissivityM2Day: number;
}

export interface AquiferAnalysis {
  layers: AquiferLayerAnalysis[];
  totalThicknessM: number;
  waterTableDepthM: number;
  waterTableElevationM: number;
  saturatedThicknessM: number;
  transmissivityM2Day: number;
  weightedSpecificYield: number;
  rechargeVolumeM3Year: number;
  pumpingVolumeM3Year: number;
  specificYieldStorageM3: number;
  warnings: string[];
}

export function computeAquiferAnalysis(model: AquiferModel): AquiferAnalysis {
  let depth = 0;
  let totalThicknessM = 0;
  for (const layer of model.layers) {
    totalThicknessM += Math.max(0, layer.thicknessM);
  }

  const waterTableDepthM = Math.max(0, model.staticWaterLevelM);
  const layers: AquiferLayerAnalysis[] = [];
  let saturatedThicknessM = 0;
  let transmissivityM2Day = 0;
  let specificYieldNumerator = 0;
  let specificYieldStorageM3 = 0;

  for (const layer of model.layers) {
    const thickness = Math.max(0, layer.thicknessM);
    const topDepthM = depth;
    const bottomDepthM = depth + thickness;
    const saturatedThickness = Math.max(
      0,
      Math.min(bottomDepthM, totalThicknessM) - Math.max(topDepthM, waterTableDepthM)
    );
    const transmissivity = layer.hydraulicConductivityMday * saturatedThickness;
    layers.push({
      layer,
      topDepthM,
      bottomDepthM,
      saturatedThicknessM: saturatedThickness,
      transmissivityM2Day: transmissivity,
    });
    saturatedThicknessM += saturatedThickness;
    transmissivityM2Day += transmissivity;
    specificYieldNumerator += layer.specificYield * saturatedThickness;
    specificYieldStorageM3 += layer.specificYield * saturatedThickness * model.influenceAreaM2;
    depth = bottomDepthM;
  }

  const warnings: string[] = [];
  if (waterTableDepthM >= totalThicknessM) {
    warnings.push('The water table is below the modelled aquifer base; no saturated thickness is represented.');
  }
  if (totalThicknessM <= 0) {
    warnings.push('The aquifer has no modelled thickness. Add at least one layer with a positive thickness.');
  }
  if (layers.some((item) => item.saturatedThicknessM > 0 && item.transmissivityM2Day === 0)) {
    warnings.push('One or more saturated layers have zero hydraulic conductivity.');
  }

  return {
    layers,
    totalThicknessM,
    waterTableDepthM,
    waterTableElevationM: model.groundElevationM - waterTableDepthM,
    saturatedThicknessM,
    transmissivityM2Day,
    weightedSpecificYield:
      saturatedThicknessM > 0 ? specificYieldNumerator / saturatedThicknessM : 0,
    rechargeVolumeM3Year: (model.rechargeRateMmYear / 1000) * model.influenceAreaM2,
    pumpingVolumeM3Year: model.pumpingRateM3Day * 365.25,
    specificYieldStorageM3,
    warnings,
  };
}

export function downloadAquiferModelJson(model: AquiferModel): void {
  const blob = new Blob([JSON.stringify(model, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${model.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'aquifer-model'}.json`;
  link.click();
  URL.revokeObjectURL(url);
}
