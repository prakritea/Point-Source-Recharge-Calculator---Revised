# CRS Provenance

**Status:** software support implemented; scientific approval remains **PENDING
HYDROGEOLOGICAL VALIDATION**.

## Why this exists

The app stores and computes geometry in **EPSG:4326 (WGS 84 longitude/latitude)**
because Leaflet and Turf.js require it. That is the *computation* CRS only. It is
not evidence that coordinates were collected in WGS 84. The source coordinate
reference system must be declared, checked, and approved by a person.

The app **never infers a CRS from coordinate values** (for example, it does not
guess WGS 84 because numbers look like degrees, and it does not guess UTM because
numbers are large). It also **does not silently reproject** geometry.

If a source file is in another CRS, transform it externally, then record the
original CRS and the transformation in the provenance record before attaching the
geometry.

## Recorded fields

| Field | Meaning |
|---|---|
| `declaredCrsName` | Human-readable source CRS, e.g. `WGS 84`, `UTM zone 43N` |
| `epsgCode` | EPSG code, e.g. `4326`; blank when unknown |
| `coordinateUnits` | e.g. `decimal degrees`, `metres` |
| `source` | Where coordinates came from (DGPS export, toposheet, portal) |
| `transformationHistory` | `None`, or the exact external transformation used |
| `geometryValidationStatus` | `unvalidated` / `validated` / `failed` |
| `reviewer` | Person or organisation that checked provenance |
| `reviewDate` | ISO date `YYYY-MM-DD` |
| `approvalStatus` | `pending` / `approved` / `rejected` |
| `notes` | Optional free text |

A record is treated as complete only when all fields are present,
`geometryValidationStatus = validated`, and `approvalStatus = approved`. Otherwise
the UI shows explicit warnings and exports carry the incomplete record.

## Where it is stored

- **Recharge site (GIS workspace):** `RechargeSite.crsProvenance`, cached in
  browser storage and persisted to PostGIS as `recharge_sites.crs_provenance`
  (JSONB) by migration `db/migrations/003_crs_provenance.sql`.
- **Structure project:** `StructureProject.crsProvenance` (project-level) and
  `ProjectStructure.crsProvenance` (copied when a polygon is attached).
- **GeoJSON export:** each feature's `properties.crsProvenance` includes the
  declared record, or `null` when none was recorded.

## UI

- **Mapping workspace → Coordinate reference system:** records provenance for the
  site geometry and monitoring wells.
- **Project workspace → Influence-area geometry & overlap check → Project
  coordinate provenance:** records provenance for mapped influence areas. When a
  polygon is attached to a structure, the project record is copied to that
  structure if it does not already have one.

## Database migration note

Migration `003` is additive (`ADD COLUMN IF NOT EXISTS`) and safe to apply on an
existing database. It has **not been executed** in this environment because
PostGIS is unavailable and migration `001` cannot complete. Spatial persistence
(including the new column) therefore remains **NOT TESTED** here. See
`docs/FINAL_VALIDATION_STATUS.md`.

## Scientific dependency

Declaring and validating provenance is a prerequisite for using mapped influence
areas in reports. A qualified hydrogeologist must approve the provenance records
and any external transformation; this document does not provide that approval.
