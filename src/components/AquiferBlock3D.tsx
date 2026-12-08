import React from 'react';
import type { AquiferModel } from '../types';
import type { AquiferAnalysis } from '../lib/aquifer';

interface AquiferBlock3DProps {
  model: AquiferModel;
  analysis: AquiferAnalysis;
}

const VIEW_WIDTH = 900;
const VIEW_HEIGHT = 500;

export default function AquiferBlock3D({ model, analysis }: AquiferBlock3DProps) {
  const x0 = 178;
  const y0 = 246;
  const width = 470;
  const depthX = 140;
  const depthY = -88;
  const heightPx = 212;
  const total = Math.max(analysis.totalThicknessM, 0.01);
  const depthYFor = (depth: number) =>
    y0 + (Math.max(0, Math.min(total, depth)) / total) * heightPx;
  const waterDepth = Math.max(0, Math.min(total, analysis.waterTableDepthM));
  const waterY = depthYFor(waterDepth);

  if (analysis.layers.length === 0 || analysis.totalThicknessM <= 0) {
    return (
      <div className="h-52 flex items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-xs text-slate-500">
        Add at least one aquifer layer to draw the 3D block diagram.
      </div>
    );
  }

  const rechargeX = x0 + width * 0.3;
  const pumpingX = x0 + width * 0.72;

  return (
    <div className="space-y-2">
      <svg
        viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
        className="w-full h-auto rounded-xl border border-slate-200 bg-slate-50"
        role="img"
        aria-label="Three-dimensional aquifer block diagram"
      >
        <defs>
          <linearGradient id="block-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F5F8FA" />
            <stop offset="100%" stopColor="#eef2f7" />
          </linearGradient>
          <marker id="block-flow-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="#0f766e" />
          </marker>
          <marker id="block-blue-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="#1A5FA8" />
          </marker>
          <marker id="block-red-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" fill="#e11d48" />
          </marker>
        </defs>

        <rect x={0} y={0} width={VIEW_WIDTH} height={VIEW_HEIGHT} fill="url(#block-sky)" rx={12} />
        <text x={28} y={30} className="fill-slate-500 font-sans" fontSize={10} fontWeight={700}>
          THREE-DIMENSIONAL CONCEPTUAL AQUIFER BLOCK
        </text>
        <text x={VIEW_WIDTH - 28} y={30} textAnchor="end" className="fill-slate-400 font-mono" fontSize={9}>
          Isometric schematic · not to scale
        </text>

        <polygon
          points={`${x0},${y0} ${x0 + width},${y0} ${x0 + width + depthX},${y0 + depthY} ${x0 + depthX},${y0 + depthY}`}
          fill="#65a30d"
          opacity={0.65}
        />
        <polygon
          points={`${x0},${y0} ${x0 + width},${y0} ${x0 + width + depthX},${y0 + depthY} ${x0 + depthX},${y0 + depthY}`}
          fill="none"
          stroke="#4d7c0f"
          strokeWidth={1.5}
        />

        {analysis.layers.map((item) => {
          const top = depthYFor(item.topDepthM);
          const bottom = depthYFor(item.bottomDepthM);
          const isSaturated = item.saturatedThicknessM > 0;
          return (
            <g key={`block-${item.layer.id}`}>
              <polygon
                points={`${x0 + width},${top} ${x0 + width + depthX},${top + depthY} ${x0 + width + depthX},${bottom + depthY} ${x0 + width},${bottom}`}
                fill={item.layer.color}
                opacity={0.55}
                stroke="#ffffff"
                strokeWidth={0.8}
              />
              <polygon
                points={`${x0},${top} ${x0 + width},${top} ${x0 + width},${bottom} ${x0},${bottom}`}
                fill={item.layer.color}
                opacity={isSaturated ? 0.92 : 0.8}
                stroke="#ffffff"
                strokeWidth={0.9}
              >
                <title>{`${item.layer.name}: ${item.layer.thicknessM.toFixed(1)} m thick, saturated thickness ${item.saturatedThicknessM.toFixed(1)} m`}</title>
              </polygon>
              {isSaturated && (
                <rect
                  x={x0}
                  y={Math.max(top, waterY)}
                  width={width}
                  height={Math.max(0, bottom - Math.max(top, waterY))}
                  fill="#1A5FA8"
                  opacity={0.16}
                  pointerEvents="none"
                />
              )}
              <line
                x1={x0 + width}
                y1={(top + bottom) / 2}
                x2={x0 + width + depthX + 12}
                y2={(top + bottom) / 2 + depthY / 2}
                stroke="#8EA0B2"
                strokeWidth={1}
              />
              <text
                x={x0 + width + depthX + 17}
                y={(top + bottom) / 2 + depthY / 2 - 3}
                className="fill-slate-700 font-sans"
                fontSize={9.5}
                fontWeight={600}
              >
                {item.layer.name}
              </text>
              <text
                x={x0 + width + depthX + 17}
                y={(top + bottom) / 2 + depthY / 2 + 9}
                className="fill-slate-400 font-mono"
                fontSize={8}
              >
                {item.layer.thicknessM.toFixed(1)} m
              </text>
            </g>
          );
        })}

        <polygon
          points={`${x0},${waterY} ${x0 + width},${waterY} ${x0 + width + depthX},${waterY + depthY} ${x0 + depthX},${waterY + depthY}`}
          fill="#3572AC"
          opacity={0.28}
          stroke="#1A5FA8"
          strokeWidth={1.5}
          strokeDasharray="6 3"
        />
        <line x1={x0} y1={waterY} x2={x0 + width} y2={waterY} stroke="#1A5FA8" strokeWidth={2.5} />
        <text x={x0 + 10} y={waterY - 8} className="fill-sky-700 font-sans" fontSize={9.5} fontWeight={700}>
          Water table · {analysis.waterTableDepthM.toFixed(1)} m bgl
        </text>

        {[0.18, 0.26, 0.34, 0.42, 0.5, 0.58, 0.66].map((fraction) => {
          const x = x0 + width * fraction;
          return (
            <line
              key={`flow-${fraction}`}
              x1={x - 13}
              y1={waterY + 20}
              x2={x}
              y2={waterY + 20}
              stroke="#0f766e"
              strokeWidth={1.5}
              markerEnd="url(#block-flow-arrow)"
              opacity={0.65}
            />
          );
        })}
        <text x={x0 + width * 0.48} y={waterY + 36} textAnchor="middle" className="fill-teal-700 font-sans" fontSize={8.5} fontWeight={600}>
          Indicative flow toward pumping stress
        </text>

        <g>
          <rect x={rechargeX - 5} y={y0 - 10} width={10} height={16} fill="#124A86" rx={2} />
          <line x1={rechargeX} y1={y0 + 6} x2={rechargeX} y2={waterY + 6} stroke="#3572AC" strokeWidth={3} markerEnd="url(#block-blue-arrow)" />
          <line x1={rechargeX - 15} y1={y0 - 5} x2={rechargeX - 6} y2={y0 + 5} stroke="#1A5FA8" strokeWidth={2} markerEnd="url(#block-blue-arrow)" />
          <line x1={rechargeX + 15} y1={y0 - 5} x2={rechargeX + 6} y2={y0 + 5} stroke="#1A5FA8" strokeWidth={2} markerEnd="url(#block-blue-arrow)" />
          <text x={rechargeX} y={y0 - 19} textAnchor="middle" className="fill-sky-700 font-sans" fontSize={9} fontWeight={700}>
            Recharge
          </text>
        </g>

        <g>
          <rect x={pumpingX - 4} y={y0 - 11} width={8} height={17} fill="#be123c" rx={2} />
          <line x1={pumpingX} y1={y0 + 6} x2={pumpingX} y2={y0 + heightPx * 0.75} stroke="#3D4E5E" strokeWidth={4} />
          <rect x={pumpingX - 7} y={waterY + 10} width={14} height={Math.max(16, y0 + heightPx * 0.75 - waterY - 10)} fill="#e11d48" opacity={0.35} rx={2} />
          <line x1={pumpingX} y1={y0 + heightPx * 0.75} x2={pumpingX} y2={y0 + 6} stroke="#e11d48" strokeWidth={2} markerEnd="url(#block-red-arrow)" opacity={0.85} />
          <path
            d={`M ${pumpingX - 76} ${waterY} Q ${pumpingX - 10} ${waterY + 4} ${pumpingX} ${waterY + 30}`}
            fill="none"
            stroke="#e11d48"
            strokeWidth={1.5}
            strokeDasharray="4 3"
            opacity={0.7}
          />
          <text x={pumpingX} y={y0 - 19} textAnchor="middle" className="fill-rose-700 font-sans" fontSize={9} fontWeight={700}>
            Pumping
          </text>
        </g>

        <g transform={`translate(38, 410)`}>
          <line x1={0} y1={0} x2={0} y2={-64} stroke="#6B7E90" strokeWidth={1.5} markerEnd="url(#block-flow-arrow)" />
          <text x={0} y={-70} textAnchor="middle" className="fill-slate-500 font-mono" fontSize={8}>
            Elevation
          </text>
          <line x1={20} y1={10} x2={62} y2={-14} stroke="#6B7E90" strokeWidth={1.2} />
          <text x={68} y={-18} className="fill-slate-500 font-mono" fontSize={8}>
            Ground surface
          </text>
          <line x1={20} y1={24} x2={62} y2={0} stroke="#1A5FA8" strokeWidth={1.2} strokeDasharray="3 2" />
          <text x={68} y={-4} className="fill-slate-500 font-mono" fontSize={8}>
            Water table
          </text>
        </g>

        <g transform={`translate(${VIEW_WIDTH - 250}, 402)`}>
          <rect x={0} y={0} width={11} height={11} fill="#3572AC" opacity={0.65} rx={2} />
          <text x={17} y={9} className="fill-slate-500 font-sans" fontSize={8.5}>
            Saturated zone
          </text>
          <line x1={124} y1={6} x2={148} y2={6} stroke="#0f766e" strokeWidth={2} markerEnd="url(#block-flow-arrow)" />
          <text x={155} y={9} className="fill-slate-500 font-sans" fontSize={8.5}>
            Flow
          </text>
        </g>

        <text x={x0} y={y0 - 34} className="fill-lime-800 font-mono" fontSize={8.5}>
          Ground {model.groundElevationM.toFixed(1)} m · total modelled thickness {analysis.totalThicknessM.toFixed(1)} m
        </text>
      </svg>
      <p className="text-[10px] text-slate-400 leading-relaxed">
        The 3D block is an illustrative isometric rendering of the layer stack, water table and hydraulic features. It does not represent a gridded geological model.
      </p>
    </div>
  );
}
