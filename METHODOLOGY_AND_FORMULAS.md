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
| `Net rise` | Net annual groundwater-level rise | m/year | Groundwater-level change used for the assessment. The source (observed, assumed, or derived from pre/post readings) must be documented. |
| `Apportionment` | Recharge-structure apportionment | % (0–100) | User-assigned share of the net rise attributed to the structure(s). This is an assumption, not a measured quantity. |
| `Hr` | Apportioned groundwater-level rise | m/year | `Net rise × Apportionment / 100`. |
| `A` | Area of influence | m² | Plan area over which the rise is assumed to apply. Source may be manual or a GIS polygon. |
| `Q` | Estimated groundwater storage change | m³/year | `Sy × Hr × A`. Reported as indicative storage change under the stated assumptions. |

## 3. Implemented equations

```text
Hr = Net rise × Apportionment / 100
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
- `Net rise` must be finite and at least 0.
- `Apportionment` must be between 0 and 100 inclusive.
- `Area of influence` must be finite and greater than 0.
- Invalid or missing inputs yield no calculated output.

## 5. Required provenance for professional use

For each reported calculation, record:

- project/site name and location;
- calculation date and preparer;
- aquifer unit and basis for `Sy`;
- measurement period, method, datum, and units for groundwater-level rise;
- basis for the apportionment assumption;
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
- A single groundwater-level rise value may not represent the influence area uniformly.
- Apportionment can materially change the result and is not objectively measured by this tool.
- Influence-area geometry and overlap between structures are not automatically validated for double-counting.
- Pumping, evapotranspiration, lateral flow, recharge from other sources, and boundary conditions are not represented in the basic calculation.
- Observed water-level change is not, by itself, proof of structure performance.
- Long-term climate variability and land-use change are not separated by the basic calculator.

## 8. Monitoring and rainfall analyses

Monitoring and rainfall modules provide descriptive statistics, trend/seasonal summaries, lag correlation, and before/after comparisons. These are screening tools and do not establish causation. Known method risks are documented in `ENGINEERING_AUDIT.md`.

## 9. MODFLOW / numerical model lab

The Model Lab can call a local Python/MODFLOW bridge. Depending on local configuration, the engine may be:

- `MODFLOW 6 / FloPy` when FloPy and the MODFLOW 6 executable are available;
- a NumPy/SciPy finite-difference screening preview otherwise.

The preview is not a calibrated MODFLOW model and must not be presented as such. Users must check engine status, convergence, mass balance, and boundary-condition assumptions before using results.

## 10. Tests

`npm test` runs unit tests in `scripts/recharge.test.ts`, covering:

- `Hr` calculation;
- `Q` calculation and unit conversions;
- rejection of invalid `Sy`, negative rise, invalid apportionment, and non-positive area;
- explicit behaviour at the legacy `49,514,571 m²` area value (a much larger result; the pure calculation does not substitute `282600`).

Passing tests verify arithmetic only. They do **not** validate hydrogeological assumptions.

## 11. Reference status

Formation/reference values currently shown in the interface must not be cited as verified CGWB values until their publication details are confirmed. See `CGWB_REFERENCE_REGISTER.md`.
