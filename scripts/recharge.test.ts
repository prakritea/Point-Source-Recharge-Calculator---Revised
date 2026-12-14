import assert from 'node:assert/strict';
import {
  apportionedRiseM,
  calculateRechargeVolumes,
  calculateStorageChangeM3,
} from '../src/lib/recharge.ts';
import {
  buildSiteGeoJson,
  createEmptyCrsProvenance,
  createEmptySite,
  crsProvenanceWarnings,
  isCrsProvenanceApproved,
  makePolygon,
  polygonAreaM2,
  ringSelfIntersects,
} from '../src/lib/geo.ts';
import { computeProjectSummary } from '../src/lib/project.ts';
import { computeWellStats } from '../src/lib/monitoring.ts';
import {
  buildRainfallEventReport,
  computeRainfallEvent,
  riseFromLevels,
  type RainfallEventInput,
} from '../src/lib/rainfallEvent.ts';
import { computeHydrographComparison, parseSeriesCsv } from '../src/lib/hydrograph.ts';
import { parseRainfallFile } from '../src/lib/rainfall.ts';

function approx(actual: number, expected: number, tolerance = 1e-9) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${expected}, received ${actual}`
  );
}

approx(apportionedRiseM(5, 78), 3.9);
approx(apportionedRiseM(2.5, 50), 1.25);
assert.equal(apportionedRiseM(Number.NaN, 78), 0);

const example = calculateRechargeVolumes({
  specificYield: 0.0032,
  netRiseM: 5,
  apportionmentPct: 78,
  areaInfluenceM2: 282600,
});
assert.ok(example);
approx(example.storageChangeM3, 3526.848);
approx(example.litres, 3_526_848);
approx(example.millionLitres, 3.526848);

const largeArea = calculateStorageChangeM3({
  specificYield: 0.0032,
  netRiseM: 5,
  apportionmentPct: 78,
  areaInfluenceM2: 49_514_571,
});
assert.ok(largeArea !== null);
assert.ok(largeArea > 600_000);

assert.equal(
  calculateStorageChangeM3({
    specificYield: 0,
    netRiseM: 5,
    apportionmentPct: 78,
    areaInfluenceM2: 282600,
  }),
  null
);
assert.equal(
  calculateStorageChangeM3({
    specificYield: 1.5,
    netRiseM: 5,
    apportionmentPct: 78,
    areaInfluenceM2: 282600,
  }),
  null
);
const decline = calculateStorageChangeM3({
  specificYield: 0.1,
  netRiseM: -1,
  apportionmentPct: 78,
  areaInfluenceM2: 282600,
});
assert.ok(decline !== null);
assert.ok(decline < 0);
const reviewExample = calculateRechargeVolumes({
  specificYield: 0.1,
  netRiseM: 2,
  apportionmentPct: 25,
  areaInfluenceM2: 10_000,
});
assert.ok(reviewExample);
approx(reviewExample.storageChangeM3, 500);
approx(reviewExample.litres, 500_000);

const decimalContribution = calculateStorageChangeM3({
  specificYield: 0.1,
  netRiseM: 2,
  apportionmentPct: 25.5,
  areaInfluenceM2: 10_000,
});
assert.ok(decimalContribution !== null);
approx(decimalContribution, 510);

assert.equal(
  calculateStorageChangeM3({
    specificYield: 0.1,
    netRiseM: 5,
    apportionmentPct: 101,
    areaInfluenceM2: 282600,
  }),
  null
);
assert.equal(
  calculateStorageChangeM3({
    specificYield: 0.1,
    netRiseM: 5,
    apportionmentPct: 78,
    areaInfluenceM2: 0,
  }),
  null
);

const square = [
  [77.1, 28.5],
  [77.2, 28.5],
  [77.2, 28.6],
  [77.1, 28.6],
  [77.1, 28.5],
];
assert.equal(ringSelfIntersects(square), false);

const bowTie = [
  [77.1, 28.5],
  [77.2, 28.6],
  [77.2, 28.5],
  [77.1, 28.6],
  [77.1, 28.5],
];
assert.equal(ringSelfIntersects(bowTie), true);

const validPolygon = makePolygon([
  { lat: 28.5, lng: 77.1 },
  { lat: 28.5, lng: 77.2 },
  { lat: 28.6, lng: 77.2 },
  { lat: 28.6, lng: 77.1 },
]);
assert.ok(validPolygon);
assert.ok((polygonAreaM2(validPolygon) ?? 0) > 0);

const invalidPolygon = makePolygon([
  { lat: 28.5, lng: 77.1 },
  { lat: 28.6, lng: 77.2 },
  { lat: 28.5, lng: 77.2 },
  { lat: 28.6, lng: 77.1 },
]);
assert.equal(invalidPolygon, null);
assert.equal(polygonAreaM2({ type: 'Polygon', coordinates: [bowTie] }), null);

const projectSummary = computeProjectSummary([
  { id: 'a', name: 'Recharge shaft', category: 'recharge_shaft', count: 2, rechargePerStructure: 100 },
  { id: 'b', name: 'Recharge shaft', category: 'recharge_shaft', count: 1.5, rechargePerStructure: 100 },
]);
assert.equal(projectSummary.totalRecharge, 350);
assert.ok(projectSummary.warnings.some((warning) => warning.includes('appears in 2 separate rows')));
assert.ok(projectSummary.warnings.some((warning) => warning.includes('fractional count')));
assert.equal(projectSummary.overlapDetected, false);

const overlapPolygonA = makePolygon([
  { lat: 28.5, lng: 77.1 },
  { lat: 28.5, lng: 77.12 },
  { lat: 28.52, lng: 77.12 },
  { lat: 28.52, lng: 77.1 },
]);
const overlapPolygonB = makePolygon([
  { lat: 28.51, lng: 77.11 },
  { lat: 28.51, lng: 77.13 },
  { lat: 28.53, lng: 77.13 },
  { lat: 28.53, lng: 77.11 },
]);
assert.ok(overlapPolygonA);
assert.ok(overlapPolygonB);
const overlapSummary = computeProjectSummary([
  {
    id: 'g1',
    name: 'Shaft north',
    category: 'recharge_shaft',
    count: 1,
    rechargePerStructure: 100,
    influencePolygon: overlapPolygonA,
  },
  {
    id: 'g2',
    name: 'Shaft east',
    category: 'recharge_shaft',
    count: 1,
    rechargePerStructure: 100,
    influencePolygon: overlapPolygonB,
  },
]);
assert.equal(overlapSummary.overlapDetected, true);
assert.equal(overlapSummary.overlaps.length, 1);
assert.ok(overlapSummary.overlaps[0].overlapAreaM2 > 0);
assert.equal(overlapSummary.structuresWithGeometry, 2);
assert.equal(overlapSummary.unmappedStructures, 0);
assert.ok(overlapSummary.combinedMappedAreaM2 > overlapSummary.overlappingAreaM2);
assert.ok(overlapSummary.overlappingAreaM2 > 0);
assert.equal(overlapSummary.overlappingAreaM2, overlapSummary.potentialDoubleCountAreaM2);
assert.ok(overlapSummary.warnings.some((warning) => warning.includes('overlap')));
assert.equal(overlapSummary.totalRecharge, 200);

const monitoringStats = computeWellStats({
  id: 'well-1',
  name: 'Test well',
  color: '#000',
  measurementKind: 'depth_bgl',
  readings: [
    { id: 'r1', date: '2024-01-01', value: 10 },
    { id: 'r2', date: '2024-01-01', value: 10 },
    { id: 'r3', date: '2024-06-01', value: 11 },
  ],
});
assert.equal(monitoringStats.duplicateDateCount, 1);
assert.equal(monitoringStats.largeGapCount, 1);
assert.ok(monitoringStats.maxGapDays > 90);

const rainfallBase: RainfallEventInput = {
  eventId: 'EVT-1',
  siteName: 'Pilot site',
  structureId: 'S-1',
  inputMode: 'rainfall',
  durationMinutes: 60,
  inflowRateLps: null,
  rainfallDepthMm: 50,
  catchmentAreaM2: 1000,
  runoffCoefficient: 0.5,
  meterStartL: 0,
  meterEndL: 20000,
  overflowL: 2000,
  otherLossesL: 0,
  acceptanceRateLps: 6,
  acceptanceDurationMinutes: 60,
  filterMediaCapacityL: 12000,
  waterLevelKind: 'depth_bgl',
  waterLevelBeforeM: 10,
  waterLevelAfterM: 8,
  nearbyWellBeforeM: 10,
  nearbyWellAfterM: 8.2,
  controlWellBeforeM: 9,
  controlWellAfterM: 9.1,
  specificYield: 0.1,
  areaInfluenceM2: 10000,
  apportionmentPct: 25,
  eventRecordSource: 'Field sheet',
  dataApprovalStatus: 'approved',
};
const rainfallResult = computeRainfallEvent(rainfallBase);
assert.equal(riseFromLevels('depth_bgl', 10, 8), 2);
assert.equal(riseFromLevels('elevation', 8, 10), 2);
approx(rainfallResult.availableInflowL ?? 0, 25000);
approx(rainfallResult.meteredL ?? 0, 20000);
approx(rainfallResult.netEnteringBoreL ?? 0, 18000);
approx(rainfallResult.theoreticalAcceptanceL ?? 0, 21600);
approx(rainfallResult.siteRiseM ?? 0, 2);
approx(rainfallResult.nearbyRiseM ?? 0, 1.8);
approx(rainfallResult.controlRiseM ?? 0, -0.1);
approx(rainfallResult.controlAdjustedRiseM ?? 0, 1.9);
approx(rainfallResult.storageChangeM3 ?? 0, 475);
assert.equal(rainfallResult.status, 'ready_for_review');

const missingSource = computeRainfallEvent({ ...rainfallBase, eventRecordSource: undefined });
assert.equal(missingSource.status, 'incomplete');
assert.ok(missingSource.flags.some((flag) => flag.message.includes('record source')));
const unapproved = computeRainfallEvent({ ...rainfallBase, dataApprovalStatus: 'pending' });
assert.ok(unapproved.flags.some((flag) => flag.message.includes('approval is pending')));
const rejected = computeRainfallEvent({ ...rainfallBase, dataApprovalStatus: 'rejected' });
assert.ok(rejected.flags.some((flag) => flag.message.includes('rejected')));

const measuredInflow = computeRainfallEvent({
  ...rainfallBase,
  inputMode: 'measured_inflow',
  rainfallDepthMm: null,
  catchmentAreaM2: null,
  runoffCoefficient: null,
  inflowRateLps: 2,
});
approx(measuredInflow.availableInflowL ?? 0, 7200);

const missingMeter = computeRainfallEvent({
  ...rainfallBase,
  meterStartL: null,
  meterEndL: null,
});
assert.equal(missingMeter.meteredL, null);
assert.equal(missingMeter.status, 'incomplete');
assert.ok(missingMeter.flags.some((flag) => flag.message.includes('Meter')));

const reversedMeter = computeRainfallEvent({
  ...rainfallBase,
  meterStartL: 9000,
  meterEndL: 1000,
});
assert.equal(reversedMeter.status, 'flagged');
assert.ok(reversedMeter.flags.some((flag) => flag.level === 'error'));

const zeroLosses = computeRainfallEvent({
  ...rainfallBase,
  meterStartL: 0,
  meterEndL: 1000,
  overflowL: null,
});
assert.ok(zeroLosses.flags.some((flag) => flag.message.includes('Overflow not recorded')));

const reviewed = computeRainfallEvent({
  ...rainfallBase,
  reviewedBy: 'Test Reviewer',
  reviewDate: '2025-01-01',
});
assert.equal(reviewed.status, 'reviewed_by_user');
assert.notEqual(rainfallResult.status, 'reviewed_by_user');

const declineEvent = computeRainfallEvent({
  ...rainfallBase,
  waterLevelAfterM: 12,
});
assert.ok((declineEvent.storageChangeM3 ?? 0) < 0);

const report = buildRainfallEventReport(rainfallBase, rainfallResult);
assert.ok(report.includes('Rainfall-Event Water-Balance Validation Report'));
assert.ok(report.includes('not certify scientific validation'));
assert.ok(report.includes('Net entering bore'));

const hydro = computeHydrographComparison({
  eventDate: '2025-06-10',
  preWindowDays: 5,
  postWindowDays: 5,
  kind: 'depth_bgl',
  nearby: [
    { date: '2025-06-05', value: 10 },
    { date: '2025-06-09', value: 10 },
    { date: '2025-06-11', value: 8 },
    { date: '2025-06-15', value: 8 },
  ],
  control: [
    { date: '2025-06-05', value: 9 },
    { date: '2025-06-09', value: 9 },
    { date: '2025-06-11', value: 9.1 },
    { date: '2025-06-15', value: 9.1 },
  ],
  rainfall: [
    { date: '2025-06-09', value: 10 },
    { date: '2025-06-10', value: 30 },
  ],
  pumping: [{ date: '2025-06-12', value: 5 }],
});
approx(hydro.nearby.rise ?? 0, 2);
approx(hydro.control.rise ?? 0, -0.1);
approx(hydro.controlAdjustedRise ?? 0, 2.1);
approx(hydro.rainfallPre, 10);
approx(hydro.rainfallPost, 30);
approx(hydro.rainfallTotal, 40);
approx(hydro.pumpingPost, 5);
assert.equal(hydro.limitations.length, 3);

const elevationHydro = computeHydrographComparison({
  eventDate: '2025-06-10',
  preWindowDays: 5,
  postWindowDays: 5,
  kind: 'elevation',
  nearby: [
    { date: '2025-06-05', value: 100 },
    { date: '2025-06-12', value: 102 },
  ],
  control: [],
  rainfall: [],
  pumping: [],
});
approx(elevationHydro.nearby.rise ?? 0, 2);
assert.equal(elevationHydro.controlAdjustedRise, null);
assert.ok(elevationHydro.flags.some((flag) => flag.message.includes('Control')));

const missingEvent = computeHydrographComparison({
  eventDate: 'not-a-date',
  preWindowDays: 5,
  postWindowDays: 5,
  kind: 'depth_bgl',
  nearby: [],
  control: [],
  rainfall: [],
  pumping: [],
});
assert.equal(missingEvent.nearby.rise, null);
assert.ok(missingEvent.flags.some((flag) => flag.message.includes('event date')));

const parsedSeries = parseSeriesCsv('date,value\n2025-06-09,10\nbad,3\n2025-06-10,30\n');
assert.equal(parsedSeries.length, 2);
assert.equal(parsedSeries[1].value, 30);

// CRS provenance: recorded explicitly, never inferred, and carried into exports.
assert.ok(crsProvenanceWarnings(null).length > 0);
const emptyCrs = createEmptyCrsProvenance();
assert.ok(crsProvenanceWarnings(emptyCrs).some((warning) => warning.includes('Declared CRS name')));
assert.ok(crsProvenanceWarnings(emptyCrs).some((warning) => warning.includes('not complete')));
const approvedCrs = {
  ...emptyCrs,
  declaredCrsName: 'WGS 84',
  epsgCode: '4326',
  coordinateUnits: 'decimal degrees',
  source: 'DGPS survey export',
  transformationHistory: 'None',
  geometryValidationStatus: 'validated' as const,
  reviewer: 'Test reviewer',
  reviewDate: '2026-12-11',
  approvalStatus: 'approved' as const,
};
assert.equal(crsProvenanceWarnings(approvedCrs).length, 0);
assert.equal(isCrsProvenanceApproved(approvedCrs), true);
assert.equal(
  isCrsProvenanceApproved({ ...approvedCrs, geometryValidationStatus: 'failed' }),
  false
);
assert.ok(
  crsProvenanceWarnings({ ...approvedCrs, geometryValidationStatus: 'failed' }).some((warning) =>
    warning.includes('failed')
  )
);
const crsSite = createEmptySite();
crsSite.name = 'CRS test site';
crsSite.influencePolygon = validPolygon!;
crsSite.crsProvenance = approvedCrs;
const crsGeoJson = buildSiteGeoJson(crsSite);
assert.equal(crsGeoJson.features.length, 1);
assert.deepEqual(
  (crsGeoJson.features[0].properties as { crsProvenance?: unknown }).crsProvenance,
  approvedCrs
);

const rainfallCsv = [
  'Resolution,Date / Period,Rainfall (mm)',
  'Daily,2026-08-19,0.7',
  'Daily,2026-08-20,7.8',
  'Daily,2026-08-21,0.8',
  'Daily,2026-08-22,6.1',
  'Daily,2026-08-23,2.9',
  'Daily,2026-08-24,4.9',
  'Daily,2026-08-25,51.9',
].join('\r\n');
const parsedRainfall = await parseRainfallFile(
  new File([`\uFEFF${rainfallCsv}`], 'rainfall.csv', { type: 'text/csv' })
);
assert.equal(parsedRainfall.errors.length, 0);
assert.equal(parsedRainfall.entries.length, 7);
assert.equal(parsedRainfall.entries[0].date, '2026-08-19');
assert.equal(parsedRainfall.entries[6].date, '2026-08-25');
approx(parsedRainfall.entries[6].amountMm, 51.9);
assert.equal(parsedRainfall.entries[6].resolution, 'daily');

const imdStyleCsv = [
  'Cumulative Date,Cumulative Actual,Cumulative Normal,Cumulative Departure Per,Cumulative Category,Monthly Date,Monthly Actual,Monthly Normal,Monthly Departure Per,Monthly Category',
  '2025-08-01,120.5,110,9.5,Excess,2025-08-01,45.2,40,5.2,Normal',
  '2025-09-01,200.1,180,11.1,Excess,2025-09-01,79.6,70,13.7,Excess',
].join('\r\n');
const smartRainfall = await parseRainfallFile(
  new File([imdStyleCsv], 'imd-rainfall.csv', { type: 'text/csv' })
);
assert.equal(smartRainfall.errors.length, 0);
assert.equal(smartRainfall.entries.length, 2);
assert.equal(smartRainfall.entries[0].date, '2025-08-01');
approx(smartRainfall.entries[0].amountMm, 45.2);
assert.equal(smartRainfall.entries[0].resolution, 'monthly');

console.log('recharge, geometry, project, monitoring, rainfall, rainfall-event, hydrograph, and CRS tests passed');
