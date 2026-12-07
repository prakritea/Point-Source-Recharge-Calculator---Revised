import React from 'react';
import type { AquiferModel } from '../types';
import type { AquiferAnalysis } from '../lib/aquifer';

interface AquiferCrossSectionProps {
  model: AquiferModel;
  analysis: AquiferAnalysis;
}

const VIEW_WIDTH = 900;
const VIEW_HEIGHT = 430;

function formatDepth(value: number): string {
  if (!isFinite(value)) return '—';
  return Math.abs(value) >= 100 ? value.toFixed(0) : value.toFixed(1);
}

export default function AquiferCrossSection({ model, analysis }: AquiferCrossSectionProps) {
  const margin = { left: 64, right: 148, top: 44, bottom: 58 };
  const plotWidth = VIEW_WIDTH - margin.left - margin.right;
  const plotHeight = VIEW_HEIGHT - margin.top - margin.bottom;
  const groundY = margin.top;
  const bottomY = groundY + plotHeight;
  const totalDepth = Math.max(analysis.totalThicknessM, 0.01);
  const depthY = (depth: number) => groundY + (Math.max(0, Math.min(totalDepth, depth)) / totalDepth) * plotHeight;
  const waterTableDepth = Math.max(0, Math.min(totalDepth, analysis.waterTableDepthM));
  const waterTableY = depthY(waterTableDepth);
  const rechargeX = margin.left + plotWidth * 0.28;
  const pumpingX = margin.left + plotWidth * 0.72;
  const pumpingBottom = groundY + plotHeight * 0.72;

  if (analysis.layers.length === 0 || analysis.totalThicknessM <= 0) {
    return (
      <div className="h-52 flex items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-500">
        Add at least one aquifer layer with a positive thickness to draw the cross-section.
      </div>
    );
  }

  const depthTicks = Array.from({ length: 5 }, (_, index) => (totalDepth * index) / 4);
  const flowArrows = [0.34, 0.42, 0.5, 0.58, 0.66];

  return (
    <div className="space-y-2">
      <svg
        viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
        className="w-full h-auto rounded-xl border border-slate-200 bg-slate-50"
        role="img"
        aria-label="Two-dimensional aquifer cross-section"
      >
        <defs>
          <linearGradient id="sky-gradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f8fafc" />
            <stop offset="100%" stopColor="#e2e8f0" />
          </linearGradient>
          <pattern id="saturated-hatch" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="12" stroke="#0284c7" strokeWidth="2" opacity="0.2" />
          </pattern>
          <marker id="flow-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="#0f766e" />
          </marker>
          <marker id="recharge-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="#0284c7" />
          </marker>
          <marker id="pump-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="#e11d48" />
          </marker>
        </defs>

        <rect x={0} y={0} width={VIEW_WIDTH} height={VIEW_HEIGHT} fill="url(#sky-gradient)" rx={12} />

        <text x={margin.left} y={22} className="fill-slate-500 font-sans" fontSize={10} fontWeight={700}>
          CONCEPTUAL GEOLOGICAL SECTION
        </text>
        <text x={VIEW_WIDTH - margin.right} y={22} textAnchor="end" className="fill-slate-400 font-mono" fontSize={9}>
          Vertical exaggeration not to scale
        </text>

        {analysis.layers.map((item) => {
          const yTop = depthY(item.topDepthM);
          const yBottom = depthY(item.bottomDepthM);
          const mid = (yTop + yBottom) / 2;
          return (
            <g key={item.layer.id}>
              <rect
                x={margin.left}
                y={yTop}
                width={plotWidth}
                height={Math.max(1, yBottom - yTop)}
                fill={item.layer.color}
                opacity={0.86}
              >
                <title>{`${item.layer.name}: ${item.layer.thicknessM.toFixed(1)} m thick, K = ${item.layer.hydraulicConductivityMday} m/day`}</title>
              </rect>
              <line
                x1={margin.left}
                y1={yBottom}
                x2={margin.left + plotWidth}
                y2={yBottom}
                stroke="#ffffff"
                strokeWidth={1.2}
                opacity={0.8}
              />
              <line
                x1={margin.left + plotWidth}
                y1={mid}
                x2={margin.left + plotWidth + 12}
                y2={mid}
                stroke="#94a3b8"
                strokeWidth={1}
              />
              <text
                x={margin.left + plotWidth + 16}
                y={mid - 4}
                className="fill-slate-700 font-sans"
                fontSize={10}
                fontWeight={600}
              >
                {item.layer.name}
              </text>
              <text
                x={margin.left + plotWidth + 16}
                y={mid + 9}
                className="fill-slate-400 font-mono"
                fontSize={8.5}
              >
                {item.layer.thicknessM.toFixed(1)} m · K {item.layer.hydraulicConductivityMday} m/d
              </text>
            </g>
          );
        })}

        <rect
          x={margin.left}
          y={waterTableY}
          width={plotWidth}
          height={Math.max(0, bottomY - waterTableY)}
          fill="url(#saturated-hatch)"
          pointerEvents="none"
        />
        <rect
          x={margin.left}
          y={groundY}
          width={plotWidth}
          height={4}
          fill="#365314"
          opacity={0.75}
        />

        <line
          x1={margin.left}
          y1={waterTableY}
          x2={margin.left + plotWidth}
          y2={waterTableY}
          stroke="#0284c7"
          strokeWidth={2}
          strokeDasharray="8 4"
        />
        <text x={margin.left + 10} y={waterTableY - 7} className="fill-sky-700 font-sans" fontSize={10} fontWeight={700}>
          Water table · {formatDepth(model.staticWaterLevelM)} m bgl · {formatDepth(analysis.waterTableElevationM)} m elevation
        </text>

        <line
          x1={margin.left}
          y1={groundY}
          x2={margin.left}
          y2={bottomY}
          stroke="#94a3b8"
          strokeWidth={1}
        />
        <line
          x1={margin.left}
          y1={bottomY}
          x2={margin.left + plotWidth}
          y2={bottomY}
          stroke="#94a3b8"
          strokeWidth={1}
        />

        {depthTicks.map((depth, index) => (
          <g key={`depth-${index}`}>
            <line
              x1={margin.left - 4}
              y1={depthY(depth)}
              x2={margin.left}
              y2={depthY(depth)}
              stroke="#94a3b8"
              strokeWidth={1}
            />
            <text
              x={margin.left - 8}
              y={depthY(depth) + 3}
              textAnchor="end"
              className="fill-slate-400 font-mono"
              fontSize={9}
            >
              {formatDepth(depth)} m
            </text>
          </g>
        ))}

        <g>
          <text x={14} y={groundY + plotHeight / 2} textAnchor="middle" transform={`rotate(-90 14 ${groundY + plotHeight / 2})`} className="fill-slate-500 font-sans" fontSize={9} fontWeight={700}>
            DEPTH BELOW GROUND
          </text>
        </g>

        <g>
          <rect x={rechargeX - 5} y={groundY - 9} width={10} height={15} fill="#0369a1" rx={2} />
          <line x1={rechargeX} y1={groundY + 6} x2={rechargeX} y2={waterTableY + 8} stroke="#0ea5e9" strokeWidth={3} markerEnd="url(#recharge-arrow)" />
          <line x1={rechargeX - 16} y1={groundY - 4} x2={rechargeX - 7} y2={groundY + 4} stroke="#0284c7" strokeWidth={2} markerEnd="url(#recharge-arrow)" />
          <line x1={rechargeX + 16} y1={groundY - 4} x2={rechargeX + 7} y2={groundY + 4} stroke="#0284c7" strokeWidth={2} markerEnd="url(#recharge-arrow)" />
          <text x={rechargeX} y={groundY - 16} textAnchor="middle" className="fill-sky-700 font-sans" fontSize={9.5} fontWeight={700}>
            Recharge structure
          </text>
          <text x={rechargeX} y={groundY - 5} textAnchor="middle" className="fill-sky-500 font-mono" fontSize={8}>
            {model.rechargeRateMmYear.toFixed(0)} mm/yr
          </text>
        </g>

        <g>
          <rect x={pumpingX - 4} y={groundY - 10} width={8} height={16} fill="#be123c" rx={2} />
          <line x1={pumpingX} y1={groundY + 6} x2={pumpingX} y2={pumpingBottom} stroke="#475569" strokeWidth={4} />
          <rect x={pumpingX - 7} y={waterTableY + 12} width={14} height={Math.max(18, pumpingBottom - waterTableY - 14)} fill="#e11d48" opacity={0.35} rx={3} />
          <line x1={pumpingX} y1={pumpingBottom} x2={pumpingX} y2={groundY + 6} stroke="#e11d48" strokeWidth={2} markerEnd="url(#pump-arrow)" opacity={0.85} />
          <path
            d={`M ${pumpingX - 86} ${waterTableY} Q ${pumpingX - 12} ${waterTableY + 4} ${pumpingX} ${waterTableY + 34}`}
            fill="none"
            stroke="#e11d48"
            strokeWidth={1.5}
            strokeDasharray="4 3"
            opacity={0.7}
          />
          <text x={pumpingX} y={groundY - 16} textAnchor="middle" className="fill-rose-700 font-sans" fontSize={9.5} fontWeight={700}>
            Pumping well
          </text>
          <text x={pumpingX} y={groundY - 5} textAnchor="middle" className="fill-rose-500 font-mono" fontSize={8}>
            {model.pumpingRateM3Day.toFixed(0)} m³/day
          </text>
          <text x={pumpingX + 12} y={waterTableY + 34} className="fill-rose-500 font-sans" fontSize={8}>
            drawdown cone
          </text>
        </g>

        {flowArrows.map((fraction) => {
          const x = margin.left + plotWidth * fraction;
          return (
            <line
              key={`flow-${fraction}`}
              x1={x - 14}
              y1={waterTableY + 18}
              x2={x}
              y2={waterTableY + 18}
              stroke="#0f766e"
              strokeWidth={1.5}
              markerEnd="url(#flow-arrow)"
              opacity={0.65}
            />
          );
        })}
        <text x={margin.left + plotWidth * 0.5} y={waterTableY + 34} textAnchor="middle" className="fill-teal-700 font-sans" fontSize={8.5} fontWeight={600}>
          Indicative groundwater flow toward pumping stress
        </text>

        <g transform={`translate(${margin.left}, ${VIEW_HEIGHT - 20})`}>
          <rect x={0} y={-2} width={12} height={12} fill="#0284c7" opacity={0.7} rx={2} />
          <text x={18} y={8} className="fill-slate-500 font-sans" fontSize={8.5}>
            Recharge / saturated zone
          </text>
          <rect x={174} y={-2} width={12} height={12} fill="#e11d48" opacity={0.5} rx={2} />
          <text x={192} y={8} className="fill-slate-500 font-sans" fontSize={8.5}>
            Pumping stress
          </text>
          <line x1={318} y1={4} x2={340} y2={4} stroke="#0f766e" strokeWidth={2} markerEnd="url(#flow-arrow)" />
          <text x={348} y={8} className="fill-slate-500 font-sans" fontSize={8.5}>
            Flow direction
          </text>
        </g>

        <text x={margin.left} y={groundY - 16} className="fill-lime-800 font-mono" fontSize={8.5}>
          Ground {formatDepth(model.groundElevationM)} m
        </text>
      </svg>
      <p className="text-[10px] text-slate-400 leading-relaxed">
        This is a conceptual geological interpretation. It is not a calibrated hydrogeological section; layer geometry and flow directions must be verified with site data.
      </p>
    </div>
  );
}
