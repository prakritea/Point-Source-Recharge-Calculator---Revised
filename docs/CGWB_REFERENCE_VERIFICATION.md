# CGWB Reference Verification

**Status:** Worksheet prepared; **all values UNVERIFIED**.
**Last updated:** 2026-12-10
**Worksheet:** `docs/templates/cgwb_verification_worksheet.csv`
**Register:** `CGWB_REFERENCE_REGISTER.md`

## 1. What was done

The verification worksheet was pre-populated with every specific-yield value currently bundled in the application
(`src/types.ts` → `FORMATIONS`). Each row is marked `UNVERIFIED` and `approved_for_project_use = No`, with the source
columns intentionally left blank.

## 2. What was not done — and why

No CGWB publication title, year, table number, page or URL was **verified** in this build, and none was invented. The
original source document for each value has not been identified here. Filling in a plausible-looking citation would be
fabrication, so those fields remain blank until a reviewer checks a real primary source.

## 3. Formation values awaiting verification

| Formation | Bundled value (fraction) |
|---|---|
| Sandy Alluvium | 0.16 |
| Silty Alluvium | 0.10 |
| Clayey Alluvium | 0.06 |
| Weathered Granite/Gneiss/Schist — low clay | 0.03 |
| Weathered Granite/Gneiss/Schist — significant clay | 0.015 |
| Weathered or Vesicular, Jointed Basalt | 0.02 |
| Laterite | 0.025 |
| Sandstone | 0.03 |
| Quartzite | 0.015 |
| Limestone | 0.02 |
| Karstified Limestone | 0.08 |
| Phyllites / Shales | 0.015 |
| Massive Poorly Fractured Rock | 0.003 |

## 4. How to verify a value

For each row, record in the worksheet:

1. Exact source title and publishing agency (e.g. CGWB report).
2. Year / edition.
3. Table, page or figure where the value appears.
4. URL or DOI if available.
5. Region and aquifer conditions the value applies to.
6. Whether the value is a range or a single number.
7. Verifier name and date.
8. `approved_for_project_use` = Yes only after the primary source has been checked.

## 5. Rules

- Keep the UI label "indicative reference values — unverified" until a row is verified.
- Do not describe the table as an official CGWB database.
- Do not cite any value as a regulatory basis.
- Prefer a site-specific Sy value or a measured low/base/high range where available.

## 6. Current conclusion

Arithmetic is testable; the built-in formation values are **not traceable** yet. They remain unverified reference inputs.

**Status:** PENDING PRIMARY-SOURCE VERIFICATION.
