import assert from 'node:assert/strict';
import {
  apportionedRiseM,
  calculateRechargeVolumes,
  calculateStorageChangeM3,
} from '../src/lib/recharge.ts';
import { makePolygon, polygonAreaM2, ringSelfIntersects } from '../src/lib/geo.ts';
import { computeProjectSummary } from '../src/lib/project.ts';
import { computeWellStats } from '../src/lib/monitoring.ts';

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

console.log('recharge, geometry, project, and monitoring tests passed');
