# Methodology and Formulas

**Product:** Point Source Recharge Calculator (Waterloo Scale)  
**Status:** Screening / indicative storage-change estimate. **Not** measured recharge, **not** attribution, and **not** a substitute for site investigation or qualified hydrogeological review.  
**Last updated:** 2026-12-09

## 1. Purpose and scope

This calculator provides a transparent, auditable estimate of groundwater storage change associated with a recharge structure or a defined area of influence.

It is intended for:

- preliminary screening of recharge-structure proposals;
- comparing user-defined assumptions;
- checking plausibility of field or model-derived values;
- education and stakeholder discussion.

It is **not** intended to establish compliance, entitlement, credit, or actual recharge attributable to a structure without further field evidence, a defensible conceptual site model, and professional review.

## 2. Definitions

| Symbol | Term | Unit | Meaning in this tool |
|---|---|---|---|
| `Sy` | Specific yield | dimensionless (0–1) | Drainable pore volume per unit aquifer volume, entered as a decimal (e.g. `0.16`, not `16`). |
| `Δh` | Groundwater-level change over the measurement period | m | Observed change between the measurement start and end dates. A negative value is a water-level decline and is reported as a storage decline. |
| `Contribution` | Assumed structure contribution | % (0–100) | User-assigned share of `Δh` attributed to the structure(s). This is an assumption unless supported by monitoring, not a measured quantity. Decimal values are retained. |
| `Hr` | Apportioned groundwater-level change | m | `Δh × assumed contribution / 100`. |
| `A` | Area of influence | m² | Plan area over which the change is assumed to apply. Source may be manual or a GIS polygon. |
| `Q` | Indicative groundwater storage change | m³ for the selected period | `Sy × Hr × A`. Reported as indicative storage change under the stated assumptions. Use m³/year only when the input represents a full year. |

## 3. Implemented equations

```text
Hr = Δh × assumed contribution / 100
Q  = Sy × Hr × A
```

Volume conversions:

```text
Litres        = Q × 1,000
Million litres = Litres / 1,000,000
```

Reference implementation: `src/lib/recharge.ts`.

## 4. Input validation implemented in code

- `Sy` must be a finite number greater than 0 and at most 1.
- `Δh` must be finite. Negative values are accepted and reported as a storage decline; they are not replaced by zero.
- Measurement start and end dates are required, and the end date must be after the start date.
- The aquifer condition must be unconfined for this specific-yield calculation. A confined pressure-head rise is rejected.
- The assumed structure contribution must be between 0 and 100 inclusive. Decimal values (for example, 25.5%) are retained; values outside the range show an error and are not silently clamped.
- `Area of influence` must be finite and greater than 0.
- Invalid or missing inputs yield no calculated output.

## 5. Required provenance for professional use

For each reported calculation, record:

- project/site name and location;
- calculation date and preparer;
- aquifer unit and basis for `Sy`;
- measurement start and end dates, method, datum, and units for groundwater-level change;
- aquifer condition (unconfined water table is required for `Sy`);
- basis for the assumed structure contribution, including nearby/control-well hydrographs, rainfall, pumping, and pre-event trend;
- evidence that the water-level change is averaged over the mapped area rather than taken from the maximum rise in a single bore;
- area source: manual survey, GIS polygon, or other documented method;
- any quality-control exclusions;
- reviewer and review date.

The calculator does not yet enforce all provenance fields; this is a documented gap (see `ENGINEERING_AUDIT.md`).

## 6. Interpretation boundary

The output must not be described as:

- “recharge caused by the structure”;
- “measured recharge”;
- “CGWB-approved recharge”;
- “recharge credit”;
- “proof of groundwater improvement”.

Acceptable wording:

> Indicative groundwater storage change under stated assumptions. Requires hydrogeological validation before use in design, reporting, or regulatory submissions.

## 7. Hydrogeological limitations

- Specific yield is scale-dependent and should be justified for the aquifer volume affected.
- A single groundwater-level change value may not represent the influence area uniformly. Use the average change across mapped wells, not the maximum rise in one bore.
- The assumed structure contribution can materially change the result and is not objectively measured by this tool.
- Influence-area geometry is optional per structure. When polygons are attached, geometric overlap between structures is detected and flagged, but volumes are not auto-adjusted. Project totals therefore remain provisional until overlaps are reviewed and the double-counting/attribution rule is approved.
- Pumping, evapotranspiration, lateral flow, recharge from other sources, and boundary conditions are not represented in the basic calculation.
- Observed water-level change is not, by itself, proof of structure performance.
- Long-term climate variability and land-use change are not separated by the basic calculator.

## 8. Monitoring and rainfall analyses

Monitoring and rainfall modules provide descriptive statistics, trend/seasonal summaries, lag correlation, and before/after comparisons. These are screening tools and do not establish causation. Known method risks are documented in `ENGINEERING_AUDIT.md`.

## 9. MODFLOW / numerical model lab

The Model Lab requires local setup. The hosted/public Python/MODFLOW API is not operational (the live review returned HTTP 404), and no benchmark simulation has passed. The interface therefore displays **Local setup required** instead of claiming a validated model.

Depending on local configuration, the engine may be:

- `MODFLOW 6 / FloPy` when FloPy and the MODFLOW 6 executable are available locally;
- a NumPy/SciPy finite-difference screening preview otherwise.

The preview is not a calibrated MODFLOW model and must not be presented as such. Users must complete local setup, run a benchmark, and check convergence, mass balance, and boundary-condition assumptions before using results. A separate recharge-bore/PRB event reconciliation panel reports filter-media capacity, metered volume entering the bore, and estimated aquifer storage change independently; it does not merge them into one "recharge" figure.

## 10. Tests

`npm test` runs unit tests in `scripts/recharge.test.ts`, covering:

- `Hr` calculation;
- `Q` calculation and unit conversions;
- retention of decimal contribution values (for example, 25.5% gives 510 m³ for the review example, not 500 m³);
- reporting of negative water-level change as a negative storage change (decline), not zero recharge;
- rejection of invalid `Sy`, invalid contribution, and non-positive area;
- explicit behaviour at the legacy `49,514,571 m²` area value (a much larger result; the pure calculation does not substitute `282600`).

Passing tests verify arithmetic only. They do **not** validate hydrogeological assumptions.

## 11. Reference status

Formation/reference values currently shown in the interface are labelled as indicative reference values and must not be cited as verified CGWB values until their publication details are confirmed. See `CGWB_REFERENCE_REGISTER.md`. Users who need site-specific work should enter a measured value or a measured low/base/high range in Custom mode.

## 12. Rainfall-event, overlap and hydrograph modules (2026-12-10)

### 12.1 Rainfall-event water balance

The event module keeps independent quantities rather than assuming all inflow becomes recharge:

```text
Available inflow (L)      = rainfall (mm) × catchment (m²) × runoff coefficient
                          or inflow (L/s) × duration (s)
Metered volume (L)        = meter end − meter start
Net entering bore (L)     = metered − overflow − other losses
Theoretical acceptance(L) = tested acceptance rate (L/s) × duration (s)
Storage change (m³)       = Sy × (rise × contribution/100) × influence area
```

A negative net entering the bore, reversed meter, or invalid Sy/area/contribution is flagged as an error, not clamped.
Bore entry and storage change are reported separately. No "validated" status is set by the software.

### 12.2 Influence-area overlap

Pairwise polygon intersections are computed with Turf. Combined mapped area is the sum of individual polygon areas; the
overlap figure is the sum of pairwise intersections and is a screening indicator only. Where three or more polygons
coincide, pairwise sums can exceed the union. Volumes are **not** reduced until an attribution method is approved.

### 12.3 Hydrograph comparison

```text
rise              = before − after           (depth below ground)
                  = after − before           (elevation)
control-adjusted  = nearby rise − control rise
```

Pre/post averages use the selected window in days. Rainfall and pumping are summed in their supplied units and overlaid;
they are not converted to recharge here. Association is not causation.

All three modules are implemented and arithmetic-tested; their scientific interpretation remains **PENDING
HYDROGEOLOGICAL VALIDATION**.
