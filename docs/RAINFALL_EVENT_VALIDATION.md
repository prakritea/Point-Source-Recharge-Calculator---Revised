# Rainfall-Event Validation

**Status:** Implemented module; **not** a validation certificate. Field use is **pending hydrogeological review**.
**Last updated:** 2026-12-10
**Code:** `src/lib/rainfallEvent.ts`, `src/components/RainfallEventValidation.tsx`, tab "Event Validation"
**Template:** `docs/templates/rainfall_event_field_sheet.csv`

## 1. Purpose

Reconcile a single monitored rainfall/runoff event for one recharge structure. The module keeps each water-balance
component separate instead of assuming that all incoming water enters the aquifer.

It answers, transparently:

- how much water was available (rainfall × catchment × runoff, or measured inflow);
- how much passed through a flow meter;
- how much overflowed or was lost;
- how much net volume entered the recharge bore;
- what bore acceptance capacity was tested;
- what groundwater-level response was observed at the structure, a nearby well and a control well;
- what indicative aquifer storage change follows from Sy × rise × area × assumed contribution.

## 2. Components (never collapsed into one number)

| Component | Source | Notes |
|---|---|---|
| Available inflow (L) | rainfall mm × catchment m² × runoff coefficient, or L/s × duration | Runoff coefficient is an assumption unless measured |
| Metered volume (L) | totaliser end − start | Never infer a zero start; end < start is an error |
| Overflow (L) | field reading | Must be entered as 0 only if none occurred |
| Other losses (L) | field reading | Optional |
| Net entering bore (L) | metered − overflow − losses | Flagged if negative |
| Theoretical acceptance (L) | tested rate L/s × duration | Screening estimate, not a field guarantee |
| Filter-media capacity (L) | separately reported | Not net aquifer storage |
| Indicative storage change (m³) | Sy × (rise × contribution/100) × area | Depends on datum and monitoring |

Metered bore entry and estimated aquifer storage change are reported separately and are **not** assumed equal.

## 3. Water-level handling

- Choose the datum explicitly: **depth below ground** (rise = before − after) or **elevation** (rise = after − before).
- Do not mix wells measured on different datums.
- The control-adjusted nearby rise (nearby − control) is shown to help separate a structure effect from regional change,
  but it is still an association, not proof of causation.

## 4. Status categories

| Status | Meaning |
|---|---|
| `Incomplete` | Measured records required for review are missing |
| `Flagged` | An inconsistency must be resolved (e.g. reversed meter, negative balance, invalid Sy/area/contribution) |
| `Ready for human review` | All required measured fields present and no errors — **not validated** |
| `Reviewed by user` | A named reviewer and date were entered — records review only |

The module never sets a "validated" status automatically. A groundwater-level rise on its own is not evidence that the
structure caused it.

## 5. Field-sheet template

`docs/templates/rainfall_event_field_sheet.csv` carries the standard two-row import (header + one event row). Import maps
the recognised columns and leaves unmapped fields (nearby/control wells, Sy, contribution) for manual entry. Columns:
`event_id, site_name, structure_id, timezone, interval_start, interval_end, interval_minutes, input_mode, rainfall_mm,
catchment_area_m2, inflow_lps, meter_start_l, meter_end_l, overflow_l, pit_area_m2, pit_max_depth_m, pit_initial_depth_m,
filter_area_m2, baseline_head_m, bore_conductance_lps_per_m, bore_cap_lps, filter_layers, water_level_pre_m,
water_level_post_m, water_level_datum, well_id, well_distance_m, notes`.

## 6. Report

"Validation report" downloads a Markdown record containing status, measured vs calculated values, separate balance
components, groundwater response, assumptions, flags and the human-review fields. It states explicitly that it does not
certify scientific validation.

## 7. What this module does not do

- It does not establish that all rainfall became recharge.
- It does not convert overlap or bore entry into net storage automatically.
- It does not calibrate a recharge coefficient.
- It does not replace the field data itself, a water balance reviewed by a hydrogeologist, or a calibrated model.

## 8. Required before operational use

- Actual monitored event records for each structure.
- A conceptual site model and defensible runoff/contribution assumptions.
- A nearby and a control well on the same datum.
- Hydrogeologist sign-off recorded in `HYDROGEOLOGIST_REVIEW_REQUIRED.md`.

**Overall status:** Implemented and unit-tested arithmetic; **PENDING HYDROGEOLOGICAL VALIDATION**.
