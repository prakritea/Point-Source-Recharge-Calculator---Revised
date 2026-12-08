import React from 'react';
import type { WaterLevelMeasurementKind } from '../types';
import { formatMonth, formatMonthTick, measurementKindShort } from '../lib/monitoring';

export interface ChartPoint {
  date: string;
  value: number;
  rainfall?: number | null;
}

export interface ChartSeries {
  id: string;
  name: string;
  color: string;
  points: ChartPoint[];
}

interface TimeseriesChartProps {
  series: ChartSeries[];
  measurementKind: WaterLevelMeasurementKind;
  rainfall?: { date: string; mm: number }[];
  height?: number;
}

const VIEW_WIDTH = 800;

function timeFromIso(iso: string): number {
  return Date.parse(`${iso}T00:00:00Z`);
}

function formatY(value: number): string {
  return value.toFixed(2);
}

export default function TimeseriesChart({
  series,
  measurementKind,
  rainfall = [],
  height = 320,
}: TimeseriesChartProps) {
  const points = series.flatMap((item) => item.points);
  const dates = [
    ...points.map((point) => point.date),
    ...rainfall.map((item) => item.date),
  ].filter(Boolean);

  if (points.length === 0) {
    return (
      <div className="h-40 flex items-center justify-center text-xs text-slate-400">
        No measurements to plot yet.
      </div>
    );
  }

  const margin = { top: 16, right: 16, bottom: 34, left: 58 };
  const plotWidth = VIEW_WIDTH - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const plotBottom = margin.top + plotHeight;

  const times = dates.map(timeFromIso).filter((value) => isFinite(value));
  const minTime = Math.min(...times);
  const maxTime = Math.max(...times);
  const timeSpan = maxTime - minTime || 30 * 24 * 60 * 60 * 1000;
  const xForTime = (time: number) =>
    margin.left + ((time - minTime) / timeSpan) * plotWidth;
  const xForDate = (iso: string) => xForTime(timeFromIso(iso));

  const values = points.map((point) => point.value).filter((value) => isFinite(value));
  let yMin = Math.min(...values);
  let yMax = Math.max(...values);
  if (yMin === yMax) {
    yMin -= 1;
    yMax += 1;
  }
  const pad = (yMax - yMin) * 0.08;
  yMin -= pad;
  yMax += pad;

  const yForValue = (value: number) => {
    if (measurementKind === 'depth_bgl') {
      return margin.top + ((value - yMin) / (yMax - yMin)) * plotHeight;
    }
    return margin.top + ((yMax - value) / (yMax - yMin)) * plotHeight;
  };

  const rainfallMax = rainfall.reduce((max, item) => Math.max(max, item.mm), 0);
  const rainBandHeight = plotHeight * 0.32;

  const yTicks = Array.from({ length: 5 }, (_, index) => {
    const value = yMin + ((yMax - yMin) * index) / 4;
    return { value, y: yForValue(value) };
  });

  const uniqueDateTimes = [...new Set(dates.map(timeFromIso).filter((value) => isFinite(value)))].sort(
    (a, b) => a - b
  );
  const tickCount = Math.min(6, uniqueDateTimes.length);
  const xTickTimes = Array.from({ length: tickCount }, (_, index) => {
    if (tickCount === 1) return uniqueDateTimes[0];
    const position = Math.round((index * (uniqueDateTimes.length - 1)) / (tickCount - 1));
    return uniqueDateTimes[position];
  });

  const kindLabel =
    measurementKind === 'depth_bgl' ? 'Depth below ground (m bgl)' : 'Groundwater elevation (m amsl)';

  const formatTickDate = (time: number) => formatMonthTick(new Date(time).toISOString().slice(0, 10));

  return (
    <div className="space-y-2">
      <svg
        viewBox={`0 0 ${VIEW_WIDTH} ${height}`}
        className="w-full h-auto"
        role="img"
        aria-label={`Hydrograph of ${kindLabel}`}
      >
        {rainfallMax > 0 &&
          rainfall.map((item) => {
            if (item.mm <= 0) return null;
            const x = xForDate(item.date);
            const barWidth = Math.max(2, Math.min(16, (plotWidth / Math.max(rainfall.length, 1)) * 0.55));
            const barHeight = (item.mm / rainfallMax) * rainBandHeight;
            return (
              <rect
                key={`rain-${item.date}`}
                x={x - barWidth / 2}
                y={plotBottom - barHeight}
                width={barWidth}
                height={barHeight}
                fill="#5A8FC2"
                opacity={0.18}
                rx={1}
              >
                <title>{`${formatMonth(item.date)} rainfall: ${item.mm.toFixed(1)} mm`}</title>
              </rect>
            );
          })}

        {yTicks.map((tick, index) => (
          <g key={`y-${index}`}>
            <line
              x1={margin.left}
              y1={tick.y}
              x2={VIEW_WIDTH - margin.right}
              y2={tick.y}
              stroke="#DBE3EA"
              strokeWidth={1}
              strokeDasharray={index === 0 || index === yTicks.length - 1 ? undefined : '3 4'}
            />
            <text
              x={margin.left - 8}
              y={tick.y + 3}
              textAnchor="end"
              className="fill-slate-400 font-mono"
              fontSize={10}
            >
              {formatY(tick.value)}
            </text>
          </g>
        ))}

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

        <text
          x={14}
          y={margin.top + plotHeight / 2}
          textAnchor="middle"
          transform={`rotate(-90 14 ${margin.top + plotHeight / 2})`}
          className="fill-slate-500 font-sans"
          fontSize={10}
          fontWeight={600}
        >
          {kindLabel}
        </text>

        {xTickTimes.map((time, index) => (
          <g key={`x-${index}`}>
            <line
              x1={xForTime(time)}
              y1={plotBottom}
              x2={xForTime(time)}
              y2={plotBottom + 4}
              stroke="#8EA0B2"
              strokeWidth={1}
            />
            <text
              x={xForTime(time)}
              y={plotBottom + 17}
              textAnchor="middle"
              className="fill-slate-400 font-mono"
              fontSize={9}
            >
              {formatTickDate(time)}
            </text>
          </g>
        ))}

        {series.map((item) => {
          const sorted = [...item.points]
            .filter((point) => isFinite(point.value))
            .sort((a, b) => a.date.localeCompare(b.date));
          if (sorted.length === 0) return null;
          const path = sorted
            .map((point, index) => {
              const x = xForDate(point.date);
              const y = yForValue(point.value);
              return `${index === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`;
            })
            .join(' ');
          return (
            <g key={item.id}>
              <path
                d={path}
                fill="none"
                stroke={item.color}
                strokeWidth={2.2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {sorted.map((point) => (
                <circle
                  key={`${item.id}-${point.date}-${point.value}`}
                  cx={xForDate(point.date)}
                  cy={yForValue(point.value)}
                  r={3.2}
                  fill="#ffffff"
                  stroke={item.color}
                  strokeWidth={2}
                >
                  <title>
                    {`${item.name} · ${formatMonth(point.date)}: ${point.value.toFixed(2)} m (${measurementKindShort(
                      measurementKind
                    )})${
                      point.rainfall !== null && point.rainfall !== undefined
                        ? ` · rainfall ${point.rainfall.toFixed(1)} mm`
                        : ''
                    }`}
                  </title>
                </circle>
              ))}
            </g>
          );
        })}
      </svg>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-1">
        {series.map((item) => (
          <span key={item.id} className="inline-flex items-center gap-1.5 text-[10px] text-slate-600">
            <span className="w-3 h-0.5 rounded" style={{ backgroundColor: item.color }} />
            {item.name}
          </span>
        ))}
        {rainfallMax > 0 && (
          <span className="inline-flex items-center gap-1.5 text-[10px] text-slate-400">
            <span className="w-2.5 h-2.5 rounded-sm bg-sky-300/40 border border-sky-300" />
            Rainfall
          </span>
        )}
      </div>

      <p className="text-[10px] text-slate-400 px-1">
        {measurementKind === 'depth_bgl'
          ? 'Depth increases downward, so a rising water table appears as an upward curve.'
          : 'Elevation increases upward, so a rising water table appears as an upward curve.'}
      </p>
    </div>
  );
}
