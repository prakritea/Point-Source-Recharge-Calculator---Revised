-- 003_crs_provenance.sql
-- Records the declared provenance of coordinates attached to a site.
-- The application computes geometry in EPSG:4326 but never infers the source
-- coordinate reference system from coordinate values; it must be declared and
-- approved here. Additive and safe to apply on an existing database.

ALTER TABLE recharge_sites
  ADD COLUMN IF NOT EXISTS crs_provenance JSONB;

COMMENT ON COLUMN recharge_sites.crs_provenance IS
  'User-declared CRS provenance (CRS name, EPSG, units, source, transformation history, validation/approval). Not inferred from coordinates.';
