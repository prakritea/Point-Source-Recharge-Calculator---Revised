import React from 'react';

export interface RainfallBarSeries {
  id: string;
  name: string;
  color: string;
  values: (number | null)[];
}

interface RainfallBarChartProps {
  labels: string[];
  series: RainfallBarSeries[];
  height?: number;
  unit?: string;
  emptyMessage?: string;
  maxLabels?: number;
}

const VIEW_WIDTH = 800;

function formatAxisValue(value: number): string {
  if (value >= 100) return value.toFixed(0);
  if (value >= 10) return value.toFixed(0);
  return value.toFixed(1);
}

export default function RainfallBarChart({
  labels,
  series,
  height = 280,
  unit = 'mm',
  emptyMessage = 'Add rainfall data to see this chart.',
  maxLabels = 14,
}: RainfallBarChartProps) {
  const values = series.flatMap((item) => item.values).filter((value): value is number => value !== null && isFinite(value));
  const maxValue = values.length > 0 ? Math.max(...values) : 0;

  if (labels.length === 0 || values.length === 0) {
    return (
      <div className="h-40 flex items-center justify-center text-center text-xs text-slate-400 px-4">
        {emptyMessage}
      </div>
    );
  }

  const margin = { top: 16, right: 16, bottom: 38, left: 52 };
  const plotWidth = VIEW_WIDTH - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const plotBottom = margin.top + plotHeight;
  const yMax = maxValue > 0 ? maxValue * 1.08 : 1;
  const yFor = (value: number) => margin.top + ((yMax - value) / yMax) * plotHeight;
  const groupWidth = plotWidth / labels.length;
  const barRegion = groupWidth * 0.76;
  const barWidth = Math.max(1.5, barRegion / Math.max(series.length, 1));
  const yTicks = Array.from({ length: 5 }, (_, index) => (yMax * index) / 4);
  const labelStep = labels.length <= maxLabels ? 1 : Math.ceil(labels.length / maxLabels);

  return (
    <div className="space-y-2">
      <svg
        viewBox={`0 0 ${VIEW_WIDTH} ${height}`}
        className="w-full h-auto"
        role="img"
        aria-label="Rainfall bar chart"
      >
        {yTicks.map((value, index) => (
          <g key={`y-${index}`}>
            <line
              x1={margin.left}
              y1={yFor(value)}
              x2={VIEW_WIDTH - margin.right}
              y2={yFor(value)}
              stroke="#e2e8f0"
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
              {formatAxisValue(value)}
            </text>
          </g>
        ))}

        <line
          x1={margin.left}
          y1={margin.top}
          x2={margin.left}
          y2={plotBottom}
          stroke="#cbd5e1"
          strokeWidth={1}
        />
        <line
          x1={margin.left}
          y1={plotBottom}
          x2={VIEW_WIDTH - margin.right}
          y2={plotBottom}
          stroke="#cbd5e1"
          strokeWidth={1}
        />

        {labels.map((label, labelIndex) => {
          const groupStart = margin.left + groupWidth * labelIndex;
          const showLabel =
            labelIndex % labelStep === 0 || labelIndex === labels.length - 1;
          return (
            <g key={`${label}-${labelIndex}`}>
              {series.map((item, seriesIndex) => {
                const value = item.values[labelIndex];
                if (value === null || value === undefined || !isFinite(value) || value <= 0) {
                  return null;
                }
                const x = groupStart + (groupWidth - barRegion) / 2 + seriesIndex * barWidth;
                const barHeight = (value / yMax) * plotHeight;
                return (
                  <rect
                    key={item.id}
                    x={x}
                    y={plotBottom - barHeight}
                    width={Math.max(barWidth - 0.8, 1)}
                    height={barHeight}
                    fill={item.color}
                    opacity={0.82}
                    rx={1.5}
                  >
                    <title>{`${label} · ${item.name}: ${value.toFixed(1)} ${unit}`}</title>
                  </rect>
                );
              })}
              {showLabel && (
                <text
                  x={groupStart + groupWidth / 2}
                  y={plotBottom + 17}
                  textAnchor="middle"
                  className="fill-slate-400 font-mono"
                  fontSize={8}
                >
                  {label}
                </text>
              )}
            </g>
          );
        })}

        <text
          x={14}
          y={margin.top + plotHeight / 2}
          textAnchor="middle"
          transform={`rotate(-90 14 ${margin.top + plotHeight / 2})`}
          className="fill-slate-500 font-sans"
          fontSize={9}
          fontWeight={600}
        >
          Rainfall ({unit})
        </text>
      </svg>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-1">
        {series.map((item) => (
          <span key={item.id} className="inline-flex items-center gap-1.5 text-[10px] text-slate-600">
            <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: item.color }} />
            {item.name}
          </span>
        ))}
      </div>
    </div>
  );
}
