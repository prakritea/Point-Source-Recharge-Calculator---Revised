import React from 'react';
import type { RainfallScatterPoint } from '../lib/monitoring';
import { formatMonth } from '../lib/monitoring';

interface ScatterChartProps {
  points: RainfallScatterPoint[];
  color: string;
  correlation: number | null;
  xLabel?: string;
  height?: number;
}

const VIEW_WIDTH = 520;

export default function ScatterChart({
  points,
  color,
  correlation,
  xLabel = 'Rainfall (mm)',
  height = 260,
}: ScatterChartProps) {
  if (points.length < 3) {
    return (
      <div className="h-32 flex items-center justify-center text-xs text-slate-400 text-center px-4">
        Add rainfall values to at least three months to see a correlation scatter plot.
      </div>
    );
  }

  const margin = { top: 14, right: 16, bottom: 34, left: 52 };
  const plotWidth = VIEW_WIDTH - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const plotBottom = margin.top + plotHeight;

  let xMin = Math.min(...points.map((point) => point.rainfall));
  let xMax = Math.max(...points.map((point) => point.rainfall));
  let yMin = Math.min(0, ...points.map((point) => point.anomaly));
  let yMax = Math.max(0, ...points.map((point) => point.anomaly));
  if (xMin === xMax) {
    xMin -= 1;
    xMax += 1;
  }
  if (yMin === yMax) {
    yMin -= 1;
    yMax += 1;
  }
  const xPad = (xMax - xMin) * 0.06;
  const yPad = (yMax - yMin) * 0.1;
  xMin -= xPad;
  xMax += xPad;
  yMin -= yPad;
  yMax += yPad;

  const xFor = (value: number) => margin.left + ((value - xMin) / (xMax - xMin)) * plotWidth;
  const yFor = (value: number) => margin.top + ((yMax - value) / (yMax - yMin)) * plotHeight;

  const meanX = points.reduce((sum, point) => sum + point.rainfall, 0) / points.length;
  const meanY = points.reduce((sum, point) => sum + point.anomaly, 0) / points.length;
  let num = 0;
  let den = 0;
  for (const point of points) {
    num += (point.rainfall - meanX) * (point.anomaly - meanY);
    den += (point.rainfall - meanX) ** 2;
  }
  const slope = den === 0 ? 0 : num / den;
  const intercept = meanY - slope * meanX;
  const lineStart = { x: xMin, y: slope * xMin + intercept };
  const lineEnd = { x: xMax, y: slope * xMax + intercept };

  const xTicks = Array.from({ length: 5 }, (_, index) => xMin + ((xMax - xMin) * index) / 4);
  const yTicks = Array.from({ length: 5 }, (_, index) => yMin + ((yMax - yMin) * index) / 4);

  const strength =
    correlation === null
      ? 'Not enough data'
      : Math.abs(correlation) >= 0.7
        ? 'Strong'
        : Math.abs(correlation) >= 0.4
          ? 'Moderate'
          : Math.abs(correlation) >= 0.2
            ? 'Weak'
            : 'Very weak';

  return (
    <div className="space-y-1">
      <svg
        viewBox={`0 0 ${VIEW_WIDTH} ${height}`}
        className="w-full h-auto"
        role="img"
        aria-label="Rainfall versus water-table anomaly scatter plot"
      >
        {yTicks.map((value, index) => (
          <g key={`sy-${index}`}>
            <line
              x1={margin.left}
              y1={yFor(value)}
              x2={VIEW_WIDTH - margin.right}
              y2={yFor(value)}
              stroke="#DBE3EA"
              strokeWidth={1}
              strokeDasharray={index === 0 || index === yTicks.length - 1 ? undefined : '3 4'}
            />
            <text
              x={margin.left - 7}
              y={yFor(value) + 3}
              textAnchor="end"
              className="fill-slate-400 font-mono"
              fontSize={9}
            >
              {value.toFixed(1)}
            </text>
          </g>
        ))}

        {xTicks.map((value, index) => (
          <g key={`sx-${index}`}>
            <line
              x1={xFor(value)}
              y1={plotBottom}
              x2={xFor(value)}
              y2={plotBottom + 4}
              stroke="#8EA0B2"
              strokeWidth={1}
            />
            <text
              x={xFor(value)}
              y={plotBottom + 16}
              textAnchor="middle"
              className="fill-slate-400 font-mono"
              fontSize={9}
            >
              {value.toFixed(0)}
            </text>
          </g>
        ))}

        <line
          x1={margin.left}
          y1={yFor(0)}
          x2={VIEW_WIDTH - margin.right}
          y2={yFor(0)}
          stroke="#C2CFDA"
          strokeWidth={1}
        />
        <line
          x1={margin.left}
          y1={margin.top}
          x2={margin.left}
          y2={plotBottom}
          stroke="#C2CFDA"
          strokeWidth={1}
        />
        <line
          x1={margin.left}
          y1={plotBottom}
          x2={VIEW_WIDTH - margin.right}
          y2={plotBottom}
          stroke="#C2CFDA"
          strokeWidth={1}
        />

        <line
          x1={xFor(lineStart.x)}
          y1={yFor(lineStart.y)}
          x2={xFor(lineEnd.x)}
          y2={yFor(lineEnd.y)}
          stroke="#8EA0B2"
          strokeWidth={1.5}
          strokeDasharray="5 4"
        />

        {points.map((point) => (
          <circle
            key={`${point.date}-${point.rainfall}`}
            cx={xFor(point.rainfall)}
            cy={yFor(point.anomaly)}
            r={3}
            fill={color}
            fillOpacity={0.65}
            stroke="#ffffff"
            strokeWidth={1}
          >
            <title>
              {`${formatMonth(point.date)} · rainfall ${point.rainfall.toFixed(
                1
              )} mm · anomaly ${point.anomaly.toFixed(2)} m`}
            </title>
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
          Water-table anomaly (m)
        </text>
        <text
          x={margin.left + plotWidth / 2}
          y={height - 2}
          textAnchor="middle"
          className="fill-slate-500 font-sans"
          fontSize={9}
          fontWeight={600}
        >
          {xLabel}
        </text>
      </svg>

      <div className="flex items-center justify-between gap-2 px-1 text-[10px]">
        <span className="text-slate-400">
          Positive anomaly means a higher water table. Points above the dashed line follow wetter
          months.
        </span>
        <span className="shrink-0 font-mono text-slate-500">
          r = {correlation === null ? '—' : correlation.toFixed(2)} · {strength}
        </span>
      </div>
    </div>
  );
}
