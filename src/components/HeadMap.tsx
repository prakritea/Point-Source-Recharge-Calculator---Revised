import React from 'react';
import type { ModflowPumpingWell } from '../types';

interface HeadMapProps {
  heads: number[][];
  nx: number;
  ny: number;
  initialHeadM: number;
  pumpingWells: ModflowPumpingWell[];
  observationX: number;
  observationY: number;
}

const VIEW_WIDTH = 620;
const VIEW_HEIGHT = 430;
const MARGIN = { left: 56, right: 96, top: 34, bottom: 42 };

function mix(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

function colorFor(value: number, min: number, max: number): string {
  const t = max === min ? 0.5 : Math.max(0, Math.min(1, (value - min) / (max - min)));
  const low = [30, 64, 175];
  const mid = [14, 165, 233];
  const high = [245, 158, 11];
  const rgb =
    t < 0.5
      ? [
          mix(low[0], mid[0], t * 2),
          mix(low[1], mid[1], t * 2),
          mix(low[2], mid[2], t * 2),
        ]
      : [
          mix(mid[0], high[0], (t - 0.5) * 2),
          mix(mid[1], high[1], (t - 0.5) * 2),
          mix(mid[2], high[2], (t - 0.5) * 2),
        ];
  return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
}

function formatHead(value: number): string {
  return value.toFixed(2);
}

export default function HeadMap({
  heads,
  nx,
  ny,
  initialHeadM,
  pumpingWells,
  observationX,
  observationY,
}: HeadMapProps) {
  if (!heads || heads.length === 0 || heads[0]?.length === 0) {
    return (
      <div className="h-40 flex items-center justify-center text-xs text-slate-400">
        Run the model to plot the simulated head field.
      </div>
    );
  }

  const values = heads.flat().filter((value) => isFinite(value));
  const min = Math.min(...values, initialHeadM);
  const max = Math.max(...values, initialHeadM);
  const plotWidth = VIEW_WIDTH - MARGIN.left - MARGIN.right;
  const plotHeight = VIEW_HEIGHT - MARGIN.top - MARGIN.bottom;
  const cellW = plotWidth / nx;
  const cellH = plotHeight / ny;
  const obsCol = Math.min(nx - 1, Math.max(0, Math.floor(observationX * nx)));
  const obsRow = Math.min(ny - 1, Math.max(0, Math.floor(observationY * ny)));
  const obsX = MARGIN.left + obsCol * cellW + cellW / 2;
  const obsY = MARGIN.top + (ny - 1 - obsRow) * cellH + cellH / 2;
  const colorbarX = VIEW_WIDTH - MARGIN.right + 18;
  const colorbarHeight = 210;

  return (
    <div className="space-y-2">
      <svg
        viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
        className="w-full h-auto rounded-xl border border-slate-200 bg-slate-50"
        role="img"
        aria-label="Simulated groundwater head field"
      >
        <defs>
          <linearGradient id="head-colorbar" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0%" stopColor={colorFor(min, min, max)} />
            <stop offset="50%" stopColor={colorFor((min + max) / 2, min, max)} />
            <stop offset="100%" stopColor={colorFor(max, min, max)} />
          </linearGradient>
          <marker id="north-arrow" viewBox="0 0 10 10" refX="5" refY="9" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M 0 10 L 5 0 L 10 10 z" fill="#475569" />
          </marker>
        </defs>

        <rect x={0} y={0} width={VIEW_WIDTH} height={VIEW_HEIGHT} fill="#f8fafc" rx={12} />
        <text x={MARGIN.left} y={21} className="fill-slate-500 font-sans" fontSize={10} fontWeight={700}>
          SIMULATED HEAD FIELD · FINAL TIME STEP
        </text>

        {heads.map((row, rowIndex) =>
          row.map((value, colIndex) => {
            const x = MARGIN.left + colIndex * cellW;
            const y = MARGIN.top + (ny - 1 - rowIndex) * cellH;
            return (
              <rect
                key={`cell-${rowIndex}-${colIndex}`}
                x={x}
                y={y}
                width={Math.ceil(cellW) + 0.35}
                height={Math.ceil(cellH) + 0.35}
                fill={colorFor(value, min, max)}
              >
                <title>{`Cell ${colIndex + 1}, ${rowIndex + 1}: ${formatHead(value)} m`}</title>
              </rect>
            );
          })
        )}

        <rect x={MARGIN.left} y={MARGIN.top} width={plotWidth} height={plotHeight} fill="none" stroke="#94a3b8" strokeWidth={1} />

        {pumpingWells.map((well) => {
          const col = Math.min(nx - 1, Math.max(0, Math.floor(well.xFraction * nx)));
          const row = Math.min(ny - 1, Math.max(0, Math.floor(well.yFraction * ny)));
          const x = MARGIN.left + col * cellW + cellW / 2;
          const y = MARGIN.top + (ny - 1 - row) * cellH + cellH / 2;
          const size = Math.max(5, Math.min(10, cellW * 0.45));
          return (
            <g key={well.id}>
              <circle cx={x} cy={y} r={size} fill="#e11d48" fillOpacity={0.22} stroke="#be123c" strokeWidth={1.5} />
              <line x1={x - size * 0.55} y1={y} x2={x + size * 0.55} y2={y} stroke="#be123c" strokeWidth={1.5} />
              <line x1={x} y1={y - size * 0.55} x2={x} y2={y + size * 0.55} stroke="#be123c" strokeWidth={1.5} />
              <title>{`${well.name}: ${well.rateM3Day.toFixed(1)} m³/day`}</title>
            </g>
          );
        })}

        <g>
          <circle cx={obsX} cy={obsY} r={9} fill="none" stroke="#0f172a" strokeWidth={2} />
          <line x1={obsX - 14} y1={obsY} x2={obsX + 14} y2={obsY} stroke="#0f172a" strokeWidth={1.2} />
          <line x1={obsX} y1={obsY - 14} x2={obsX} y2={obsY + 14} stroke="#0f172a" strokeWidth={1.2} />
          <text x={obsX + 14} y={obsY - 12} className="fill-slate-700 font-sans" fontSize={8.5} fontWeight={600}>
            Observation
          </text>
          <title>{`Observation cell: ${heads[obsRow]?.[obsCol]?.toFixed(3) ?? '—'} m`}</title>
        </g>

        <g>
          <rect x={colorbarX} y={MARGIN.top} width={14} height={colorbarHeight} fill="url(#head-colorbar)" rx={3} />
          {[0, 0.25, 0.5, 0.75, 1].map((fraction) => {
            const value = max - (max - min) * fraction;
            const y = MARGIN.top + colorbarHeight * fraction;
            return (
              <g key={`legend-${fraction}`}>
                <line x1={colorbarX + 16} y1={y} x2={colorbarX + 20} y2={y} stroke="#94a3b8" strokeWidth={1} />
                <text x={colorbarX + 24} y={y + 3} className="fill-slate-500 font-mono" fontSize={8.5}>
                  {value.toFixed(1)}
                </text>
              </g>
            );
          })}
          <text x={colorbarX + 7} y={MARGIN.top + colorbarHeight + 16} textAnchor="middle" className="fill-slate-500 font-sans" fontSize={8.5} fontWeight={600}>
            Head (m)
          </text>
        </g>

        <g transform={`translate(${MARGIN.left + 8}, ${VIEW_HEIGHT - 20})`}>
          <line x1={0} y1={0} x2={0} y2={-20} stroke="#475569" strokeWidth={1.2} markerEnd="url(#north-arrow)" />
          <text x={0} y={-26} textAnchor="middle" className="fill-slate-500 font-sans" fontSize={8}>
            N
          </text>
          <line x1={20} y1={-4} x2={38} y2={-4} stroke="#0f172a" strokeWidth={1.2} />
          <text x={42} y={-1} className="fill-slate-500 font-sans" fontSize={8}>
            Observation
          </text>
          <circle cx={124} cy={-4} r={4} fill="#e11d48" stroke="#be123c" />
          <text x={134} y={-1} className="fill-slate-500 font-sans" fontSize={8}>
            Pumping well
          </text>
        </g>

        <text x={MARGIN.left + plotWidth / 2} y={VIEW_HEIGHT - 9} textAnchor="middle" className="fill-slate-400 font-mono" fontSize={8}>
          {nx} columns × {ny} rows · grid schematic, not to scale
        </text>
      </svg>
      <p className="text-[10px] text-slate-400">
        Final simulated head field. Warmer colours indicate higher heads; cooler colours indicate drawdown around stresses.
      </p>
    </div>
  );
}
