// Hydrograph comparison between a structure-adjacent well, a control well,
// rainfall and pumping over a pre/post-event window.
//
// The output only describes associations in the supplied records. It never
// attributes an observed rise to the structure and never substitutes for a
// formal hydrogeological assessment.

export type HydroLevelKind = 'depth_bgl' | 'elevation';

export interface HydroReading {
  date: string;
  value: number;
}

export interface HydroFlag {
  level: 'warning' | 'info';
  message: string;
}

export interface OffsetPoint {
  offsetDays: number;
  value: number;
}

export interface WindowStats {
  preAverage: number | null;
  postAverage: number | null;
  preCount: number;
  postCount: number;
  rise: number | null;
}

export interface HydrographComparisonInput {
  eventDate: string;
  preWindowDays: number;
  postWindowDays: number;
  kind: HydroLevelKind;
  nearby: HydroReading[];
  control: HydroReading[];
  rainfall: HydroReading[];
  pumping: HydroReading[];
}

export interface HydrographComparisonResult {
  nearby: WindowStats;
  control: WindowStats;
  controlAdjustedRise: number | null;
  rainfallPre: number;
  rainfallPost: number;
  rainfallTotal: number;
  pumpingPre: number;
  pumpingPost: number;
  pumpingTotal: number;
  offsets: {
    nearby: OffsetPoint[];
    control: OffsetPoint[];
    rainfall: OffsetPoint[];
    pumping: OffsetPoint[];
  };
  flags: HydroFlag[];
  limitations: string[];
}

function parseDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}/.test(value.trim())) return null;
  const date = new Date(`${value.trim().slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function dayDiff(a: Date, b: Date): number {
  return Math.round((a.getTime() - b.getTime()) / 86_400_000);
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function windowStats(
  readings: HydroReading[],
  event: Date,
  preDays: number,
  postDays: number,
  kind: HydroLevelKind
): WindowStats {
  const pre: number[] = [];
  const post: number[] = [];
  for (const reading of readings) {
    const date = parseDate(reading.date);
    if (!date || !Number.isFinite(reading.value)) continue;
    const offset = dayDiff(date, event);
    if (offset < 0 && offset >= -preDays) pre.push(reading.value);
    else if (offset >= 0 && offset <= postDays) post.push(reading.value);
  }
  const preAverage = average(pre);
  const postAverage = average(post);
  let rise: number | null = null;
  if (preAverage !== null && postAverage !== null) {
    rise = kind === 'depth_bgl' ? preAverage - postAverage : postAverage - preAverage;
  }
  return { preAverage, postAverage, preCount: pre.length, postCount: post.length, rise };
}

function sumWindow(
  readings: HydroReading[],
  event: Date,
  preDays: number,
  postDays: number
): { pre: number; post: number; total: number } {
  let pre = 0;
  let post = 0;
  for (const reading of readings) {
    const date = parseDate(reading.date);
    if (!date || !Number.isFinite(reading.value)) continue;
    const offset = dayDiff(date, event);
    if (offset < 0 && offset >= -preDays) pre += reading.value;
    else if (offset >= 0 && offset <= postDays) post += reading.value;
  }
  return { pre, post, total: pre + post };
}

function offsets(readings: HydroReading[], event: Date): OffsetPoint[] {
  return readings
    .map((reading) => {
      const date = parseDate(reading.date);
      if (!date || !Number.isFinite(reading.value)) return null;
      return { offsetDays: dayDiff(date, event), value: reading.value };
    })
    .filter((point): point is OffsetPoint => point !== null)
    .sort((a, b) => a.offsetDays - b.offsetDays);
}

export function computeHydrographComparison(input: HydrographComparisonInput): HydrographComparisonResult {
  const flags: HydroFlag[] = [];
  const event = parseDate(input.eventDate);
  const limitations = [
    'Association is not causation. Other abstractions, recharge, barometric effects, tides and pumping may explain a rise.',
    'Pre/post averages are simple window means; they do not prove the structure caused the observed groundwater response.',
    'Rainfall and pumping sums are reported in their supplied units and are not converted to a recharge volume here.',
  ];

  if (!event) {
    return {
      nearby: { preAverage: null, postAverage: null, preCount: 0, postCount: 0, rise: null },
      control: { preAverage: null, postAverage: null, preCount: 0, postCount: 0, rise: null },
      controlAdjustedRise: null,
      rainfallPre: 0,
      rainfallPost: 0,
      rainfallTotal: 0,
      pumpingPre: 0,
      pumpingPost: 0,
      pumpingTotal: 0,
      offsets: { nearby: [], control: [], rainfall: [], pumping: [] },
      flags: [{ level: 'warning', message: 'Enter a valid event date (YYYY-MM-DD) to compare the records.' }],
      limitations,
    };
  }

  const nearby = windowStats(input.nearby, event, input.preWindowDays, input.postWindowDays, input.kind);
  const control = windowStats(input.control, event, input.preWindowDays, input.postWindowDays, input.kind);
  const controlAdjustedRise =
    nearby.rise !== null && control.rise !== null ? nearby.rise - control.rise : null;

  if (nearby.preCount === 0 || nearby.postCount === 0) {
    flags.push({
      level: 'warning',
      message: 'Nearby well needs at least one reading before and after the event inside the selected window.',
    });
  }
  if (control.preCount === 0 || control.postCount === 0) {
    flags.push({
      level: 'warning',
      message: 'Control well records are incomplete; a control-adjusted rise cannot be computed.',
    });
  } else if (controlAdjustedRise === null) {
    flags.push({ level: 'warning', message: 'Control adjustment unavailable.' });
  }
  if (input.rainfall.length === 0) {
    flags.push({ level: 'info', message: 'No rainfall series supplied; wet/dry context is missing.' });
  }
  if (input.pumping.length === 0) {
    flags.push({
      level: 'info',
      message: 'No pumping records supplied; abstraction cannot be ruled out as a cause of level change.',
    });
  }
  if (nearby.rise !== null && Math.abs(nearby.rise) < 0.01) {
    flags.push({ level: 'info', message: 'Nearby well shows a negligible change within the window.' });
  }

  const rainfall = sumWindow(input.rainfall, event, input.preWindowDays, input.postWindowDays);
  const pumping = sumWindow(input.pumping, event, input.preWindowDays, input.postWindowDays);

  return {
    nearby,
    control,
    controlAdjustedRise,
    rainfallPre: rainfall.pre,
    rainfallPost: rainfall.post,
    rainfallTotal: rainfall.total,
    pumpingPre: pumping.pre,
    pumpingPost: pumping.post,
    pumpingTotal: pumping.total,
    offsets: {
      nearby: offsets(input.nearby, event),
      control: offsets(input.control, event),
      rainfall: offsets(input.rainfall, event),
      pumping: offsets(input.pumping, event),
    },
    flags,
    limitations,
  };
}

export function parseSeriesCsv(text: string): HydroReading[] {
  const readings: HydroReading[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const cells = line.split(',').map((cell) => cell.trim().replace(/^"|"$/g, ''));
    if (cells.length < 2) continue;
    if (!/^\d{4}-\d{2}-\d{2}/.test(cells[0])) continue;
    const value = Number(cells[1]);
    if (!Number.isFinite(value)) continue;
    readings.push({ date: cells[0].slice(0, 10), value });
  }
  return readings;
}
