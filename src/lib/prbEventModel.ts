export const MAX_ROWS = 5000;

const fail = (message: string): never => {
  throw new Error(message);
};

const num = (x: unknown, label: string): number => {
  const t = String(x ?? '').trim();
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(t) || !Number.isFinite(Number(t))) {
    fail(`${label} must be numeric.`);
  }
  return Number(t);
};

const bound = (x: number, min: number, max: number, label: string): number => {
  if (!Number.isFinite(x) || x < min || x > max) fail(`${label} must be between ${min} and ${max}.`);
  return x;
};

export type PrbSeriesSource = 'inflow_lps' | 'rain_mm';

export interface PrbSeriesRow {
  minutes: number;
  input: number;
  meter: number | null;
}

export interface PrbSeries {
  source: PrbSeriesSource;
  rows: PrbSeriesRow[];
}

export interface PrbLayer {
  name: string;
  thickness: number;
  k: number;
}

export interface PrbSettingsInput {
  pitArea: unknown;
  maxDepth: unknown;
  initialDepth: unknown;
  mediaArea: unknown;
  baseHead: unknown;
  conductance: unknown;
  cap: unknown;
  target?: unknown;
  catchment?: unknown;
  runoff?: unknown;
}

export interface PrbSettings {
  pitArea: number;
  maxDepth: number;
  initialDepth: number;
  mediaArea: number;
  baseHead: number;
  conductance: number;
  cap: number;
  target: number;
  catchment: number;
  runoff: number;
}

export interface PrbResultRow {
  minute: number;
  inL: number;
  boreL: number;
  overflowL: number;
  storageL: number;
  depth: number;
  meterL: number | null;
}

export interface PrbSimulationResult {
  rows: PrbResultRow[];
  inflow: number;
  bore: number;
  overflow: number;
  final: number;
  initialL: number;
  residual: number;
  matchedModel: number;
  meters: number;
  meterCount: number;
  target: number;
  resistance: number;
}

export function parseCSV(text: string): PrbSeries {
  const lines = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/).filter((l) => l.trim());
  const h = lines.shift()?.trim().split(',').map((s) => s.trim()) ?? [];
  const source = h[1];
  if (
    h[0] !== 'minutes' ||
    !['inflow_lps', 'rain_mm'].includes(source) ||
    h.length > 3 ||
    (h.length === 3 && h[2] !== 'meter_l')
  ) {
    fail('Use minutes,inflow_lps,meter_l or minutes,rain_mm,meter_l.');
  }
  if (!lines.length || lines.length > MAX_ROWS) fail(`Enter 1 to ${MAX_ROWS} intervals.`);
  return {
    source: source as PrbSeriesSource,
    rows: lines.map((line, j) => {
      const c = line.split(',').map((s) => s.trim());
      const n = j + 2;
      if (c.length < 2 || c.length > h.length) fail(`Line ${n}: unexpected number of columns.`);
      const minutes = bound(num(c[0], `Line ${n} duration`), 0.1, 1440, `Line ${n} duration`);
      const input = bound(num(c[1], `Line ${n} input`), 0, 1e6, `Line ${n} input`);
      const meter = c[2] ? bound(num(c[2], `Line ${n} meter`), 0, 1e12, `Line ${n} meter`) : null;
      return { minutes, input, meter };
    }),
  };
}

export function parseLayers(text: string): PrbLayer[] {
  const lines = text.trim().split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length || lines.length > 30) fail('Enter 1 to 30 filter layers.');
  return lines.map((line, j) => {
    const c = line.split(',');
    if (c.length !== 3 || !c[0].trim()) fail(`Layer ${j + 1}: use name,thickness_m,K_m_s.`);
    return {
      name: c[0].trim(),
      thickness: bound(num(c[1], 'Layer thickness'), 0.00001, 100, 'Layer thickness (m)'),
      k: bound(num(c[2], 'Layer K'), 1e-12, 10, 'Layer K (m/s)'),
    };
  });
}

export function validate(o: PrbSettingsInput): PrbSettings {
  const fields = {
    pitArea: [0.001, 1e6, 'Pit ponding area (m²)'],
    maxDepth: [0.001, 20, 'Depth to overflow (m)'],
    initialDepth: [0, 20, 'Initial ponding (m)'],
    mediaArea: [0.001, 1e6, 'Filter flow area (m²)'],
    baseHead: [-1000, 1000, 'Baseline driving head (m)'],
    conductance: [0, 1e6, 'Bore conductance (L/s per m)'],
    cap: [0, 1e6, 'Bore test cap (L/s)'],
    target: [0, 1e12, 'Target (L)'],
    catchment: [0.001, 1e9, 'Catchment area (m²)'],
    runoff: [0, 1, 'Runoff coefficient'],
  } as const;
  const result = Object.fromEntries(
    (Object.entries(fields) as [keyof typeof fields, readonly [number, number, string]][]).map(
      ([k, [a, b, l]]) => [k, bound(num((o as unknown as Record<string, unknown>)[k], l), a, b, l)]
    )
  ) as unknown as PrbSettings;
  if (result.initialDepth > result.maxDepth) fail('Initial ponding cannot exceed the overflow depth.');
  return result;
}

export function simulate(settings: PrbSettingsInput, layers: PrbLayer[], series: PrbSeries): PrbSimulationResult {
  const o = validate(settings);
  const resistance = layers.reduce((s, l) => s + l.thickness / (l.k * o.mediaArea), 0);
  const maxStorage = o.pitArea * o.maxDepth;
  const initial = o.pitArea * o.initialDepth;
  let storage = initial;
  let time = 0;
  let nsteps = 0;
  const rows = series.rows.map((row) => {
    const dt = row.minutes * 60;
    const input =
      series.source === 'rain_mm'
        ? (row.input * o.catchment * o.runoff) / 1000
        : (row.input * dt) / 1000;
    const count = Math.ceil(dt / 60);
    const sec = dt / count;
    const pulse = input / count;
    nsteps += count;
    if (nsteps > 500000) fail('Time series is too long for this screening tool.');
    let bore = 0;
    let overflow = 0;
    for (let step = 0; step < count; step++) {
      const available = storage + pulse;
      const rate = (v: number) =>
        o.conductance === 0
          ? 0
          : Math.min(o.cap / 1000, Math.max(0, o.baseHead + v / o.pitArea) / (resistance + 1000 / o.conductance));
      const residual = (v: number) => v + rate(v) * sec - available;
      let end: number;
      let out: number;
      if (residual(0) >= 0) {
        end = 0;
        out = available;
      } else if (residual(maxStorage) <= 0) {
        end = maxStorage;
        out = rate(end) * sec;
      } else {
        let low = 0;
        let high = Math.min(maxStorage, available);
        for (let j = 0; j < 40; j++) {
          const m = (low + high) / 2;
          if (residual(m) > 0) high = m;
          else low = m;
        }
        end = (low + high) / 2;
        out = available - end;
      }
      const spill = Math.max(0, available - end - out);
      storage = end;
      bore += out;
      overflow += spill;
    }
    time += row.minutes;
    return {
      minute: time,
      inL: 1000 * input,
      boreL: 1000 * bore,
      overflowL: 1000 * overflow,
      storageL: 1000 * storage,
      depth: storage / o.pitArea,
      meterL: row.meter,
    };
  });
  const s = (key: 'inL' | 'boreL' | 'overflowL') => rows.reduce((a, r) => a + r[key], 0);
  const covered = rows.filter((r) => r.meterL !== null);
  const matchedModel = covered.reduce((a, r) => a + r.boreL, 0);
  const meters = covered.reduce((a, r) => a + (r.meterL ?? 0), 0);
  const inflow = s('inL');
  const bore = s('boreL');
  const overflow = s('overflowL');
  const final = 1000 * storage;
  const initialL = 1000 * initial;
  return {
    rows,
    inflow,
    bore,
    overflow,
    final,
    initialL,
    residual: initialL + inflow - bore - overflow - final,
    matchedModel,
    meters,
    meterCount: covered.length,
    target: o.target,
    resistance,
  };
}

export const PRB_DEMO_SETTINGS: PrbSettingsInput = {
  pitArea: 2.52,
  maxDepth: 0.4,
  initialDepth: 0,
  mediaArea: 2.52,
  baseHead: 2,
  conductance: 22,
  cap: 13,
  catchment: 10000,
  runoff: 0.65,
  target: 180000,
};

export const PRB_DEMO_CSV = `minutes,inflow_lps,meter_l
30,2,3550
30,8,13700
30,17,17300
30,26,17550
30,22,17480
30,15,17430
30,10,17140
30,5,9140
30,0,1300
30,0,0`;

export const PRB_DEMO_LAYERS = `Gravel,1.5,0.1
Ceramic media,0.3,0.01
Sand,0.2,0.001`;
