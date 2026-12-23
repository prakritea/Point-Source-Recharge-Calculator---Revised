/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface GeologicalFormation {
  id: string;
  name: string;
  category: 'ALLUVIAL AREAS' | 'HARD ROCK AREAS';
  recommendedYield: number; // e.g. 16.0 for 16%
  decimalValue: number; // e.g. 0.16
}

export const FORMATIONS: GeologicalFormation[] = [
  // Alluvial Areas
  {
    id: 'sandy_alluvium',
    name: 'Sandy Alluvium',
    category: 'ALLUVIAL AREAS',
    recommendedYield: 16.0,
    decimalValue: 0.16
  },
  {
    id: 'silty_alluvium',
    name: 'Silty Alluvium',
    category: 'ALLUVIAL AREAS',
    recommendedYield: 10.0,
    decimalValue: 0.10
  },
  {
    id: 'clayey_alluvium',
    name: 'Clayey Alluvium',
    category: 'ALLUVIAL AREAS',
    recommendedYield: 6.0,
    decimalValue: 0.06
  },
  // Hard Rock Areas
  {
    id: 'weathered_granite_low_clay',
    name: 'Weathered Granite, Gneiss and Schist with Low Clay Content',
    category: 'HARD ROCK AREAS',
    recommendedYield: 3.0,
    decimalValue: 0.03
  },
  {
    id: 'weathered_granite_sig_clay',
    name: 'Weathered Granite, Gneiss and Schist with Significant Clay Content',
    category: 'HARD ROCK AREAS',
    recommendedYield: 1.5,
    decimalValue: 0.015
  },
  {
    id: 'weathered_vesicular_jointed_basalt',
    name: 'Weathered or Vesicular, Jointed Basalt',
    category: 'HARD ROCK AREAS',
    recommendedYield: 2.0,
    decimalValue: 0.02
  },
  {
    id: 'laterite',
    name: 'Laterite',
    category: 'HARD ROCK AREAS',
    recommendedYield: 2.5,
    decimalValue: 0.025
  },
  {
    id: 'sandstone',
    name: 'Sandstone',
    category: 'HARD ROCK AREAS',
    recommendedYield: 3.0,
    decimalValue: 0.03
  },
  {
    id: 'quartzite',
    name: 'Quartzite',
    category: 'HARD ROCK AREAS',
    recommendedYield: 1.5,
    decimalValue: 0.015
  },
  {
    id: 'limestone',
    name: 'Limestone',
    category: 'HARD ROCK AREAS',
    recommendedYield: 2.0,
    decimalValue: 0.02
  },
  {
    id: 'karstified_limestone',
    name: 'Karstified Limestone',
    category: 'HARD ROCK AREAS',
    recommendedYield: 8.0,
    decimalValue: 0.08
  },
  {
    id: 'phyllites_shales',
    name: 'Phyllites / Shales',
    category: 'HARD ROCK AREAS',
    recommendedYield: 1.5,
    decimalValue: 0.015
  },
  {
    id: 'massive_poor_fractured_rock',
    name: 'Massive Poorly Fractured Rock',
    category: 'HARD ROCK AREAS',
    recommendedYield: 0.3,
    decimalValue: 0.003
  }
];

export type StructureCategoryId =
  | 'recharge_shaft'
  | 'check_dam'
  | 'percolation_tank'
  | 'recharge_pit'
  | 'bore_well'
  | 'open_well'
  | 'farm_pond'
  | 'other';

export interface StructureCategory {
  id: StructureCategoryId;
  name: string;
  shortName: string;
  color: string;
  description: string;
}

export const STRUCTURE_CATEGORIES: StructureCategory[] = [
  {
    id: 'recharge_shaft',
    name: 'Recharge Shaft',
    shortName: 'Shaft',
    color: '#1A5FA8',
    description: 'Deep vertical shafts used to inject water into permeable strata.',
  },
  {
    id: 'check_dam',
    name: 'Check Dam',
    shortName: 'Check dam',
    color: '#059669',
    description: 'Small barriers across streams that slow flow and promote infiltration.',
  },
  {
    id: 'percolation_tank',
    name: 'Percolation Tank',
    shortName: 'Perc tank',
    color: '#0E3A60',
    description: 'Surface storage tanks that allow gradual seepage into the aquifer.',
  },
  {
    id: 'recharge_pit',
    name: 'Recharge Pit',
    shortName: 'Recharge pit',
    color: '#d97706',
    description: 'Shallow excavated pits filled with filter media for local recharge.',
  },
  {
    id: 'bore_well',
    name: 'Recharge Bore Well',
    shortName: 'Bore well',
    color: '#e11d48',
    description: 'Existing or dedicated bore wells used for direct aquifer recharge.',
  },
  {
    id: 'open_well',
    name: 'Open / Dug Well',
    shortName: 'Open well',
    color: '#0d9488',
    description: 'Dug wells that receive filtered surface runoff for recharge.',
  },
  {
    id: 'farm_pond',
    name: 'Farm Pond',
    shortName: 'Farm pond',
    color: '#7c3aed',
    description: 'On-farm storage ponds that harvest runoff and recharge groundwater.',
  },
  {
    id: 'other',
    name: 'Other Structure',
    shortName: 'Other',
    color: '#6B7E90',
    description: 'Any other site-specific recharge structure.',
  },
];

export type CrsValidationStatus = 'unvalidated' | 'validated' | 'failed';
export type CrsApprovalStatus = 'pending' | 'approved' | 'rejected';

/**
 * Declared provenance for coordinates attached to a site or project.
 * Recorded explicitly by the user; never inferred from coordinate values.
 * Geometry is stored/computed in EPSG:4326 by the app, so any other source CRS
 * must be transformed externally and documented in `transformationHistory`.
 */
export interface CrsProvenance {
  declaredCrsName: string; // e.g. "WGS 84", "UTM zone 43N", "Survey of India"
  epsgCode: string; // e.g. "4326"; blank when not known
  coordinateUnits: string; // e.g. "decimal degrees", "metres"
  source: string; // where the coordinates came from (instrument, toposheet, portal)
  transformationHistory: string; // e.g. "None" or "AutoCAD UTM 43N -> WGS84 (EPSG:32643 -> 4326)"
  geometryValidationStatus: CrsValidationStatus;
  reviewer: string; // person / organisation that checked provenance
  reviewDate: string; // ISO date YYYY-MM-DD
  approvalStatus: CrsApprovalStatus;
  notes?: string;
}

export interface ProjectStructure {
  id: string;
  name: string;
  category: StructureCategoryId;
  count: number;
  rechargePerStructure: number; // cubic metres (m³)
  influencePolygon?: GeoPolygon | null; // optional mapped influence area (WGS 84)
  crsProvenance?: CrsProvenance | null; // declared coordinate provenance for the attached geometry
}

export type HydrogeologistReviewStatus = 'pending' | 'reviewed' | 'approved' | 'not_required';
export type OverlapRuleStatus = 'pending' | 'approved' | 'rejected';

export interface HydrogeologistReview {
  reviewer: string; // name / affiliation of the reviewing hydrogeologist
  date: string; // ISO date YYYY-MM-DD
  status: HydrogeologistReviewStatus;
  notes?: string;
  overlapRule?: string; // approved method for handling overlapping influence areas / double counting
  overlapRuleStatus?: OverlapRuleStatus; // whether that method is approved; volumes are never auto-adjusted
}

export interface StructureProject {
  id: string;
  name: string;
  structures: ProjectStructure[];
  review?: HydrogeologistReview | null; // records review; never auto-adjusts volumes
  crsProvenance?: CrsProvenance | null; // declared coordinate provenance for mapped influence areas
  createdAt: string;
  updatedAt: string;
}

export type WaterLevelMeasurementKind = 'depth_bgl' | 'elevation';

export interface MonitoringReading {
  id: string;
  date: string; // ISO date YYYY-MM-DD
  value: number; // metres (depth bgl or elevation depending on kind)
  rainfallMm?: number | null;
}

export interface MonitoringWellSeries {
  id: string;
  name: string;
  color: string;
  measurementKind: WaterLevelMeasurementKind;
  readings: MonitoringReading[];
}

export interface MonitoringDataset {
  id: string;
  name: string;
  wells: MonitoringWellSeries[];
  constructionDate?: string | null; // YYYY-MM-DD, for before/after comparison
  createdAt: string;
  updatedAt: string;
}

export type RainfallResolution = 'daily' | 'monthly' | 'annual';

export interface RainfallEntry {
  id: string;
  date: string; // daily: YYYY-MM-DD, monthly: YYYY-MM-01, annual: YYYY-01-01
  amountMm: number;
  resolution: RainfallResolution;
}

export interface RainfallDataset {
  id: string;
  name: string;
  entries: RainfallEntry[];
  createdAt: string;
  updatedAt: string;
}

export type AquiferLayerKind =
  | 'topsoil'
  | 'clay'
  | 'sand'
  | 'weathered_rock'
  | 'fractured_rock'
  | 'fresh_bedrock';

export interface AquiferLayer {
  id: string;
  name: string;
  kind: AquiferLayerKind;
  thicknessM: number;
  color: string;
  hydraulicConductivityMday: number;
  specificYield: number;
}

export interface AquiferModel {
  id: string;
  name: string;
  groundElevationM: number;
  staticWaterLevelM: number; // metres below ground level
  rechargeRateMmYear: number;
  pumpingRateM3Day: number;
  influenceAreaM2: number;
  layers: AquiferLayer[];
  createdAt: string;
  updatedAt: string;
}

export interface ScenarioDefinition {
  id: string;
  name: string;
  color: string;
  structureCount: number;
  specificYield: number;
  netRiseM: number;
  apportionmentPct: number;
  areaInfluenceM2: number;
  rechargePerStructureOverrideM3: number | null;
}

export interface ScenarioSet {
  id: string;
  name: string;
  scenarios: ScenarioDefinition[];
  createdAt: string;
  updatedAt: string;
}

export interface ScenarioResult extends ScenarioDefinition {
  rechargePerStructureM3: number;
  totalRechargeM3: number;
  perStructureDeltaM3: number;
  totalDeltaM3: number;
  changePct: number | null;
  effectiveRiseM: number;
}

export type ModflowBoundaryType = 'fixed' | 'noflow';

export interface ModflowPumpingWell {
  id: string;
  name: string;
  xFraction: number;
  yFraction: number;
  rateM3Day: number;
}

export interface ModflowConfig {
  id: string;
  name: string;
  gridNx: number;
  gridNy: number;
  dxM: number;
  dyM: number;
  hydraulicConductivityMday: number;
  aquiferThicknessM: number;
  specificYield: number;
  specificStoragePerM: number;
  initialHeadM: number;
  rechargeMmYear: number;
  simulationDays: number;
  timeSteps: number;
  boundaryNorth: ModflowBoundaryType;
  boundarySouth: ModflowBoundaryType;
  boundaryEast: ModflowBoundaryType;
  boundaryWest: ModflowBoundaryType;
  fixedHeadM: number;
  observationX: number;
  observationY: number;
  pumpingWells: ModflowPumpingWell[];
  createdAt: string;
  updatedAt: string;
}

export interface ModflowStatus {
  pythonAvailable: boolean;
  pythonVersion: string | null;
  numpyAvailable: boolean;
  scipyAvailable: boolean;
  flopyAvailable: boolean;
  modflow6Available: boolean;
  benchmarkPassed: boolean;
  benchmarkCheckedAt: string | null;
  engineNotes: string[];
  checkedAt: string;
}

export interface ModflowRunResult {
  status: 'ok' | 'error';
  engine: 'numpy-preview' | 'modflow6';
  message: string;
  elapsedMs: number;
  grid?: {
    nx: number;
    ny: number;
    dxM: number;
    dyM: number;
  };
  heads?: number[][];
  timeseries?: {
    day: number;
    head: number;
    drawdown: number;
  }[];
  summary?: {
    initialHeadM: number;
    minHeadM: number;
    maxHeadM: number;
    meanHeadM?: number;
    finalObservationHeadM: number;
    finalObservationDrawdownM?: number;
    maxObservationDrawdownM?: number;
    maxDrawdownM: number;
    maxRiseM?: number;
    meanHeadChangeM?: number;
    rechargeVolumeM3: number;
    pumpingVolumeM3: number;
    boundaryInflowM3?: number;
    boundaryOutflowM3?: number;
    storageChangeM3?: number;
    storageSsM3?: number;
    storageSyM3?: number;
    storageChangeEstimateM3?: number;
    massBalanceErrorM3?: number;
    massBalanceErrorPct?: number;
    activeCells: number;
    fixedCells: number;
  };
  warnings?: string[];
}

export interface LatLng {
  lat: number;
  lng: number;
}

export interface GeoPolygon {
  type: 'Polygon';
  coordinates: number[][][];
}

export type MeasurementSeason = 'pre' | 'post' | 'other';

export interface GroundwaterMeasurement {
  id: string;
  date: string;
  waterLevel: number; // metres below ground level (m bgl)
  season: MeasurementSeason;
}

export interface MonitoringWell {
  id: string;
  name: string;
  location: LatLng;
  depth?: number; // metres below ground level
  measurements: GroundwaterMeasurement[];
}

export interface RechargeSite {
  id: string;
  name: string;
  structureLocation: LatLng | null;
  influencePolygon: GeoPolygon | null;
  crsProvenance?: CrsProvenance | null; // declared coordinate provenance; never inferred
  wells: MonitoringWell[];
  createdAt: string;
  updatedAt: string;
}

export type MapTool = 'pan' | 'project' | 'polygon' | 'well';

export interface TooltipInfo {
  title: string;
  description: string;
}

export const TOOLTIPS: Record<string, TooltipInfo> = {
  specificYield: {
    title: 'Specific Yield (Sy)',
    description: 'The ratio of the volume of water that an aquifer releases by gravity to the total volume of the aquifer (dimensionless).'
  },
  netRiseGwl: {
    title: 'Groundwater-level change over period (Δh)',
    description: 'The observed change in groundwater level between the measurement start and end dates, in metres (m). Negative values indicate a water-level decline and are reported as a groundwater storage decline. Specific yield applies to an unconfined water table; a pressure-head rise in a confined bore is not a valid input.'
  },
  measurementPeriod: {
    title: 'Water-level measurement period',
    description: 'The start and end dates of the water-level observations. Results are reported in m³ for this period. Report m³/year only when the input represents a full year.'
  },
  aquiferCondition: {
    title: 'Aquifer condition',
    description: 'Specific yield and this storage-change equation apply to an unconfined water table. A pressure-head rise in a confined bore should not be used as the input.'
  },
  apportionment: {
    title: 'Assumed structure contribution (%)',
    description: 'The share of observed groundwater-level change assumed to be attributable to the recharge structures. This is a user assumption unless supported by monitoring (nearby and control wells, rainfall, pumping, and pre-event trend). Decimal values are retained.'
  },
  apportionedRise: {
    title: 'Apportioned groundwater-level change (Hr)',
    description: 'The groundwater-level change specifically credited to these structures under the user assumption (Hr = Δh × assumed contribution / 100).'
  },
  areaInfluence: {
    title: 'Area of Influence of Structure (A)',
    description: 'The estimated plan surface area in square metres (m²) influenced by the groundwater recharge structure.'
  },
  pointSourceRecharge: {
    title: 'Indicative groundwater storage change per structure (Q)',
    description: 'Indicative groundwater storage-change volume in cubic metres (m³) computed as Sy × Hr × A under user-supplied assumptions. Not measured recharge and not proof of structure-attributable recharge.'
  }
};
