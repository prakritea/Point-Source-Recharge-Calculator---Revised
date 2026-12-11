# Data Dictionary

**Product:** Point Source Recharge Calculator (Waterloo Scale)  
**Last updated:** 2026-12-09

## 1. Storage surfaces

| Module | Browser key | Server storage | Purpose |
|---|---|---|---|
| GIS site | `gw-recharge-gis-site-v1` | Optional PostGIS (`recharge_sites`, `monitoring_wells`, `groundwater_measurements`) | Structure location, influence polygon, wells/measurements |
| Monitoring | `gw-monitoring-dataset-v1` | None by default | Well time series and rainfall fields |
| Rainfall | `gw-rainfall-dataset-v1` | None by default | Daily/monthly/annual rainfall entries |
| Multi-structure project | `gw-recharge-project-v1` | None by default | Structure counts and per-structure recharge inputs |
| Scenario set | `gw-scenario-set-v1` | None by default | What-if scenario definitions |
| Aquifer model | `gw-aquifer-model-v1` | None by default | Conceptual layered-aquifer parameters |
| MODFLOW config | `gw-modflow-config-v1` | None by default | Numerical model configuration |

Browser storage is local to the browser profile. It is not a backup, multi-user store, or audit trail.

## 2. Core calculation entities

### `MonitoringDataset`
Source: `src/types.ts`

| Field | Type | Unit / format | Notes |
|---|---|---|---|
| `id` | string | UUID-like | Client-generated identifier |
| `name` | string | text | Demonstration datasets include `DEMONSTRATION` and are excluded from auto-save |
| `wells` | `MonitoringWellSeries[]` | — | One entry per well |
| `constructionDate` | string \| null | `YYYY-MM-DD` | Used by before/after comparison |
| `createdAt` | string | ISO timestamp | Client timestamp |
| `updatedAt` | string | ISO timestamp | Client timestamp |

### `MonitoringWellSeries`

| Field | Type | Unit / format | Notes |
|---|---|---|---|
| `id` | string | UUID-like | Well identifier |
| `name` | string | text | Display name |
| `color` | string | hex color | Chart color |
| `measurementKind` | `depth_bgl` \| `elevation` | — | Datum/measurement type. Mixed kinds must not be averaged as raw magnitudes |
| `readings` | `MonitoringReading[]` | — | Time series |

### `MonitoringReading`

| Field | Type | Unit / format | Notes |
|---|---|---|---|
| `id` | string | UUID-like | Reading identifier |
| `date` | string | `YYYY-MM-DD` | Observation date |
| `value` | number | m | Depth below ground level when `depth_bgl`; elevation when `elevation` |
| `rainfallMm` | number \| null | mm | Optional co-recorded rainfall |

### `RainfallDataset` / `RainfallEntry`

| Field | Type | Unit / format | Notes |
|---|---|---|---|
| `id` | string | UUID-like | Identifier |
| `name` | string | text | Dataset name |
| `entries` | `RainfallEntry[]` | — | Rainfall records |
| `entry.date` | string | `YYYY-MM-DD`, `YYYY-MM-01`, or `YYYY-01-01` | Depends on `resolution` |
| `entry.amountMm` | number | mm | Recorded amount |
| `entry.resolution` | `daily` \| `monthly` \| `annual` | — | Aggregation should not double-count daily plus monthly/annual for the same period |
| `createdAt` / `updatedAt` | string | ISO timestamp | Client timestamps |

### `StructureProject` / `ProjectStructure`
Source: `src/lib/project.ts`, `src/types.ts`

| Field | Type | Unit / format | Notes |
|---|---|---|---|
| `project.id` | string | UUID-like | Project identifier |
| `project.name` | string | text | Demonstration projects include `DEMONSTRATION` and are excluded from auto-save |
| `project.structures` | `ProjectStructure[]` | — | Structure entries |
| `structure.category` | `StructureCategoryId` | enum | Recharge shaft, check dam, percolation tank, etc. |
| `structure.count` | number | count | Number of structures |
| `structure.rechargePerStructure` | number | m³/structure/year | User-supplied or imported estimate; not formula-derived by the project module |
| `structure.influencePolygon` | `GeoPolygon` \| null | GeoJSON polygon (optional) | Used only for geometric overlap detection; not used to compute volume |
| `structure.crsProvenance` | `CrsProvenance` \| null | provenance record | Declared source CRS for the attached polygon; copied from the project when attached |
| `project.crsProvenance` | `CrsProvenance` \| null | provenance record | Declared source CRS for mapped influence areas; never inferred |
| `project.review` | `HydrogeologistReview` \| null | record | Reviewer, date, status, notes, `overlapRule`, `overlapRuleStatus` |
| `project.createdAt` / `updatedAt` | string | ISO timestamp | Client timestamps |

Project total:

```text
Total = Σ (count × rechargePerStructure)
```

Structures may optionally carry an `influencePolygon` (GeoJSON). Geometry is computed in EPSG:4326 by Turf; the source CRS must be declared in `crsProvenance` and the app never infers it from coordinate values. When two structures both have valid polygons, geometric overlap area is computed with Turf and flagged with a warning. Overlap detection does **not** auto-adjust volumes; the reported total stays provisional until a reviewer records an approved `overlapRule`.

### `RechargeSite`
Source: `src/types.ts`, `src/lib/geo.ts`

| Field | Type | Unit / format | Notes |
|---|---|---|---|
| `id` | string | UUID-like | Site identifier |
| `name` | string | text | Site name |
| `structureLocation` | `LatLng` \| null | decimal degrees | Computed as EPSG:4326; source CRS declared in `crsProvenance` |
| `influencePolygon` | `GeoPolygon` \| null | GeoJSON-like polygon | Geodesic area via Turf in EPSG:4326 |
| `crsProvenance` | `CrsProvenance` \| null | provenance record | Declared CRS name, EPSG, units, source, transformation history, validation/approval |
| `wells` | `MonitoringWell[]` | — | Site wells |
| `createdAt` / `updatedAt` | string | ISO timestamp | Client timestamps |
| `well.location` | `LatLng` | WGS84 degrees | Latitude/longitude |
| `well.depth` | number \| undefined | m bgl | Optional well depth |
| `well.measurements` | `GroundwaterMeasurement[]` | — | Pre/post/other readings |
| `measurement.waterLevel` | number | m bgl | Depth below ground level |
| `measurement.season` | `pre` \| `post` \| `other` | — | Season classification |

## 3. Formation/reference values

`FORMATIONS` in `src/types.ts` contains specific-yield-like values. The code does not currently store publication, year, page, geographic applicability, or verification status. These must be treated as unverified reference material until checked against a primary source.

## 4. Data quality fields not yet implemented

The following are recommended and currently missing or partial:

- duplicate-reading detection (partial: duplicate dates are flagged for the selected well);
- outlier flags (partial: IQR screening is flagged for the selected well);
- missing-data/gap flags (partial: gaps over 90 days are flagged for the selected well);
- datum and unit enforcement per observation;
- data source/import provenance;
- observer/agency;
- measurement method;
- well coordinates and elevation datum;
- uncertainty / error bounds;
- audit trail for edits and deletes;
- project/tenant identifier;
- report inclusion/exclusion flags beyond the current demonstration guard.

## 5. Demonstration-data rule

Synthetic demonstration datasets are labelled `DEMONSTRATION` and are not automatically saved to browser storage. They must be explicitly loaded and must never be included in project reporting.

## 6. Current hardcoded defaults

| Value | Location | Status |
|---|---|---|
| `282600` m² | Previously in calculator defaults; now removed from calculator initial/reset state | Legacy sample value |
| `49514571` m² | Not found in source | Unresolved stale/deployment state |
| `0.0032`, `5`, `78`, `282600` | Explicit “load illustrative example” action only | Example, not project data |
| Aquifer preset K/Sy/thickness values | `src/lib/aquifer.ts` | Conceptual/illustrative; source verification required |
