# CGWB Reference Register

**Status:** Verification register — not a citation list.  
**Last updated:** 2026-12-09

## 1. Important warning

The repository contains formation names and specific-yield-like values presented in the interface as a CGWB reference. **No CGWB publication title, year, page, table number, or URL was verified during this code audit.**

Until each value is checked against a primary CGWB publication:

- do not describe the table as an official CGWB database;
- do not cite it as a regulatory basis;
- do not treat the values as approved defaults for a project;
- mark them `UNVERIFIED REFERENCE VALUE` in reports and presentations.

## 2. Values requiring verification

| Item | Current representation | Source in code | Verification status | Required evidence |
|---|---|---|---|---|
| Formation list | Alluvial/hard-rock formations with specific yield | `src/types.ts` `FORMATIONS` | UNVERIFIED | Publication, edition/year, table/page, applicable region |
| Specific yield values | Decimal values shown in dropdown/reference panel | `src/types.ts`; consumed by `src/components/FormationDropdown.tsx`, `src/components/ReferencePanel.tsx` | UNVERIFIED | Primary source for each value/range and applicability limits |
| “CGWB methodology” wording | UI/footer/marketing text | `src/App.tsx`, other UI files | UNVERIFIED | Identify exact CGWB document and section actually followed |
| Apportionment concept | Percentage of rise assigned to structures | `src/App.tsx`, tooltips | METHOD ASSUMPTION | Justify with project-specific reasoning; no verified CGWB default found in code |
| Area-of-influence basis | Manual or GIS polygon | `src/App.tsx`, `src/components/MappingWorkspace.tsx` | USER-DEFINED | Survey/GIS method, coordinate reference system, and delineation rationale |
| Aquifer preset properties | K, Sy, thickness per layer | `src/lib/aquifer.ts` | ILLUSTRATIVE | Site investigation, pumping tests, or cited regional studies |

## 3. Required verification workflow

For each value intended for operational use:

1. Obtain the primary CGWB publication (or other authoritative source).
2. Record title, author/agency, year, edition, table/figure/page, and URL/DOI where available.
3. Record the exact value, units, and geographical/aquifer applicability.
4. Note whether the value is a single value, range, or recommended default.
5. Have a qualified hydrogeologist approve its use for the project.
6. Enter the approved value in a project-specific reference table, not as a global silent default.

## 4. Safe interface language

Preferred:

> Reference values are indicative and must be verified against the cited source and project-specific aquifer conditions.

Avoid:

> Official CGWB values
> CGWB-approved recharge
> CGWB-compliant result

until verification is complete.

## 5. Recommended register fields

| Field | Required |
|---|---|
| Reference ID | Yes |
| Parameter | Yes |
| Value / range | Yes |
| Units | Yes |
| Formation / aquifer | Yes |
| Region applicability | Yes |
| Source title | Yes |
| Agency/author | Yes |
| Year/edition | Yes |
| Table/page/figure | Yes |
| URL/DOI | If available |
| Verification date | Yes |
| Verified by | Yes |
| Reviewer notes | Yes |
| Approved for project use? | Yes/No |

## 6. Current conclusion

The calculator’s arithmetic can be tested independently, but its built-in formation reference values are **not yet traceable**. They must remain labelled unverified until the register above is completed.

## 7. Worksheet status — 2026-12-10

`docs/templates/cgwb_verification_worksheet.csv` has been pre-populated with all 13 bundled formation values. Every row is
marked `UNVERIFIED` with `approved_for_project_use = No` and blank source fields. No CGWB title, year, table, page or URL
was verified or invented. See `docs/CGWB_REFERENCE_VERIFICATION.md` for the verification procedure.

**Status:** PENDING PRIMARY-SOURCE VERIFICATION.
