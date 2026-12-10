# Influence-Area Overlap and Double Counting

**Status:** Detection and screening metrics implemented; the overlap-to-volume rule is **PENDING HYDROGEOLOGICAL APPROVAL**.
**Last updated:** 2026-12-10
**Code:** `src/lib/project.ts`, `src/components/ProjectWorkspace.tsx`, `src/lib/geo.ts`

## 1. What is computed

When a project structure carries a WGS 84 GeoJSON influence polygon, the multi-structure workspace computes:

| Metric | Meaning |
|---|---|
| Structures with geometry | Count of structures that have a valid polygon |
| Unmapped structures | Structures with no valid polygon |
| Combined mapped area | Sum of the individual polygon areas |
| Pairwise overlap area | Sum of all detected pairwise intersection areas |
| Overlap detected | True when any pair exceeds the sliver threshold (≥1 m² and ≥0.1% of the smaller area) |

Detected overlaps are listed pair-by-pair with the intersecting area.

## 2. Important caveat on the overlap sum

The reported overlap area is a **sum of pairwise intersections**. Where three or more influence areas coincide, pairwise
sums can exceed the true union. The module therefore labels it a screening indicator and warns when multiple overlaps are
present. It is **not** a dilution factor and must not be converted directly into a reduced recharge volume.

## 3. What the tool deliberately does not do

- It does **not** subtract overlap from the project total.
- It does **not** apportion a shared volume to individual structures.
- It does **not** decide which structure receives credit for recharge in an overlap zone.

Volumes remain provisional until a defensible attribution method is approved. The project total is a sum of
user-supplied per-structure indicative storage changes, independent of the geometry check.

## 4. Hydrogeologist review record

The project workspace includes a **Hydrogeologist review record**:

| Field | Purpose |
|---|---|
| Reviewer | Name / affiliation of the reviewing hydrogeologist |
| Date | Review date |
| Status | `pending` / `reviewed` / `approved` / `not_required` |
| Notes | Attribution method, accepted assumptions, conditions |

The record changes the workspace badge (provisional → review recorded) but **never** alters the calculated volumes.

## 5. Required decision before overlap affects volumes

A hydrogeologist must approve one of:

1. a fixed attribution rule for shared influence areas;
2. a monitored method (e.g. pumping/recovery or tracer evidence) to apportion recharge;
3. a decision to report overlapping structures as a single combined capture zone.

Until then: flag, display, and require review — do not auto-adjust.

**Status:** Implemented detection; overlap-to-volume rule PENDING HYDROGEOLOGICAL VALIDATION.
