import area from '@turf/area';
import centroid from '@turf/centroid';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { point, polygon as turfPolygon } from '@turf/helpers';
import type { Feature, FeatureCollection, Polygon } from 'geojson';
import type {
  GeoPolygon,
  GroundwaterMeasurement,
  LatLng,
  MonitoringWell,
  RechargeSite,
} from '../types';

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

export function makePolygon(points: LatLng[]): GeoPolygon | null {
  if (points.length < 3) return null;
  return { type: 'Polygon', coordinates: [latLngsToRing(points)] };
}

export function polygonToFeature(polygon: GeoPolygon): Feature<Polygon> {
  return turfPolygon(polygon.coordinates);
}

export function polygonAreaM2(polygon: GeoPolygon | null): number | null {
  if (!polygon || polygon.coordinates[0].length < 4) return null;
  try {
    return area(polygonToFeature(polygon));
  } catch {
    return null;
  }
}

export function polygonCentroid(polygon: GeoPolygon | null): LatLng | null {
  if (!polygon || polygon.coordinates[0].length < 4) return null;
  try {
    const c = centroid(polygonToFeature(polygon));
    const [lng, lat] = c.geometry.coordinates;
    return { lat, lng };
  } catch {
    return null;
  }
}

export function isPointInPolygon(pointLL: LatLng, polygon: GeoPolygon | null): boolean {
  if (!polygon || polygon.coordinates[0].length < 4) return false;
  try {
    return booleanPointInPolygon(point([pointLL.lng, pointLL.lat]), polygonToFeature(polygon));
  } catch {
    return false;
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

export function buildSiteGeoJson(site: RechargeSite): FeatureCollection {
  const features: Feature[] = [];
  if (site.influencePolygon) {
    features.push({
      type: 'Feature',
      properties: {
        kind: 'recharge-influence',
        siteId: site.id,
        siteName: site.name,
        areaM2: polygonAreaM2(site.influencePolygon),
      },
      geometry: site.influencePolygon,
    });
  }
  if (site.structureLocation) {
    features.push({
      type: 'Feature',
      properties: { kind: 'recharge-structure', siteId: site.id, siteName: site.name },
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
      },
      geometry: { type: 'Point', coordinates: [well.location.lng, well.location.lat] },
    });
  });
  return { type: 'FeatureCollection', features };
}
