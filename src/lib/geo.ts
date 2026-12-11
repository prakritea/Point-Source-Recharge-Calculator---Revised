import area from '@turf/area';
import centroid from '@turf/centroid';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import intersect from '@turf/intersect';
import { featureCollection, point, polygon as turfPolygon } from '@turf/helpers';
import type { Feature, FeatureCollection, Polygon } from 'geojson';
import type {
  CrsProvenance,
  GeoPolygon,
  GroundwaterMeasurement,
  LatLng,
  MonitoringWell,
  RechargeSite,
} from '../types';

// The application stores and computes geometry in EPSG:4326 because Leaflet and
// Turf.js work in WGS 84 longitude/latitude. This is the computation CRS only;
// it is NOT evidence that incoming coordinates were produced in WGS 84.
export const GEO_CRS_NAME = 'EPSG:4326 (WGS 84 longitude/latitude)';
export const GEO_CRS_NOTE =
  'Geometry is stored and area is computed in EPSG:4326 (WGS 84). The source coordinate reference system must be declared separately; the app does not infer or silently reproject it.';

export function createEmptyCrsProvenance(): CrsProvenance {
  return {
    declaredCrsName: '',
    epsgCode: '',
    coordinateUnits: '',
    source: '',
    transformationHistory: '',
    geometryValidationStatus: 'unvalidated',
    reviewer: '',
    reviewDate: '',
    approvalStatus: 'pending',
    notes: '',
  };
}

export function crsProvenanceWarnings(record?: CrsProvenance | null): string[] {
  if (!record) return ['No CRS provenance recorded; coordinates are not validated.'];
  const warnings: string[] = [];
  if (!record.declaredCrsName.trim()) warnings.push('Declared CRS name is missing.');
  if (!record.epsgCode.trim()) warnings.push('EPSG code is missing.');
  if (!record.coordinateUnits.trim()) warnings.push('Coordinate units are missing.');
  if (!record.source.trim()) warnings.push('Coordinate source is missing.');
  if (!record.transformationHistory.trim()) {
    warnings.push('Transformation history is missing (record "None" when no transformation was applied).');
  }
  if (record.geometryValidationStatus === 'unvalidated') warnings.push('Geometry/provenance validation is not complete.');
  if (record.geometryValidationStatus === 'failed') warnings.push('Geometry validation is recorded as failed.');
  if (!record.reviewer.trim()) warnings.push('Reviewer is missing.');
  if (!record.reviewDate.trim()) warnings.push('Review date is missing.');
  if (record.approvalStatus !== 'approved') warnings.push('CRS provenance is not approved for project use.');
  return warnings;
}

export function isCrsProvenanceApproved(record?: CrsProvenance | null): boolean {
  return Boolean(record) && record!.approvalStatus === 'approved' && record!.geometryValidationStatus === 'validated';
}

export function isCrsProvenanceComplete(record?: CrsProvenance | null): boolean {
  return crsProvenanceWarnings(record).length === 0;
}

export function latLngsToRing(points: LatLng[]): number[][] {
  if (points.length === 0) return [];
  const ring = points.map((p) => [p.lng, p.lat]);
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    ring.push([first[0], first[1]]);
  }
  return ring;
}

export function ringToLatLngs(ring: number[][]): LatLng[] {
  return ring.map(([lng, lat]) => ({ lat, lng }));
}

export function isValidLatLng(value: LatLng): boolean {
  return (
    Number.isFinite(value.lat) &&
    Number.isFinite(value.lng) &&
    value.lat >= -90 &&
    value.lat <= 90 &&
    value.lng >= -180 &&
    value.lng <= 180
  );
}

function isValidRing(ring: number[][]): boolean {
  if (ring.length < 4) return false;
  for (const coordinate of ring) {
    if (coordinate.length < 2) return false;
    const [lng, lat] = coordinate;
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return false;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  }
  for (let i = 1; i < ring.length; i += 1) {
    if (ring[i][0] === ring[i - 1][0] && ring[i][1] === ring[i - 1][1]) return false;
  }
  const first = ring[0];
  const last = ring[ring.length - 1];
  return first[0] === last[0] && first[1] === last[1];
}

function orientation(a: number[], b: number[], c: number[]): number {
  const value = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  if (Math.abs(value) < 1e-12) return 0;
  return value > 0 ? 1 : -1;
}

function pointOnSegment(a: number[], b: number[], p: number[]): boolean {
  return (
    p[0] >= Math.min(a[0], b[0]) - 1e-12 &&
    p[0] <= Math.max(a[0], b[0]) + 1e-12 &&
    p[1] >= Math.min(a[1], b[1]) - 1e-12 &&
    p[1] <= Math.max(a[1], b[1]) + 1e-12
  );
}

function segmentsIntersect(a: number[], b: number[], c: number[], d: number[]): boolean {
  const o1 = orientation(a, b, c);
  const o2 = orientation(a, b, d);
  const o3 = orientation(c, d, a);
  const o4 = orientation(c, d, b);
  if (o1 !== o2 && o3 !== o4) return true;
  if (o1 === 0 && pointOnSegment(a, b, c)) return true;
  if (o2 === 0 && pointOnSegment(a, b, d)) return true;
  if (o3 === 0 && pointOnSegment(c, d, a)) return true;
  if (o4 === 0 && pointOnSegment(c, d, b)) return true;
  return false;
}

export function ringSelfIntersects(ring: number[][]): boolean {
  if (ring.length < 4) return true;
  const vertexCount = ring.length - 1;
  for (let i = 0; i < vertexCount; i += 1) {
    const a = ring[i];
    const b = ring[(i + 1) % vertexCount];
    if (a[0] === b[0] && a[1] === b[1]) return true;
    for (let j = i + 1; j < vertexCount; j += 1) {
      const adjacent = j === i + 1 || (i === 0 && j === vertexCount - 1);
      if (adjacent) continue;
      const c = ring[j];
      const d = ring[(j + 1) % vertexCount];
      if (segmentsIntersect(a, b, c, d)) return true;
    }
  }
  return false;
}

export function makePolygon(points: LatLng[]): GeoPolygon | null {
  if (points.length < 3 || !points.every(isValidLatLng)) return null;
  const ring = latLngsToRing(points);
  if (!isValidRing(ring) || ringSelfIntersects(ring)) return null;
  return { type: 'Polygon', coordinates: [ring] };
}

export function polygonToFeature(polygon: GeoPolygon): Feature<Polygon> {
  return turfPolygon(polygon.coordinates);
}

export function polygonAreaM2(polygon: GeoPolygon | null): number | null {
  if (!polygon || !polygon.coordinates[0]) return null;
  const ring = polygon.coordinates[0];
  if (!isValidRing(ring) || ringSelfIntersects(ring)) return null;
  try {
    return area(polygonToFeature(polygon));
  } catch {
    return null;
  }
}

export function polygonCentroid(polygon: GeoPolygon | null): LatLng | null {
  if (!polygon || !polygon.coordinates[0]) return null;
  const ring = polygon.coordinates[0];
  if (!isValidRing(ring) || ringSelfIntersects(ring)) return null;
  try {
    const c = centroid(polygonToFeature(polygon));
    const [lng, lat] = c.geometry.coordinates;
    return { lat, lng };
  } catch {
    return null;
  }
}

export function isPointInPolygon(pointLL: LatLng, polygon: GeoPolygon | null): boolean {
  if (!isValidLatLng(pointLL) || !polygon || !polygon.coordinates[0]) return false;
  const ring = polygon.coordinates[0];
  if (!isValidRing(ring) || ringSelfIntersects(ring)) return false;
  try {
    return booleanPointInPolygon(point([pointLL.lng, pointLL.lat]), polygonToFeature(polygon));
  } catch {
    return false;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizePolygonCoordinates(value: unknown): number[][] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  // GeoJSON Polygon coordinates: [[ [lng,lat], ... ]]
  // GeoJSON MultiPolygon or Feature wrappers are unwrapped by the caller.
  const ring = value[0];
  if (!Array.isArray(ring)) return null;
  const coords: number[][] = [];
  for (const pair of ring) {
    if (!Array.isArray(pair) || pair.length < 2) return null;
    const lng = Number(pair[0]);
    const lat = Number(pair[1]);
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) return null;
    coords.push([lng, lat]);
  }
  return coords;
}

export interface ParsePolygonResult {
  polygon: GeoPolygon | null;
  error: string | null;
}

// Accepts a GeoJSON Feature<Polygon>, a Polygon geometry, or a bare coordinates
// array. Coordinates must be WGS 84 [longitude, latitude] decimal degrees.
export function parseGeoPolygonInput(text: string): ParsePolygonResult {
  const trimmed = text.trim();
  if (!trimmed) return { polygon: null, error: 'Paste a GeoJSON polygon to attach an influence area.' };

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { polygon: null, error: 'That is not valid JSON. Paste a GeoJSON Polygon or Feature.' };
  }

  let geometry: unknown = parsed;
  if (isPlainObject(parsed) && parsed.type === 'Feature') {
    geometry = parsed.geometry;
  }

  let coordinates: unknown;
  if (isPlainObject(geometry) && geometry.type === 'Polygon') {
    coordinates = geometry.coordinates;
  } else if (Array.isArray(geometry)) {
    coordinates = geometry;
  } else if (isPlainObject(geometry) && geometry.type === 'MultiPolygon') {
    return {
      polygon: null,
      error: 'MultiPolygon is not supported here. Provide a single polygon.',
    };
  } else {
    return { polygon: null, error: 'Expected a GeoJSON Polygon geometry or Feature.' };
  }

  const ring = normalizePolygonCoordinates(coordinates);
  if (!ring) {
    return { polygon: null, error: 'Polygon coordinates must be a ring of [longitude, latitude] pairs.' };
  }
  if (!isValidRing(ring)) {
    return { polygon: null, error: 'The polygon ring is invalid or has fewer than three distinct points.' };
  }
  if (ringSelfIntersects(ring)) {
    return { polygon: null, error: 'The polygon ring self-intersects. Fix the geometry before attaching it.' };
  }
  return { polygon: { type: 'Polygon', coordinates: [ring] }, error: null };
}

export function polygonIntersectionAreaM2(a: GeoPolygon | null, b: GeoPolygon | null): number {
  if (!a || !b || !a.coordinates[0] || !b.coordinates[0]) return 0;
  const ringA = a.coordinates[0];
  const ringB = b.coordinates[0];
  if (!isValidRing(ringA) || ringSelfIntersects(ringA)) return 0;
  if (!isValidRing(ringB) || ringSelfIntersects(ringB)) return 0;
  try {
    const intersection = intersect(featureCollection([polygonToFeature(a), polygonToFeature(b)]));
    if (!intersection) return 0;
    const value = area(intersection);
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

export function equalAreaCircleRadius(areaM2: number): number {
  if (!isFinite(areaM2) || areaM2 <= 0) return 0;
  return Math.sqrt(areaM2 / Math.PI);
}

export function formatArea(areaM2: number | null): string {
  if (areaM2 === null || !isFinite(areaM2)) return '—';
  return `${areaM2.toLocaleString(undefined, { maximumFractionDigits: 0 })} m²`;
}

export function formatAreaSecondary(areaM2: number | null): string {
  if (areaM2 === null || !isFinite(areaM2)) return '—';
  const hectares = areaM2 / 10_000;
  const km2 = areaM2 / 1_000_000;
  if (km2 >= 1) {
    return `${km2.toLocaleString(undefined, { maximumFractionDigits: 3 })} km²`;
  }
  return `${hectares.toLocaleString(undefined, { maximumFractionDigits: 3 })} ha`;
}

export function formatCoord(value: number | null | undefined, digits = 6): string {
  if (value === null || value === undefined || !isFinite(value)) return '—';
  return value.toFixed(digits);
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

export interface NetRiseResult {
  netRise: number | null;
  preAvg: number | null;
  postAvg: number | null;
  preCount: number;
  postCount: number;
}

export function computeNetRiseFromMeasurements(
  measurements: GroundwaterMeasurement[]
): NetRiseResult {
  const pre = measurements.filter((m) => m.season === 'pre').map((m) => m.waterLevel);
  const post = measurements.filter((m) => m.season === 'post').map((m) => m.waterLevel);
  const preAvg = average(pre);
  const postAvg = average(post);
  const netRise = preAvg !== null && postAvg !== null ? preAvg - postAvg : null;
  return { netRise, preAvg, postAvg, preCount: pre.length, postCount: post.length };
}

export function wellRise(well: MonitoringWell): number | null {
  return computeNetRiseFromMeasurements(well.measurements).netRise;
}

export function computeSiteNetRise(wells: MonitoringWell[]): NetRiseResult {
  const all = wells.flatMap((w) => w.measurements);
  return computeNetRiseFromMeasurements(all);
}

export function siteBounds(site: RechargeSite): LatLng[] {
  const pts: LatLng[] = [];
  if (site.structureLocation) pts.push(site.structureLocation);
  if (site.influencePolygon) {
    pts.push(...ringToLatLngs(site.influencePolygon.coordinates[0]));
  }
  site.wells.forEach((w) => pts.push(w.location));
  return pts;
}

export function createEmptySite(): RechargeSite {
  const now = new Date().toISOString();
  return {
    id: newId(),
    name: 'Untitled Recharge Site',
    structureLocation: null,
    influencePolygon: null,
    crsProvenance: null,
    wells: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function buildSiteGeoJson(site: RechargeSite): FeatureCollection & { crs?: unknown } {
  const features: Feature[] = [];
  if (site.influencePolygon) {
    features.push({
      type: 'Feature',
      properties: {
        kind: 'recharge-influence',
        siteId: site.id,
        siteName: site.name,
        areaM2: polygonAreaM2(site.influencePolygon),
        crsProvenance: site.crsProvenance ?? null,
      },
      geometry: site.influencePolygon,
    });
  }
  if (site.structureLocation) {
    features.push({
      type: 'Feature',
      properties: {
        kind: 'recharge-structure',
        siteId: site.id,
        siteName: site.name,
        crsProvenance: site.crsProvenance ?? null,
      },
      geometry: { type: 'Point', coordinates: [site.structureLocation.lng, site.structureLocation.lat] },
    });
  }
  site.wells.forEach((well) => {
    features.push({
      type: 'Feature',
      properties: {
        kind: 'monitoring-well',
        siteId: site.id,
        wellId: well.id,
        name: well.name,
        depth: well.depth ?? null,
        netRiseM: wellRise(well),
        measurements: well.measurements,
        crsProvenance: site.crsProvenance ?? null,
      },
      geometry: { type: 'Point', coordinates: [well.location.lng, well.location.lat] },
    });
  });
  return { type: 'FeatureCollection', features };
}
