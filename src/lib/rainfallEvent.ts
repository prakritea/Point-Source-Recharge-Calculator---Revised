// Rainfall-event water-balance validation.
//
// This module reconciles ONE monitored rainfall/runoff event. It deliberately
// never assumes that all incoming water enters the aquifer and never marks an
// event "validated" — validation requires monitoring records AND human review.
// See docs/RAINFALL_EVENT_VALIDATION.md.

export type WaterLevelKind = 'depth_bgl' | 'elevation';
export type EventInputMode = 'measured_inflow' | 'rainfall';
export type DataApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface RainfallEventInput {
  eventId: string;
  siteName: string;
  structureId: string;
  inputMode: EventInputMode;
  durationMinutes: number | null;

  // Provenance and approval of the event record (recorded explicitly)
  eventRecordSource?: string; // e.g. "field sheet", "SCADA export", "gauge log"
  dataApprovalStatus?: DataApprovalStatus;
  dataApprovedBy?: string;
  dataApprovalDate?: string;

  // Measured inflow mode
  inflowRateLps: number | null;

  // Rainfall mode
  rainfallDepthMm: number | null;
  catchmentAreaM2: number | null;
  runoffCoefficient: number | null; // assumption unless measured

  // Flow meter (interval volume via totaliser boundaries)
  meterStartL: number | null;
  meterEndL: number | null;
  overflowL: number | null;
  otherLossesL: number | null;

  // Tested bore acceptance
  acceptanceRateLps: number | null;
  acceptanceDurationMinutes: number | null;

  // Filter media (reported separately)
  filterMediaCapacityL: number | null;

  // Groundwater levels (same datum before/after)
  waterLevelKind: WaterLevelKind;
  waterLevelBeforeM: number | null;
  waterLevelAfterM: number | null;
  nearbyWellBeforeM: number | null;
  nearbyWellAfterM: number | null;
  controlWellBeforeM: number | null;
  controlWellAfterM: number | null;

  specificYield: number | null;
  areaInfluenceM2: number | null;
  apportionmentPct: number | null;

  // Human review acknowledgement (never automatic)
  reviewedBy?: string;
  reviewDate?: string;
  reviewNotes?: string;
}

export type EventFlagLevel = 'error' | 'warning' | 'info';

export interface EventFlag {
  level: EventFlagLevel;
  message: string;
}

export type EventStatus = 'flagged' | 'incomplete' | 'ready_for_review' | 'reviewed_by_user';

export interface EventClassifiedValue {
  label: string;
  value: number;
  unit: 'L' | 'm³' | 'm' | 'mm';
}

export interface RainfallEventResult {
  status: EventStatus;
  statusLabel: string;
  availableInflowL: number | null;
  meteredL: number | null;
  netEnteringBoreL: number | null;
  theoreticalAcceptanceL: number | null;
  overflowL: number | null;
  otherLossesL: number | null;
  filterMediaCapacityL: number | null;
  siteRiseM: number | null;
  nearbyRiseM: number | null;
  controlRiseM: number | null;
  controlAdjustedRiseM: number | null;
  storageChangeM3: number | null;
  measured: EventClassifiedValue[];
  calculated: EventClassifiedValue[];
  assumptions: string[];
  flags: EventFlag[];
  balanceNote: string;
}

function secs(minutes: number | null): number | null {
  return minutes !== null && Number.isFinite(minutes) && minutes > 0 ? minutes * 60 : null;
}

export function riseFromLevels(
  kind: WaterLevelKind,
  before: number | null,
  after: number | null
): number | null {
  if (before === null || after === null) return null;
  if (!Number.isFinite(before) || !Number.isFinite(after)) return null;
  // depth below ground: a smaller depth after the event means the water table rose.
  return kind === 'depth_bgl' ? before - after : after - before;
}

function average(values: (number | null)[]): number | null {
  const valid = values.filter((v): v is number => v !== null && Number.isFinite(v));
  if (valid.length === 0) return null;
  return valid.reduce((a, b) => a + b, 0) / valid.length;
}

export function computeRainfallEvent(input: RainfallEventInput): RainfallEventResult {
  const flags: EventFlag[] = [];
  const assumptions: string[] = [];

  const durationSeconds = secs(input.durationMinutes);
  if (durationSeconds === null) {
    flags.push({ level: 'error', message: 'Event duration is required and must be greater than zero.' });
  }

  let availableInflowL: number | null = null;
  if (input.inputMode === 'measured_inflow') {
    if (input.inflowRateLps === null) {
      flags.push({ level: 'error', message: 'Measured-inflow mode requires an inflow rate (L/s).' });
    } else if (durationSeconds !== null) {
      availableInflowL = input.inflowRateLps * durationSeconds;
    }
  } else {
    if (input.rainfallDepthMm === null || input.catchmentAreaM2 === null) {
      flags.push({
        level: 'error',
        message: 'Rainfall mode requires rainfall depth (mm) and catchment area (m²).',
      });
    } else {
      const runoff = input.runoffCoefficient;
      if (runoff === null) {
        flags.push({
          level: 'warning',
          message: 'Runoff coefficient not supplied; runoff is assumed to be 100% of rainfall on the catchment.',
        });
        assumptions.push('Runoff coefficient = 1.0 (all rainfall on the catchment becomes available inflow).');
      } else {
        assumptions.push(`Runoff coefficient = ${runoff} (user-supplied, not measured by this tool).`);
      }
      availableInflowL = input.rainfallDepthMm * input.catchmentAreaM2 * (runoff ?? 1);
    }
  }

  // Meter boundaries: subtract consecutive totaliser readings; never infer zero.
  let meteredL: number | null = null;
  if (input.meterStartL !== null && input.meterEndL !== null) {
    if (input.meterEndL < input.meterStartL) {
      flags.push({
        level: 'error',
        message: 'Meter end reading is below the meter start reading; check the totaliser readings.',
      });
    } else {
      meteredL = input.meterEndL - input.meterStartL;
    }
  } else {
    flags.push({
      level: 'warning',
      message: 'Meter start/end readings missing; actual volume through the meter cannot be verified.',
    });
  }

  const overflowL = input.overflowL ?? 0;
  const otherLossesL = input.otherLossesL ?? 0;
  if (meteredL !== null && input.overflowL === null) {
    flags.push({
      level: 'warning',
      message: 'Overflow not recorded; set overflow (including zero if truly none) to trust the bore entry balance.',
    });
  }

  let netEnteringBoreL: number | null = null;
  if (meteredL !== null) {
    netEnteringBoreL = meteredL - overflowL - otherLossesL;
    if (netEnteringBoreL < 0) {
      flags.push({
        level: 'error',
        message: 'Overflow plus other losses exceed the metered volume; the water balance is inconsistent.',
      });
    }
  }

  const acceptanceSeconds = secs(input.acceptanceDurationMinutes ?? input.durationMinutes);
  let theoreticalAcceptanceL: number | null = null;
  if (input.acceptanceRateLps !== null && acceptanceSeconds !== null) {
    theoreticalAcceptanceL = input.acceptanceRateLps * acceptanceSeconds;
  } else if (input.acceptanceRateLps === null) {
    flags.push({
      level: 'warning',
      message: 'Tested bore acceptance rate not supplied; theoretical acceptance cannot be estimated.',
    });
  }

  if (
    meteredL !== null &&
    availableInflowL !== null &&
    meteredL > availableInflowL * 1.001
  ) {
    flags.push({
      level: 'warning',
      message: 'Metered volume exceeds the available inflow; re-check the meter readings and duration.',
    });
  }

  if (
    netEnteringBoreL !== null &&
    theoreticalAcceptanceL !== null &&
    netEnteringBoreL > theoreticalAcceptanceL * 1.001
  ) {
    flags.push({
      level: 'warning',
      message: 'Net volume entering the bore exceeds the tested acceptance capacity for this duration.',
    });
  }

  const siteRiseM = riseFromLevels(input.waterLevelKind, input.waterLevelBeforeM, input.waterLevelAfterM);
  const nearbyRiseM = riseFromLevels(input.waterLevelKind, input.nearbyWellBeforeM, input.nearbyWellAfterM);
  const controlRiseM = riseFromLevels(input.waterLevelKind, input.controlWellBeforeM, input.controlWellAfterM);
  const controlAdjustedRiseM =
    nearbyRiseM !== null && controlRiseM !== null ? nearbyRiseM - controlRiseM : null;

  if (siteRiseM === null) {
    flags.push({
      level: 'warning',
      message: 'Site groundwater levels before/after are missing; indicative storage change cannot be computed.',
    });
  }
  if (nearbyRiseM === null) {
    flags.push({ level: 'warning', message: 'Nearby-well levels before/after are missing.' });
  }
  if (controlRiseM === null) {
    flags.push({
      level: 'warning',
      message: 'Control-well levels before/after are missing; confounding cannot be separated from structure effect.',
    });
  }

  // Use the average rise over the mapped area. If a mapped-area average is not
  // supplied, fall back to the site value, then the nearby well; never the max.
  const representativeRise = average([siteRiseM, nearbyRiseM]);
  let storageChangeM3: number | null = null;
  if (
    representativeRise !== null &&
    input.specificYield !== null &&
    input.areaInfluenceM2 !== null &&
    input.apportionmentPct !== null
  ) {
    if (input.specificYield <= 0 || input.specificYield > 1) {
      flags.push({ level: 'error', message: 'Specific yield must be a decimal between 0 and 1.' });
    } else if (input.areaInfluenceM2 <= 0) {
      flags.push({ level: 'error', message: 'Influence area must be greater than 0 m².' });
    } else if (input.apportionmentPct < 0 || input.apportionmentPct > 100) {
      flags.push({ level: 'error', message: 'Assumed contribution must be between 0% and 100%.' });
    } else {
      storageChangeM3 =
        input.specificYield * ((representativeRise * input.apportionmentPct) / 100) * input.areaInfluenceM2;
      assumptions.push(
        `Assumed structure contribution = ${input.apportionmentPct}% of the observed rise (must be justified with monitoring).`
      );
    }
  } else {
    flags.push({
      level: 'warning',
      message: 'Specific yield, influence area and/or assumed contribution missing; storage change not computed.',
    });
  }

  if (storageChangeM3 !== null && netEnteringBoreL !== null) {
    flags.push({
      level: 'info',
      message:
        'Metered bore entry and estimated aquifer storage change are reported separately and are not assumed equal.',
    });
  }

  // Required measured evidence for a human to even consider review.
  const required: { present: boolean; label: string }[] = [
    { present: Boolean(input.eventRecordSource && input.eventRecordSource.trim()), label: 'event record source' },
    { present: input.durationMinutes !== null, label: 'event duration' },
    {
      present:
        input.inputMode === 'measured_inflow'
          ? input.inflowRateLps !== null
          : input.rainfallDepthMm !== null && input.catchmentAreaM2 !== null && input.runoffCoefficient !== null,
      label: input.inputMode === 'measured_inflow' ? 'inflow rate' : 'rainfall, catchment and runoff',
    },
    { present: input.meterStartL !== null && input.meterEndL !== null, label: 'meter start/end' },
    { present: input.overflowL !== null, label: 'overflow' },
    { present: input.acceptanceRateLps !== null, label: 'tested bore acceptance' },
    { present: siteRiseM !== null, label: 'site before/after water levels' },
    { present: nearbyRiseM !== null, label: 'nearby-well before/after levels' },
    { present: controlRiseM !== null, label: 'control-well before/after levels' },
    { present: input.specificYield !== null, label: 'specific yield' },
    { present: input.areaInfluenceM2 !== null, label: 'influence area' },
    { present: input.apportionmentPct !== null, label: 'assumed contribution' },
  ];
  const missing = required.filter((item) => !item.present).map((item) => item.label);
  if (missing.length > 0) {
    flags.push({ level: 'warning', message: `Evidence still required: ${missing.join(', ')}.` });
  }

  if (input.dataApprovalStatus === 'rejected') {
    flags.push({ level: 'warning', message: 'Event data approval is recorded as rejected; do not use for reporting.' });
  } else if (input.dataApprovalStatus !== 'approved') {
    flags.push({ level: 'warning', message: 'Event data approval is pending; this record is not approved for use.' });
  }

  const hasError = flags.some((flag) => flag.level === 'error');
  const reviewed = Boolean(input.reviewedBy && input.reviewDate);
  let status: EventStatus;
  let statusLabel: string;
  if (hasError) {
    status = 'flagged';
    statusLabel = 'Flagged — resolve inconsistencies';
  } else if (missing.length > 0) {
    status = 'incomplete';
    statusLabel = 'Incomplete — measured records required';
  } else if (reviewed) {
    status = 'reviewed_by_user';
    statusLabel = `Reviewed by ${input.reviewedBy} on ${input.reviewDate} (not a scientific validation)`;
  } else {
    status = 'ready_for_review';
    statusLabel = 'Ready for human review — not yet validated';
  }

  const measured: EventClassifiedValue[] = [];
  if (meteredL !== null) measured.push({ label: 'Metered volume (totaliser difference)', value: meteredL, unit: 'L' });
  if (input.overflowL !== null) measured.push({ label: 'Overflow', value: input.overflowL, unit: 'L' });
  if (input.otherLossesL !== null) measured.push({ label: 'Other losses', value: input.otherLossesL, unit: 'L' });
  if (input.rainfallDepthMm !== null)
    measured.push({ label: 'Rainfall depth', value: input.rainfallDepthMm, unit: 'mm' });

  const calculated: EventClassifiedValue[] = [];
  if (availableInflowL !== null) calculated.push({ label: 'Available inflow', value: availableInflowL, unit: 'L' });
  if (netEnteringBoreL !== null)
    calculated.push({ label: 'Net entering bore (meter − overflow − losses)', value: netEnteringBoreL, unit: 'L' });
  if (theoreticalAcceptanceL !== null)
    calculated.push({ label: 'Theoretical acceptance (rate × duration)', value: theoreticalAcceptanceL, unit: 'L' });
  if (storageChangeM3 !== null)
    calculated.push({ label: 'Indicative aquifer storage change', value: storageChangeM3, unit: 'm³' });

  return {
    status,
    statusLabel,
    availableInflowL,
    meteredL,
    netEnteringBoreL,
    theoreticalAcceptanceL,
    overflowL,
    otherLossesL,
    filterMediaCapacityL: input.filterMediaCapacityL,
    siteRiseM,
    nearbyRiseM,
    controlRiseM,
    controlAdjustedRiseM,
    storageChangeM3,
    measured,
    calculated,
    assumptions,
    flags,
    balanceNote:
      'Available inflow → metered volume → overflow/losses → net bore entry are reconciled separately. The aquifer storage change is calculated from water levels (Sy × rise × area) and is not assumed equal to the bore entry.',
  };
}

function fmt(value: number | null, digits = 2): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return value.toFixed(digits);
}

export function buildRainfallEventReport(input: RainfallEventInput, result: RainfallEventResult): string {
  const lines: string[] = [];
  lines.push('# Rainfall-Event Water-Balance Validation Report');
  lines.push('');
  lines.push(`Event ID: ${input.eventId || '—'}`);
  lines.push(`Site: ${input.siteName || '—'}`);
  lines.push(`Structure: ${input.structureId || '—'}`);
  lines.push(`Input mode: ${input.inputMode}`);
  lines.push(`Generated: ${new Date().toISOString()}`);
  lines.push('');
  lines.push('## Status');
  lines.push(`- ${result.status.toUpperCase()}: ${result.statusLabel}`);
  lines.push(
    '- This report does not certify scientific validation. Field validation and expert review are separate activities.'
  );
  lines.push('');
  lines.push('## Measured values');
  if (result.measured.length === 0) lines.push('- None supplied.');
  for (const item of result.measured) lines.push(`- ${item.label}: ${fmt(item.value)} ${item.unit}`);
  lines.push('');
  lines.push('## Calculated values');
  for (const item of result.calculated) lines.push(`- ${item.label}: ${fmt(item.value, item.unit === 'm³' ? 3 : 1)} ${item.unit}`);
  lines.push(`- Filter-media capacity (separate): ${fmt(result.filterMediaCapacityL)} L`);
  lines.push('');
  lines.push('## Water-balance components (kept separate)');
  lines.push(`- Available inflow: ${fmt(result.availableInflowL)} L`);
  lines.push(`- Metered volume: ${fmt(result.meteredL)} L`);
  lines.push(`- Overflow: ${fmt(result.overflowL)} L`);
  lines.push(`- Other losses: ${fmt(result.otherLossesL)} L`);
  lines.push(`- Net entering bore: ${fmt(result.netEnteringBoreL)} L`);
  lines.push(`- Theoretical bore acceptance: ${fmt(result.theoreticalAcceptanceL)} L`);
  lines.push(`- Indicative aquifer storage change: ${fmt(result.storageChangeM3, 3)} m³`);
  lines.push(`- Note: ${result.balanceNote}`);
  lines.push('');
  lines.push('## Groundwater response');
  lines.push(`- Site rise (${input.waterLevelKind}): ${fmt(result.siteRiseM, 3)} m`);
  lines.push(`- Nearby well rise: ${fmt(result.nearbyRiseM, 3)} m`);
  lines.push(`- Control well rise: ${fmt(result.controlRiseM, 3)} m`);
  lines.push(`- Control-adjusted nearby rise: ${fmt(result.controlAdjustedRiseM, 3)} m`);
  lines.push('');
  lines.push('## Assumptions');
  if (result.assumptions.length === 0) lines.push('- None recorded.');
  for (const item of result.assumptions) lines.push(`- ${item}`);
  lines.push('');
  lines.push('## Flags');
  if (result.flags.length === 0) lines.push('- None.');
  for (const flag of result.flags) lines.push(`- [${flag.level.toUpperCase()}] ${flag.message}`);
  lines.push('');
  lines.push('## Human review');
  lines.push(`- Reviewed by: ${input.reviewedBy || 'PENDING'}`);
  lines.push(`- Review date: ${input.reviewDate || 'PENDING'}`);
  lines.push(`- Notes: ${input.reviewNotes || '—'}`);
  lines.push('');
  lines.push('## Record provenance & approval');
  lines.push(`- Event record source: ${input.eventRecordSource || 'PENDING'}`);
  lines.push(`- Data approval status: ${input.dataApprovalStatus || 'PENDING'}`);
  lines.push(`- Approved by: ${input.dataApprovedBy || 'PENDING'}`);
  lines.push(`- Approval date: ${input.dataApprovalDate || 'PENDING'}`);
  lines.push('');
  lines.push('A groundwater-level rise is not, by itself, proof that the recharge structure caused it.');
  return lines.join('\n');
}

export const RAINFALL_EVENT_SHEET_HEADERS = [
  'event_id',
  'site_name',
  'structure_id',
  'timezone',
  'interval_start',
  'interval_end',
  'interval_minutes',
  'input_mode',
  'rainfall_mm',
  'catchment_area_m2',
  'inflow_lps',
  'meter_start_l',
  'meter_end_l',
  'overflow_l',
  'pit_area_m2',
  'pit_max_depth_m',
  'pit_initial_depth_m',
  'filter_area_m2',
  'baseline_head_m',
  'bore_conductance_lps_per_m',
  'bore_cap_lps',
  'filter_layers',
  'water_level_pre_m',
  'water_level_post_m',
  'water_level_datum',
  'well_id',
  'well_distance_m',
  'event_record_source',
  'data_approval_status',
  'data_approved_by',
  'data_approval_date',
  'notes',
];
