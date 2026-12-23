import React from 'react';

interface ModelTimeseriesPoint {
  day: number;
  head: number;
  drawdown: number;
}

interface ModelTimeseriesChartProps {
  points: ModelTimeseriesPoint[];
  initialHeadM: number;
  height?: number;
}

const VIEW_WIDTH = 720;

export default function ModelTimeseriesChart({
  points,
  initialHeadM,
  height = 280,
}: ModelTimeseriesChartProps) {
  if (points.length === 0) {
    return (
      <div className="h-40 flex items-center justify-center text-xs text-slate-400">
        Run the model to plot the observation-head response.
      </div>
    );
  }

  const margin = { top: 18, right: 20, bottom: 38, left: 60 };
  const plotWidth = VIEW_WIDTH - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const plotBottom = margin.top + plotHeight;
  const minDay = Math.min(...points.map((point) => point.day));
  const maxDay = Math.max(...points.map((point) => point.day));
  const headValues = [...points.map((point) => point.head), initialHeadM];
  let yMin = Math.min(...headValues);
  let yMax = Math.max(...headValues);
  if (yMin === yMax) {
    yMin -= 1;
    yMax += 1;
  }
  const pad = (yMax - yMin) * 0.08;
  yMin -= pad;
  yMax += pad;

  const xForDay = (day: number) =>
    margin.left + (maxDay === minDay ? 0.5 : (day - minDay) / (maxDay - minDay)) * plotWidth;
  const yForHead = (head: number) =>
    margin.top + ((yMax - head) / (yMax - yMin)) * plotHeight;

  const xTicks = Array.from({ length: 6 }, (_, index) => minDay + ((maxDay - minDay) * index) / 5);
  const yTicks = Array.from({ length: 5 }, (_, index) => yMin + ((yMax - yMin) * index) / 4);
  const linePath = [...points]
    .sort((a, b) => a.day - b.day)
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${xForDay(point.day).toFixed(2)} ${yForHead(point.head).toFixed(2)}`)
    .join(' ');
  const areaPath = `${linePath} L ${xForDay(points[points.length - 1].day).toFixed(2)} ${plotBottom} L ${xForDay(points[0].day).toFixed(2)} ${plotBottom} Z`;
  const finalPoint = points[points.length - 1];
  const drawdownPositive = finalPoint.drawdown > 0;
  const minHeadPoint = points.reduce((min, p) => (p.head < min.head ? p : min), points[0]);
  const maxDrawdownPoint = points.reduce((max, p) => (p.drawdown > max.drawdown ? p : max), points[0]);

  return (
    <div className="space-y-2">
      <svg
        viewBox={`0 0 ${VIEW_WIDTH} ${height}`}
        className="w-full h-auto rounded-xl border border-slate-200 bg-slate-50"
        role="img"
        aria-label="Simulated observation head over time"
      >
        <defs>
          <linearGradient id="head-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3572AC" stopOpacity={0.28} />
            <stop offset="100%" stopColor="#3572AC" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <rect x={0} y={0} width={VIEW_WIDTH} height={height} fill="#F5F8FA" rx={12} />
        <text x={margin.left} y={15} className="fill-slate-500 font-sans" fontSize={9.5} fontWeight={700}>
          OBSERVATION HEAD RESPONSE
        </text>

        {yTicks.map((value, index) => (
          <g key={`y-${index}`}>
            <line
              x1={margin.left}
              y1={yForHead(value)}
              x2={VIEW_WIDTH - margin.right}
              y2={yForHead(value)}
              stroke="#DBE3EA"
              strokeWidth={1}
              strokeDasharray={index === 0 || index === yTicks.length - 1 ? undefined : '3 4'}
            />
            <text x={margin.left - 8} y={yForHead(value) + 3} textAnchor="end" className="fill-slate-400 font-mono" fontSize={9}>
              {value.toFixed(2)}
            </text>
          </g>
        ))}

        {xTicks.map((value, index) => (
          <g key={`x-${index}`}>
            <line x1={xForDay(value)} y1={plotBottom} x2={xForDay(value)} y2={plotBottom + 4} stroke="#8EA0B2" strokeWidth={1} />
            <text x={xForDay(value)} y={plotBottom + 17} textAnchor="middle" className="fill-slate-400 font-mono" fontSize={9}>
              {Math.round(value)} d
            </text>
          </g>
        ))}

        <line x1={margin.left} y1={margin.top} x2={margin.left} y2={plotBottom} stroke="#C2CFDA" strokeWidth={1} />
        <line x1={margin.left} y1={plotBottom} x2={VIEW_WIDTH - margin.right} y2={plotBottom} stroke="#C2CFDA" strokeWidth={1} />

        <line
          x1={margin.left}
          y1={yForHead(initialHeadM)}
          x2={VIEW_WIDTH - margin.right}
          y2={yForHead(initialHeadM)}
          stroke="#6B7E90"
          strokeWidth={1.2}
          strokeDasharray="5 4"
        />
        <text x={VIEW_WIDTH - margin.right - 4} y={yForHead(initialHeadM) - 5} textAnchor="end" className="fill-slate-500 font-mono" fontSize={8}>
          initial head {initialHeadM.toFixed(2)} m
        </text>

        <path d={areaPath} fill="url(#head-area)" />
        <path d={linePath} fill="none" stroke="#1A5FA8" strokeWidth={2.25} strokeLinejoin="round" strokeLinecap="round" />

        {points.length <= 40 &&
          points.map((point) => (
            <circle key={`pt-${point.day}`} cx={xForDay(point.day)} cy={yForHead(point.head)} r={2.4} fill="#1A5FA8">
              <title>{`Day ${point.day}: head ${point.head.toFixed(3)} m, drawdown ${point.drawdown.toFixed(3)} m`}</title>
            </circle>
          ))}

        <text
          x={14}
          y={margin.top + plotHeight / 2}
          textAnchor="middle"
          transform={`rotate(-90 14 ${margin.top + plotHeight / 2})`}
          className="fill-slate-500 font-sans"
          fontSize={9}
          fontWeight={600}
        >
          Head (m)
        </text>

        <g transform={`translate(${margin.left + 10}, ${margin.top + 16})`}>
          <rect x={0} y={-8} width={150} height={30} fill="#ffffff" opacity={0.82} rx={6} stroke="#DBE3EA" />
          <text x={8} y={4} className="fill-slate-600 font-sans" fontSize={8.5} fontWeight={700}>
            Final head: {finalPoint.head.toFixed(2)} m
          </text>
          <text x={8} y={15} className={`font-sans ${drawdownPositive ? 'fill-rose-600' : 'fill-emerald-600'}`} fontSize={8.5} fontWeight={600}>
            Drawdown: {finalPoint.drawdown.toFixed(2)} m
          </text>
        </g>
      </svg>
      <p className="text-[10px] text-slate-400">
        Observation cell response over the simulated period. Positive drawdown means simulated head is below the initial head.
      </p>
    </div>
  );
}
