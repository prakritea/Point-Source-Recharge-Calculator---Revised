# Hydrograph Comparison

**Status:** Implemented screening comparison; **not** a causal attribution tool.
**Last updated:** 2026-12-10
**Code:** `src/lib/hydrograph.ts`, `src/components/HydrographComparison.tsx`, tab "Hydrograph"

## 1. Purpose

Compare the groundwater response near a recharge structure with a control well over a pre/post-event window, and
overlay rainfall and pumping records where available. The goal is to help a reviewer judge whether a local rise is
distinguishable from background change — not to prove the structure caused it.

## 2. Inputs

| Series | Format | Use |
|---|---|---|
| Nearby well | `date,value` | Structure-adjacent water level |
| Control well | `date,value` | Background / unaffected well |
| Rainfall | `date,mm` | Wet/dry context |
| Pumping | `date,value` | Abstraction context |

- Dates must be `YYYY-MM-DD`.
- Choose the level datum: depth below ground or elevation.
- Set pre-event and post-event windows in days around the event date.

## 3. Calculations

- Pre-event average and post-event average for nearby and control wells within their windows.
- Rise = before − after for depth-below-ground; after − before for elevation.
- **Control-adjusted nearby rise** = nearby rise − control rise.
- Rainfall and pumping are summed for the pre and post windows in their supplied units.

Rainfall and pumping are **not** converted to a recharge volume here. They appear as overlays on separate scales.

## 4. Flags and limitations

The module warns when a series has too few readings before or after the event, when no control well is available, or when
no rainfall/pumping context is supplied. Its stated limitations:

- Association is not causation. Other abstractions, recharge, barometric effects, tides and pumping may explain a rise.
- Pre/post averages are simple window means; they do not prove a structure effect.
- Rainfall/pumping sums remain in their supplied units.

The control-adjusted difference is a screening aid only. It does not replace a proper time-series analysis or a calibrated
groundwater model.

## 5. Demonstrations

The "Load synthetic demo" action fills clearly illustrative values and is labelled synthetic. Replace every value with
surveyed records before reporting.

**Status:** Implemented and unit-tested arithmetic; causal interpretation PENDING HYDROGEOLOGICAL VALIDATION.
