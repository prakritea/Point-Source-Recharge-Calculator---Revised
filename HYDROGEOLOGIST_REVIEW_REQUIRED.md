# Hydrogeologist Review Required

**Product:** Point Source Recharge Calculator (Waterloo Scale)  
**Status:** NOT APPROVED FOR OPERATIONAL SCIENTIFIC USE WITHOUT QUALIFIED REVIEW  
**Last updated:** 2026-12-09

## 1. Purpose

This document lists the scientific and regulatory decisions that cannot be resolved by software changes alone. A qualified hydrogeologist must review and sign off before outputs are used in design, compliance, investment, or public reporting.

## 2. Unresolved scientific questions

| ID | Issue | Current tool behaviour | Required decision / evidence | Status |
|---|---|---|---|---|
| H-01 | Meaning of `Q` | Called estimated storage change in revised UI | Approve exact terminology for reports | OPEN |
| H-02 | Assumed structure contribution | User enters 0–100%; decimals retained; out-of-range values show an error | Define a defensible method; prevent arbitrary values being treated as measured | OPEN |
| H-03 | Specific-yield values | Entered manually or chosen from unverified reference list | Verify source, scale, and applicability; approve site-specific Sy | OPEN |
| H-04 | Groundwater-level change basis | User enters a dated change; negative values are reported as a storage decline | Define required observation period, datum, and pre/post method; confirm unconfined water table | OPEN |
| H-05 | Area of influence | Manual or GIS polygon | Approve delineation method, minimum evidence, and overlap handling | OPEN |
| H-06 | Structure performance | Single generic formula | Decide whether structure type, clogging, sediment, and maintenance modify the estimate | OPEN |
| H-07 | Uncertainty | Point estimate only | Require ranges, sensitivity analysis, and reporting language | OPEN |
| H-08 | Attribution | Basic calculator implies per-structure result | Clarify that storage change is not automatically attributable recharge | OPEN |
| H-09 | Monitoring trend/seasonality | Descriptive statistics | Approve statistical methods, minimum record length, and significance thresholds | OPEN |
| H-10 | Rainfall correlation | Lagged correlation screening | Approve method and warn against causal interpretation | OPEN |
| H-11 | Before/after comparison | Year-based screening | Approve confounder treatment, control wells, rainfall adjustment, and attribution limits | OPEN |
| H-12 | Multi-structure totals | Sum of user-entered values, marked provisional until overlap review is recorded; geometric overlap auto-detected when influence polygons are attached (volumes not auto-adjusted) | Define overlap, interaction, and double-counting rules, including how overlapping area maps to volume | OPEN |
| H-13 | CGWB reference values | Labelled indicative/unverified; custom and low/base/high site-specific range modes available | Verify publications and usage rights; approve or remove | OPEN |
| H-14 | MODFLOW use | UI displays `Local setup required`; hosted API unavailable and no benchmark passed | Approve local setup, benchmark, calibration, boundary conditions, convergence, and mass balance | OPEN |
| H-15 | Report wording | Partly revised | Approve final wording for professional reports | OPEN |
| H-16 | Rainfall-event validation | One-event module reconciles inflow, meter, overflow, bore entry and Sy-based storage change separately; never auto-validates; downloadable report | Approve the water-balance method, required field records, runoff/contribution assumptions, and whether any event may be called "validated" | OPEN |
| H-17 | Hydrograph comparison | Nearby vs control pre/post rise with rainfall/pumping overlays; flags stated as association, not causation | Approve attribution logic, window lengths, confounder treatment (pumping, barometric, tidal), and reporting language | OPEN |
| H-18 | Overlap attribution rule | Combined and pairwise overlap area displayed; volumes never auto-adjusted; hydrogeologist review record persisted | Approve whether/how overlapping influence areas reduce or apportion recharge, and how to handle 3+ coincident areas | OPEN |
| H-19 | Event vs storage change relationship | Metered bore entry and Sy-based storage change reported separately and never assumed equal | Approve how bore entry should be reconciled with groundwater response for reporting | OPEN |
| H-20 | Coordinate reference system provenance | CRS name, EPSG, units, source, transformation history, validation and approval are recorded per site/project; geometry is computed in EPSG:4326; CRS is never inferred from coordinate values | Approve provenance records for each geometry source and confirm any external transformation | OPEN |

## 3. Mandatory disclosure language

Until approved, reports must include:

> This output is an indicative groundwater storage-change estimate under user-supplied assumptions. It is not measured recharge, not proof of structure-attributable recharge, and not a regulatory determination. It requires review by a qualified hydrogeologist and field validation.

## 4. Review checklist

- [ ] Formula and units confirmed.
- [ ] `Sy` source and applicability confirmed.
- [ ] Water-level change measurement period and datum confirmed.
- [ ] Confined vs unconfined aquifer condition confirmed (specific yield applies to an unconfined water table).
- [ ] Assumed structure contribution justified.
- [ ] Nearby/control-well hydrographs, rainfall, pumping, and pre-event trend reviewed.
- [ ] One monitored rainfall event reconciled against a water balance before DPR use.
- [ ] Influence area source and delineation method documented.
- [ ] CRS provenance declared, validated, and approved for every mapped geometry (CRS never inferred from coordinates).
- [ ] Rainfall-event record source and data approval status recorded.
- [ ] Structure type and condition considered.
- [ ] Uncertainty/sensitivity addressed.
- [ ] Monitoring and rainfall methods reviewed.
- [ ] Before/after comparison confounders reviewed.
- [ ] Multi-structure overlap/double-counting reviewed (geometric overlaps flagged by the tool); project total no longer treated as provisional.
- [ ] Recharge-bore/PRB event reconciliation kept separate from the storage-change total.
- [ ] CGWB/reference values verified or removed.
- [ ] MODFLOW claims match actual engine and calibration state.
- [ ] Report wording approved.
- [ ] Demonstration data excluded from reporting.
- [ ] Reviewer name, qualification, signature, and date recorded.

## 5. Sign-off

| Role | Name | Qualification | Decision | Date |
|---|---|---|---|---|
| Hydrogeologist reviewer |  |  |  |  |
| Project lead |  |  |  |  |
| Quality reviewer |  |  |  |  |

**Overall status:** PENDING HYDROGEOLOGICAL VALIDATION.

## 6. Completion dependencies

Exact prerequisites for closing CGWB verification, the MODFLOW benchmark, and this
sign-off are defined in `docs/templates/FINAL_VALIDATION_DEPENDENCIES.md`. The
sign-off record template is `docs/templates/HYDROGEOLOGICAL_SIGN_OFF.md`.
