import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Box,
  Download,
  Droplets,
  Info,
  Layers3,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { AquiferLayer, AquiferLayerKind, AquiferModel } from '../types';
import {
  AQUIFER_LAYER_KINDS,
  AQUIFER_LAYER_PRESETS,
  computeAquiferAnalysis,
  createAquiferLayer,
  createDefaultAquiferModel,
  aquifersLayerLabel,
  downloadAquiferModelJson,
  loadLocalAquiferModel,
  saveLocalAquiferModel,
} from '../lib/aquifer';
import AquiferCrossSection from './AquiferCrossSection';
import AquiferBlock3D from './AquiferBlock3D';

function formatNumber(value: number | null | undefined, decimals = 1): string {
  if (value === null || value === undefined || !isFinite(value)) return '—';
  return value.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function fieldNumber(value: string, fallback: number): number {
  const parsed = Number(value);
  return isFinite(parsed) ? parsed : fallback;
}

interface AquiferVisualizerProps {
  areaInfluenceM2: number | null;
}

export default function AquiferVisualizer({ areaInfluenceM2 }: AquiferVisualizerProps) {
  const [model, setModel] = useState<AquiferModel>(
    () => loadLocalAquiferModel() ?? createDefaultAquiferModel()
  );
  const [viewMode, setViewMode] = useState<'2d' | '3d'>('2d');
  const [newLayerKind, setNewLayerKind] = useState<AquiferLayerKind>('sand');

  useEffect(() => {
    saveLocalAquiferModel(model);
  }, [model]);

  useEffect(() => {
    if (areaInfluenceM2 === null || !Number.isFinite(areaInfluenceM2) || areaInfluenceM2 <= 0) return;
    setModel((previous) =>
      previous.influenceAreaM2 === areaInfluenceM2
        ? previous
        : { ...previous, influenceAreaM2: areaInfluenceM2, updatedAt: new Date().toISOString() }
    );
  }, [areaInfluenceM2]);

  const analysis = useMemo(() => computeAquiferAnalysis(model), [model]);

  const updateModel = (patch: Partial<AquiferModel>) => {
    setModel((previous) => ({ ...previous, ...patch, updatedAt: new Date().toISOString() }));
  };

  const updateLayer = (id: string, patch: Partial<AquiferLayer>) => {
    updateModel({
      layers: model.layers.map((layer) => (layer.id === id ? { ...layer, ...patch } : layer)),
    });
  };

  const addLayer = () => {
    updateModel({ layers: [...model.layers, createAquiferLayer(newLayerKind)] });
  };

  const removeLayer = (id: string) => {
    if (model.layers.length <= 1) return;
    updateModel({ layers: model.layers.filter((layer) => layer.id !== id) });
  };

  const moveLayer = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= model.layers.length) return;
    const layers = [...model.layers];
    [layers[index], layers[target]] = [layers[target], layers[index]];
    updateModel({ layers });
  };

  const resetModel = () => {
    setModel(createDefaultAquiferModel());
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1.5 max-w-2xl">
            <h2 className="font-display font-bold text-slate-900 text-lg flex items-center gap-2">
              <Layers3 size={18} className="text-amber-600" />
              2D and 3D layered aquifer visualisation
            </h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Build a conceptual geological stack, position the water table, and inspect saturated thickness, transmissivity, storage and recharge relationship in cross-section and isometric block views.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={resetModel}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition-colors"
            >
              <RefreshCw size={13} />
              Reset sample
            </button>
            <button
              type="button"
              onClick={() => downloadAquiferModelJson(model)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 transition-colors"
            >
              <Download size={13} />
              Download model JSON
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5">
            <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400">Total thickness</span>
            <div className="font-mono font-bold text-slate-900 text-xl mt-1">{formatNumber(analysis.totalThicknessM, 1)}</div>
            <span className="text-[10px] text-slate-500">metres</span>
          </div>
          <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3.5">
            <span className="text-[10px] uppercase tracking-wider font-bold text-sky-500">Saturated thickness</span>
            <div className="font-mono font-bold text-sky-800 text-xl mt-1">{formatNumber(analysis.saturatedThicknessM, 1)}</div>
            <span className="text-[10px] text-sky-600">metres</span>
          </div>
          <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-3.5">
            <span className="text-[10px] uppercase tracking-wider font-bold text-teal-600">Transmissivity</span>
            <div className="font-mono font-bold text-teal-800 text-xl mt-1">{formatNumber(analysis.transmissivityM2Day, 1)}</div>
            <span className="text-[10px] text-teal-600">m²/day</span>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-3.5">
            <span className="text-[10px] uppercase tracking-wider font-bold text-slate-400">Weighted Sy</span>
            <div className="font-mono font-bold text-slate-900 text-xl mt-1">{formatNumber(analysis.weightedSpecificYield, 3)}</div>
            <span className="text-[10px] text-slate-500">saturated interval</span>
          </div>
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3.5">
            <span className="text-[10px] uppercase tracking-wider font-bold text-indigo-500">Recharge input</span>
            <div className="font-mono font-bold text-indigo-800 text-xl mt-1">{formatNumber(analysis.rechargeVolumeM3Year, 0)}</div>
            <span className="text-[10px] text-indigo-600">m³/year</span>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5">
            <span className="text-[10px] uppercase tracking-wider font-bold text-amber-600">Drainable storage</span>
            <div className="font-mono font-bold text-amber-800 text-xl mt-1">{formatNumber(analysis.specificYieldStorageM3, 0)}</div>
            <span className="text-[10px] text-amber-700">m³ over area</span>
          </div>
        </div>

        {analysis.warnings.length > 0 && (
          <div className="space-y-1.5">
            {analysis.warnings.map((warning) => (
              <div key={warning} className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                <AlertTriangle size={13} className="shrink-0 mt-0.5" />
                <span>{warning}</span>
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-5">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
                <button
                  type="button"
                  onClick={() => setViewMode('2d')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[11px] font-semibold transition-colors ${
                    viewMode === '2d' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  <Layers3 size={12} />
                  2D cross-section
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('3d')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[11px] font-semibold transition-colors ${
                    viewMode === '3d' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  <Box size={12} />
                  3D block
                </button>
              </div>
              <span className="text-[10px] text-slate-400">Water table: {formatNumber(model.staticWaterLevelM, 1)} m bgl</span>
            </div>
            {viewMode === '2d' ? (
              <AquiferCrossSection model={model} analysis={analysis} />
            ) : (
              <AquiferBlock3D model={model} analysis={analysis} />
            )}
          </div>

          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">Aquifer settings</h3>
              <label className="block space-y-1">
                <span className="text-[10px] text-slate-500">Model name</span>
                <input
                  value={model.name}
                  onChange={(event) => updateModel({ name: event.target.value })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 outline-none focus:border-amber-400"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-[10px] text-slate-500">Ground elevation (m)</span>
                  <input
                    type="number"
                    value={model.groundElevationM}
                    onChange={(event) => updateModel({ groundElevationM: fieldNumber(event.target.value, model.groundElevationM) })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 outline-none focus:border-amber-400"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] text-slate-500">Water table (m bgl)</span>
                  <input
                    type="number"
                    min={0}
                    value={model.staticWaterLevelM}
                    onChange={(event) => updateModel({ staticWaterLevelM: Math.max(0, fieldNumber(event.target.value, model.staticWaterLevelM)) })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 outline-none focus:border-amber-400"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] text-slate-500">Recharge (mm/yr)</span>
                  <input
                    type="number"
                    min={0}
                    value={model.rechargeRateMmYear}
                    onChange={(event) => updateModel({ rechargeRateMmYear: Math.max(0, fieldNumber(event.target.value, model.rechargeRateMmYear)) })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 outline-none focus:border-amber-400"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[10px] text-slate-500">Pumping (m³/day)</span>
                  <input
                    type="number"
                    min={0}
                    value={model.pumpingRateM3Day}
                    onChange={(event) => updateModel({ pumpingRateM3Day: Math.max(0, fieldNumber(event.target.value, model.pumpingRateM3Day)) })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 outline-none focus:border-amber-400"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-[10px] text-slate-500">Influence area (m²)</span>
                <input
                  type="number"
                  min={0}
                  value={model.influenceAreaM2}
                  onChange={(event) => updateModel({ influenceAreaM2: Math.max(0, fieldNumber(event.target.value, model.influenceAreaM2)) })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-700 outline-none focus:border-amber-400"
                />
              </label>
            </div>

            <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-4 space-y-2">
              <h3 className="text-xs font-bold text-sky-800 uppercase tracking-wider flex items-center gap-1.5">
                <Droplets size={13} />
                Water-table summary
              </h3>
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div>
                  <span className="text-slate-500 block">Water-table elevation</span>
                  <span className="font-mono font-semibold text-sky-800">{formatNumber(analysis.waterTableElevationM, 1)} m</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Saturated thickness</span>
                  <span className="font-mono font-semibold text-sky-800">{formatNumber(analysis.saturatedThicknessM, 1)} m</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Recharge volume</span>
                  <span className="font-mono font-semibold text-sky-800">{formatNumber(analysis.rechargeVolumeM3Year, 0)} m³/yr</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Pumping volume</span>
                  <span className="font-mono font-semibold text-sky-800">{formatNumber(analysis.pumpingVolumeM3Year, 0)} m³/yr</span>
                </div>
              </div>
              <p className="text-[10px] text-sky-700/80 leading-relaxed">
                Transmissivity = Σ K<sub>i</sub> × saturated thickness<sub>i</sub>. Weighted Sy is thickness-weighted over the saturated layers.
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-3 py-2.5">
            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
              <Layers3 size={13} />
              Geological layers
            </h3>
            <div className="flex items-center gap-2">
              <select
                value={newLayerKind}
                onChange={(event) => setNewLayerKind(event.target.value as AquiferLayerKind)}
                className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] text-slate-600 outline-none focus:border-amber-400"
              >
                {AQUIFER_LAYER_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {AQUIFER_LAYER_PRESETS[kind].name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={addLayer}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white border border-slate-200 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
              >
                <Plus size={11} />
                Add layer
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-[820px] w-full text-xs">
              <thead className="bg-slate-50 text-slate-500">
                <tr>
                  <th className="text-left font-semibold px-3 py-2">Layer</th>
                  <th className="text-left font-semibold px-2 py-2">Type</th>
                  <th className="text-right font-semibold px-2 py-2">Thickness (m)</th>
                  <th className="text-right font-semibold px-2 py-2">K (m/day)</th>
                  <th className="text-right font-semibold px-2 py-2">Sy</th>
                  <th className="text-right font-semibold px-2 py-2">Saturated (m)</th>
                  <th className="text-right font-semibold px-2 py-2">T (m²/day)</th>
                  <th className="text-center font-semibold px-2 py-2">Order</th>
                  <th className="text-center font-semibold px-2 py-2">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {model.layers.map((layer, index) => {
                  const item = analysis.layers[index];
                  return (
                    <tr key={layer.id}>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: layer.color }} />
                          <input
                            value={layer.name}
                            onChange={(event) => updateLayer(layer.id, { name: event.target.value })}
                            className="w-36 bg-transparent font-semibold text-slate-700 outline-none border-b border-transparent focus:border-amber-400 py-0.5"
                          />
                        </div>
                      </td>
                      <td className="px-2 py-2">
                        <select
                          value={layer.kind}
                          onChange={(event) => {
                            const kind = event.target.value as AquiferLayerKind;
                            const preset = AQUIFER_LAYER_PRESETS[kind];
                            updateLayer(layer.id, {
                              kind,
                              name: layer.name || preset.name,
                              color: preset.color,
                            });
                          }}
                          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 outline-none focus:border-amber-400"
                        >
                          {AQUIFER_LAYER_KINDS.map((kind) => (
                            <option key={kind} value={kind}>
                              {aquifersLayerLabel(kind)}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2 py-2 text-right">
                        <input
                          type="number"
                          min={0.1}
                          step="0.1"
                          value={layer.thicknessM}
                          onChange={(event) => updateLayer(layer.id, { thicknessM: Math.max(0.1, fieldNumber(event.target.value, layer.thicknessM)) })}
                          className="w-20 rounded-md border border-slate-200 bg-white px-2 py-1 text-right font-mono text-slate-700 outline-none focus:border-amber-400"
                        />
                      </td>
                      <td className="px-2 py-2 text-right">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={layer.hydraulicConductivityMday}
                          onChange={(event) => updateLayer(layer.id, { hydraulicConductivityMday: Math.max(0, fieldNumber(event.target.value, layer.hydraulicConductivityMday)) })}
                          className="w-20 rounded-md border border-slate-200 bg-white px-2 py-1 text-right font-mono text-slate-700 outline-none focus:border-amber-400"
                        />
                      </td>
                      <td className="px-2 py-2 text-right">
                        <input
                          type="number"
                          min={0}
                          max={1}
                          step="0.001"
                          value={layer.specificYield}
                          onChange={(event) => updateLayer(layer.id, { specificYield: Math.min(1, Math.max(0, fieldNumber(event.target.value, layer.specificYield))) })}
                          className="w-20 rounded-md border border-slate-200 bg-white px-2 py-1 text-right font-mono text-slate-700 outline-none focus:border-amber-400"
                        />
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-slate-600">
                        {formatNumber(item?.saturatedThicknessM ?? 0, 1)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono text-slate-600">
                        {formatNumber(item?.transmissivityM2Day ?? 0, 1)}
                      </td>
                      <td className="px-2 py-2">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => moveLayer(index, -1)}
                            disabled={index === 0}
                            className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 disabled:opacity-25"
                            title="Move layer up"
                          >
                            <ArrowUp size={12} />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveLayer(index, 1)}
                            disabled={index === model.layers.length - 1}
                            className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 disabled:opacity-25"
                            title="Move layer down"
                          >
                            <ArrowDown size={12} />
                          </button>
                        </div>
                      </td>
                      <td className="px-2 py-2 text-center">
                        <button
                          type="button"
                          onClick={() => removeLayer(layer.id)}
                          disabled={model.layers.length <= 1}
                          className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-25 disabled:cursor-not-allowed"
                          title="Remove layer"
                        >
                          <Trash2 size={12} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 flex items-start gap-2.5">
          <Info size={15} className="text-slate-500 shrink-0 mt-0.5" />
          <p className="text-[11px] text-slate-500 leading-relaxed">
            Layer ordering is from ground surface downward. The visualisation is a conceptual interpretation, not a gridded geological model or a calibrated aquifer parameter set.
          </p>
        </div>
      </div>
    </div>
  );
}
