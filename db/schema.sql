-- PostGIS schema for GIS-based groundwater recharge assessment.
-- Run with: psql "$DATABASE_URL" -f db/schema.sql

CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE IF NOT EXISTS recharge_sites (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  structure_location GEOMETRY(Point, 4326),
  influence_polygon GEOMETRY(Polygon, 4326),
  influence_area_m2 DOUBLE PRECISION,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS monitoring_wells (
  id UUID PRIMARY KEY,
  site_id UUID NOT NULL REFERENCES recharge_sites(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  location GEOMETRY(Point, 4326),
  depth_m DOUBLE PRECISION,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS groundwater_measurements (
  id UUID PRIMARY KEY,
  well_id UUID NOT NULL REFERENCES monitoring_wells(id) ON DELETE CASCADE,
  measured_on DATE NOT NULL,
  water_level_m DOUBLE PRECISION NOT NULL,
  season TEXT NOT NULL DEFAULT 'other' CHECK (season IN ('pre', 'post', 'other')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS recharge_sites_influence_polygon_gix
  ON recharge_sites USING GIST (influence_polygon);

CREATE INDEX IF NOT EXISTS recharge_sites_structure_location_gix
  ON recharge_sites USING GIST (structure_location);

CREATE INDEX IF NOT EXISTS monitoring_wells_location_gix
  ON monitoring_wells USING GIST (location);

CREATE INDEX IF NOT EXISTS monitoring_wells_site_id_idx
  ON monitoring_wells (site_id);

CREATE INDEX IF NOT EXISTS groundwater_measurements_well_id_idx
  ON groundwater_measurements (well_id);

-- Convenience view: monitoring wells whose location falls inside the influence polygon.
CREATE OR REPLACE VIEW wells_in_influence_area AS
SELECT
  s.id AS site_id,
  s.name AS site_name,
  w.id AS well_id,
  w.name AS well_name,
  ST_X(w.location) AS longitude,
  ST_Y(w.location) AS latitude
FROM recharge_sites s
JOIN monitoring_wells w ON w.site_id = s.id
WHERE s.influence_polygon IS NOT NULL
  AND w.location IS NOT NULL
  AND ST_Within(w.location, s.influence_polygon);
