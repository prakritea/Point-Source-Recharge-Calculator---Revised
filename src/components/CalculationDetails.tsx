/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronDown, ChevronUp, Calculator, ArrowRight, ArrowDown } from 'lucide-react';

interface CalculationDetailsProps {
  specificYield: number | null;
  netRiseGwl: number;
  apportionment: number;
  apportionedRise: number;
  areaInfluence: number;
  pointSourceRecharge: number | null;
  isValid: boolean;
  periodLabel?: string;
  resultUnit?: string;
  isDecline?: boolean;
}

export default function CalculationDetails({
  specificYield,
  netRiseGwl,
  apportionment,
  apportionedRise,
  areaInfluence,
  pointSourceRecharge,
  isValid,
  periodLabel,
  resultUnit,
  isDecline = false,
}: CalculationDetailsProps) {
  const [isOpen, setIsOpen] = useState(true);

  const formatNumber = (val: number, decimals: number = 4) => {
    if (isNaN(val) || !isFinite(val)) return '0.0000';
    return val.toLocaleString(undefined, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  };

  const litres = pointSourceRecharge !== null ? pointSourceRecharge * 1000 : 0;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden" id="calculation-details-root">
      {/* Header Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="w-full px-5 py-4 flex items-center justify-between bg-slate-50/70 hover:bg-slate-50 transition-colors focus:outline-none cursor-pointer"
        aria-expanded={isOpen}
        aria-controls="calculation-details-panel"
      >
        <div className="flex items-center gap-2 text-slate-800">
          <Calculator size={18} className="text-sky-600" />
          <span className="font-display font-semibold text-sm">View step-by-step calculation details</span>
        </div>
        {isOpen ? (
          <ChevronUp size={18} className="text-slate-400" />
        ) : (
          <ChevronDown size={18} className="text-slate-400" />
        )}
      </button>

      {/* Details Panel */}
      <AnimatePresence initial={false}>
      {isOpen && (
        <motion.div
          id="calculation-details-panel"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.22, ease: 'easeInOut' }}
          className="overflow-hidden border-t border-slate-100 bg-white"
        >
        <div className="p-5 space-y-6">
          {!isValid ? (
            <div className="text-center py-4 text-slate-400 font-sans text-sm">
              Please enter valid input values to display the calculation steps.
            </div>
          ) : (
            <>
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[10px] leading-snug text-amber-800">
              {periodLabel ? <>Reporting period: <span className="font-semibold">{periodLabel}</span>. </> : null}
              Result: <span className="font-semibold">{resultUnit ?? 'm³ for selected period'}</span>.
              {isDecline ? ' A negative value is reported as a groundwater storage decline, not zero recharge.' : ''}
              {' '}Indicative storage change under assumptions; not measured recharge.
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 relative">
              {/* Step 1 */}
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-100 flex flex-col justify-between relative">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] font-bold text-sky-600 uppercase tracking-widest bg-sky-50 px-2 py-0.5 rounded">
                      Step 1
                    </span>
                    <span className="text-xs font-semibold text-slate-500 font-display">Apportioned water-level change</span>
                  </div>
                  <h4 className="text-xs font-medium text-slate-700 font-sans mb-3">
                    Calculate the groundwater-level change (Hr) apportioned to the recharge structures. The contribution is a user assumption:
                  </h4>
                  <div className="bg-white rounded-lg p-3 border border-slate-100 font-mono text-xs text-slate-800 space-y-1.5 shadow-2xs">
                    <div className="text-slate-400 text-[10px] uppercase">Formula:</div>
                    <div className="text-sky-700 font-semibold">Hr = Δh × assumed contribution / 100</div>
                    <div className="text-slate-300 my-1 border-t border-dashed" />
                    <div className="text-slate-400 text-[10px] uppercase">Calculation:</div>
                    <div>Hr = {formatNumber(netRiseGwl, 2)} m × {apportionment}% / 100</div>
                    <div className="text-emerald-600 font-bold mt-1">Hr = {formatNumber(apportionedRise, 3)} m</div>
                  </div>
                </div>
              </div>

              {/* Step 2 */}
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-100 flex flex-col justify-between relative">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] font-bold text-sky-600 uppercase tracking-widest bg-sky-50 px-2 py-0.5 rounded">
                      Step 2
                    </span>
                    <span className="text-xs font-semibold text-slate-500 font-display">Indicative storage change</span>
                  </div>
                  <h4 className="text-xs font-medium text-slate-700 font-sans mb-3">
                    Calculate the indicative groundwater storage change (Q) from specific yield, apportioned water-level change, and area of influence:
                  </h4>
                  <div className="bg-white rounded-lg p-3 border border-slate-100 font-mono text-xs text-slate-800 space-y-1.5 shadow-2xs">
                    <div className="text-slate-400 text-[10px] uppercase">Formula:</div>
                    <div className="text-sky-700 font-semibold">Q = Sy × Hr × A</div>
                    <div className="text-slate-300 my-1 border-t border-dashed" />
                    <div className="text-slate-400 text-[10px] uppercase">Calculation:</div>
                    <div className="leading-relaxed">
                      Q = {specificYield !== null ? formatNumber(specificYield, 5) : '0'} × {formatNumber(apportionedRise, 3)} m × {formatNumber(areaInfluence, 0)} m²
                    </div>
                    <div className="text-emerald-600 font-bold mt-1">
                      Q = {pointSourceRecharge !== null ? formatNumber(pointSourceRecharge, 3) : '0'} m³
                    </div>
                  </div>
                </div>
              </div>

              {/* Step 3 */}
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-100 flex flex-col justify-between relative">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] font-bold text-sky-600 uppercase tracking-widest bg-sky-50 px-2 py-0.5 rounded">
                      Step 3
                    </span>
                    <span className="text-xs font-semibold text-slate-500 font-display">Convert to Litres</span>
                  </div>
                  <h4 className="text-xs font-medium text-slate-700 font-sans mb-3">
                    Convert the estimated storage-change volume from cubic metres (m³) to standard metric litres:
                  </h4>
                  <div className="bg-white rounded-lg p-3 border border-slate-100 font-mono text-xs text-slate-800 space-y-1.5 shadow-2xs">
                    <div className="text-slate-400 text-[10px] uppercase">Formula:</div>
                    <div className="text-sky-700 font-semibold">Litres = Q × 1,000</div>
                    <div className="text-slate-300 my-1 border-t border-dashed" />
                    <div className="text-slate-400 text-[10px] uppercase">Calculation:</div>
                    <div>{pointSourceRecharge !== null ? formatNumber(pointSourceRecharge, 3) : '0'} × 1,000</div>
                    <div className="text-emerald-600 font-bold mt-1">
                      = {formatNumber(litres, 0)} litres
                    </div>
                  </div>
                </div>
              </div>
            </div>
            </>
          )}
        </div>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
}
