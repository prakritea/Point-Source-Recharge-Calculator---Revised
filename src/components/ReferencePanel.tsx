/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import { Search, Info, HelpCircle } from 'lucide-react';
import { GeologicalFormation, FORMATIONS, TOOLTIPS } from '../types';
import Tooltip from './Tooltip';

interface ReferencePanelProps {
  // Current values
  specificYield: number | null;
  netRiseGwl: number;
  apportionment: number;
  apportionedRise: number;
  areaInfluence: number;
  pointSourceRecharge: number | null;

  // Selected state & selection callback
  selectedFormationId: string | null;
  isCustomYield: boolean;
  onSelectFormation: (formationId: string) => void;
  isValid: boolean;
  periodLabel?: string;
  isDecline?: boolean;
}

export default function ReferencePanel({
  specificYield,
  netRiseGwl,
  apportionment,
  apportionedRise,
  areaInfluence,
  pointSourceRecharge,
  selectedFormationId,
  isCustomYield,
  onSelectFormation,
  isValid,
  periodLabel,
  isDecline = false,
}: ReferencePanelProps) {
  const [tableSearch, setTableSearch] = useState('');

  // Number formatting helper
  const formatNumber = (val: number, decimals: number = 3) => {
    if (isNaN(val) || !isFinite(val)) return '0.000';
    return val.toLocaleString(undefined, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  };

  // Filter formations for the reference table
  const filteredFormations = useMemo(() => {
    if (!tableSearch.trim()) return FORMATIONS;
    return FORMATIONS.filter((f) =>
      f.name.toLowerCase().includes(tableSearch.toLowerCase()) ||
      f.category.toLowerCase().includes(tableSearch.toLowerCase())
    );
  }, [tableSearch]);

  const alluvialGroup = filteredFormations.filter((f) => f.category === 'ALLUVIAL AREAS');
  const hardRockGroup = filteredFormations.filter((f) => f.category === 'HARD ROCK AREAS');

  return (
    <div className="space-y-6 lg:sticky lg:top-20" id="reference-panel-root">
      {/* SECTION 1: Current Parameter Values */}
      <div className="bg-brand-navy text-white rounded-2xl p-5 border border-brand-navy">
        <h3 className="text-sm font-bold text-sky-200 uppercase tracking-widest mb-4 flex items-center gap-2">
          <span>Live Parameters Summary</span>
          <span className="text-[10px] text-sky-300/80 font-mono font-medium">
            Live
          </span>
        </h3>

        <div className="space-y-3 font-sans text-xs">
          {/* Specific Yield */}
          <div className="flex items-center justify-between py-1.5 border-b border-slate-800/80">
            <div className="flex items-center text-slate-300">
              <span>Specific Yield (Sy)</span>
              <Tooltip content={TOOLTIPS.specificYield} id="tooltip-summary-sy" />
            </div>
            <span className="font-mono font-semibold text-sky-300">
              {specificYield !== null ? formatNumber(specificYield, 4) : '—'}
              {isCustomYield && (
                <span className="ml-1 text-[10px] bg-amber-500/20 text-amber-300 px-1 rounded">Custom</span>
              )}
            </span>
          </div>

          {/* Net Rise */}
          <div className="flex items-center justify-between py-1.5 border-b border-slate-800/80">
            <div className="flex items-center text-slate-300">
              <span>Groundwater-level change (period)</span>
              <Tooltip content={TOOLTIPS.netRiseGwl} id="tooltip-summary-rise" />
            </div>
            <span className="font-mono text-slate-200">{formatNumber(netRiseGwl, 2)} m</span>
          </div>

          {/* Apportionment */}
          <div className="flex items-center justify-between py-1.5 border-b border-slate-800/80">
            <div className="flex items-center text-slate-300">
              <span>Assumed structure contribution</span>
              <Tooltip content={TOOLTIPS.apportionment} id="tooltip-summary-apportionment" />
            </div>
            <span className="font-mono text-slate-200">{apportionment}%</span>
          </div>

          {/* Apportioned Rise */}
          <div className="flex items-center justify-between py-1.5 border-b border-slate-800/80">
            <div className="flex items-center text-slate-300">
              <span>Apportioned water-level change (Hr)</span>
              <Tooltip content={TOOLTIPS.apportionedRise} id="tooltip-summary-apportioned-rise" />
            </div>
            <span className="font-mono text-sky-300 font-semibold">{formatNumber(apportionedRise, 3)} m</span>
          </div>

          {/* Area of Influence */}
          <div className="flex items-center justify-between py-1.5 border-b border-slate-800/80">
            <div className="flex items-center text-slate-300">
              <span>Area of Influence (A)</span>
              <Tooltip content={TOOLTIPS.areaInfluence} id="tooltip-summary-area" />
            </div>
            <span className="font-mono text-slate-200">{formatNumber(areaInfluence, 0)} m²</span>
          </div>

          {/* Point Source Recharge */}
          <div className="flex items-center justify-between pt-2">
            <div className="flex items-center text-sky-400 font-medium">
              <span>Indicative storage {isDecline ? 'decline' : 'change'} (Q)</span>
              <Tooltip content={TOOLTIPS.pointSourceRecharge} id="tooltip-summary-q" />
            </div>
            <span className="font-mono text-emerald-400 font-bold text-sm">
              {isValid && pointSourceRecharge !== null ? `${formatNumber(pointSourceRecharge, 3)} m³` : 'Invalid Inputs'}
            </span>
          </div>
          <p className="pt-1 text-[10px] leading-snug text-slate-400">
            {periodLabel ? `Reporting period: ${periodLabel}. ` : ''}
            Indicative storage change under user assumptions; not measured recharge.
          </p>
        </div>
      </div>

      {/* SECTION 2: CGWB Recommended Specific Yield Reference Table */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider">
            Indicative Specific-Yield Reference Values
          </h3>
          <p className="text-[10px] text-amber-700 leading-snug -mt-2 mb-1">
            Unverified until each value is checked against its original CGWB source and table. Treat as indicative reference values, not site-specific design values.
          </p>
          <span className="text-[10px] text-slate-400 font-sans">
            Click row to use base value
          </span>
        </div>

        {/* Search for Table */}
        <div className="relative mb-3">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            className="w-full text-xs font-sans pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg placeholder:text-slate-400 focus:outline-none focus:border-sky-500 focus:bg-white transition-colors"
            placeholder="Search formation database..."
            value={tableSearch}
            onChange={(e) => setTableSearch(e.target.value)}
            aria-label="Search formation database"
          />
        </div>

        {/* Scrollable Table */}
        <div className="max-h-[380px] overflow-y-auto border border-slate-100 rounded-xl divide-y divide-slate-100 text-xs">
          {/* ALLUVIAL AREAS GROUP */}
          {alluvialGroup.length > 0 && (
            <div>
              <div className="sticky top-0 bg-slate-50 px-3 py-1.5 font-bold text-[9px] text-slate-400 uppercase tracking-widest border-b border-slate-100">
                Alluvial Areas
              </div>
              <div className="divide-y divide-slate-100 bg-white">
                {alluvialGroup.map((formation) => {
                  const isSelected = selectedFormationId === formation.id && !isCustomYield;
                  return (
                    <button
                      key={formation.id}
                      type="button"
                      onClick={() => onSelectFormation(formation.id)}
                      className={`w-full text-left px-3 py-2.5 transition-all flex items-center justify-between hover:bg-sky-50/40 cursor-pointer ${
                        isSelected
                          ? 'bg-sky-50 font-medium text-sky-950 border-l-2 border-sky-500 pl-2.5'
                          : 'text-slate-700'
                      }`}
                    >
                      <span className="pr-4 truncate">{formation.name}</span>
                      <span className="font-mono text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded text-[10px] shrink-0 font-medium">
                        {formation.recommendedYield.toFixed(1)}%
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* HARD ROCK AREAS GROUP */}
          {hardRockGroup.length > 0 && (
            <div>
              <div className="sticky top-0 bg-slate-50 px-3 py-1.5 font-bold text-[9px] text-slate-400 uppercase tracking-widest border-b border-slate-100">
                Hard Rock Areas
              </div>
              <div className="divide-y divide-slate-100 bg-white">
                {hardRockGroup.map((formation) => {
                  const isSelected = selectedFormationId === formation.id && !isCustomYield;
                  return (
                    <button
                      key={formation.id}
                      type="button"
                      onClick={() => onSelectFormation(formation.id)}
                      className={`w-full text-left px-3 py-2.5 transition-all flex items-center justify-between hover:bg-sky-50/40 cursor-pointer ${
                        isSelected
                          ? 'bg-sky-50 font-medium text-sky-950 border-l-2 border-sky-500 pl-2.5'
                          : 'text-slate-700'
                      }`}
                    >
                      <span className="pr-4 truncate">{formation.name}</span>
                      <span className="font-mono text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded text-[10px] shrink-0 font-medium">
                        {formation.recommendedYield.toFixed(1)}%
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {filteredFormations.length === 0 && (
            <div className="p-6 text-center text-slate-400 font-sans">
              No formations found matching search terms.
            </div>
          )}
        </div>
        <p className="mt-3 text-[10px] text-slate-400 leading-snug">
          For site-specific work, enter a measured low / base / high specific-yield range in Custom mode instead of relying on a single reference value.
        </p>
      </div>
    </div>
  );
}
