/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import {
  Droplet,
  RotateCcw,
  BookOpen,
  Info,
  X,
  TrendingUp,
  FileText,
  Percent,
  Compass,
  CheckCircle,
  AlertTriangle,
  Map as MapIcon,
  Calculator,
  Boxes,
  Activity,
  CloudRain,
  FlaskConical
} from 'lucide-react';
import { FORMATIONS, TOOLTIPS, GeologicalFormation } from './types';
import Tooltip from './components/Tooltip';
import FormationDropdown from './components/FormationDropdown';
import ReferencePanel from './components/ReferencePanel';
import CalculationDetails from './components/CalculationDetails';
import MappingWorkspace from './components/MappingWorkspace';
import ProjectWorkspace from './components/ProjectWorkspace';
import MonitoringWorkspace from './components/MonitoringWorkspace';
import RainfallWorkspace from './components/RainfallWorkspace';
import ModelLabWorkspace from './components/ModelLabWorkspace';

export default function App() {
  // --- STATE ---
  const [selectedFormationId, setSelectedFormationId] = useState<string | null>(null);
  const [isCustomYield, setIsCustomYield] = useState<boolean>(true);
  const [customYieldInput, setCustomYieldInput] = useState<string>('0.0032');
  const [netRiseGwlInput, setNetRiseGwlInput] = useState<string>('5');
  const [apportionment, setApportionment] = useState<number>(78);
  const [areaInfluenceInput, setAreaInfluenceInput] = useState<string>('282600');
  
  // Modals / Guides
  const [isAboutModalOpen, setIsAboutModalOpen] = useState<boolean>(false);
  const [showNotice, setShowNotice] = useState<boolean>(true);

  // Workspace view: calculator, GIS, project, monitoring, rainfall, or advanced model lab
  const [activeView, setActiveView] = useState<
    'calculator' | 'map' | 'project' | 'monitoring' | 'rainfall' | 'lab'
  >('calculator');

  // --- DERIVED / CALCULATED STATES ---
  const selectedFormation = useMemo(() => {
    if (isCustomYield || !selectedFormationId) return null;
    return FORMATIONS.find((f) => f.id === selectedFormationId) || null;
  }, [selectedFormationId, isCustomYield]);

  // Specific Yield (Sy)
  const specificYield = useMemo<number | null>(() => {
    if (isCustomYield) {
      const val = parseFloat(customYieldInput);
      return isNaN(val) ? null : val;
    }
    return selectedFormation ? selectedFormation.decimalValue : null;
  }, [isCustomYield, customYieldInput, selectedFormation]);

  // Net Annual Rise in GWL
  const netRiseGwl = useMemo<number | null>(() => {
    const val = parseFloat(netRiseGwlInput);
    return isNaN(val) ? null : val;
  }, [netRiseGwlInput]);

  // Area of Influence
  const areaInfluence = useMemo<number | null>(() => {
    const val = parseFloat(areaInfluenceInput);
    return isNaN(val) ? null : val;
  }, [areaInfluenceInput]);

  // --- VALIDATION ENGINE ---
  const validationErrors = useMemo(() => {
    const errors: { [key: string]: string } = {};

    // 1. Specific Yield
    if (specificYield === null || isNaN(specificYield)) {
      errors.specificYield = 'Specific yield is required.';
    } else if (specificYield <= 0) {
      errors.specificYield = 'Specific yield must be greater than 0.';
    } else if (specificYield > 1) {
      errors.specificYield = 'Specific yield should be entered as a decimal value (e.g. 0.16 for 16%). Recommended range is 0 to 1.';
    }

    // 2. Net Rise in GWL
    if (netRiseGwl === null || isNaN(netRiseGwl)) {
      errors.netRiseGwl = 'Net annual rise is required.';
    } else if (netRiseGwl < 0) {
      errors.netRiseGwl = 'Net annual rise in GWL must be 0 or greater.';
    }

    // 3. Apportionment percentage
    if (apportionment < 0 || apportionment > 100) {
      errors.apportionment = 'Apportionment must be between 0% and 100%.';
    }

    // 4. Area of Influence
    if (areaInfluence === null || isNaN(areaInfluence)) {
      errors.areaInfluence = 'Area of influence is required.';
    } else if (areaInfluence <= 0) {
      errors.areaInfluence = 'Enter a valid area greater than 0 m².';
    }

    return errors;
  }, [specificYield, netRiseGwl, apportionment, areaInfluence]);

  const isValid = Object.keys(validationErrors).length === 0;

  // --- MATHEMATICAL FORMULAS ---
  const apportionedRise = useMemo<number>(() => {
    if (netRiseGwl === null) return 0;
    return (netRiseGwl * apportionment) / 100;
  }, [netRiseGwl, apportionment]);

  const pointSourceRecharge = useMemo<number | null>(() => {
    if (!isValid || specificYield === null || areaInfluence === null) return null;
    return specificYield * apportionedRise * areaInfluence;
  }, [isValid, specificYield, apportionedRise, areaInfluence]);

  // Convert to Litres
  const pointSourceRechargeLitres = useMemo<number | null>(() => {
    if (pointSourceRecharge === null) return null;
    return pointSourceRecharge * 1000;
  }, [pointSourceRecharge]);

  // Million Litres (ML)
  const millionLitres = useMemo<number | null>(() => {
    if (pointSourceRechargeLitres === null) return null;
    return pointSourceRechargeLitres / 1000000;
  }, [pointSourceRechargeLitres]);

  // --- HANDLERS ---
  const handleSelectFormation = (formationId: string | null) => {
    if (formationId) {
      const f = FORMATIONS.find((form) => form.id === formationId);
      if (f) {
        setSelectedFormationId(f.id);
        setIsCustomYield(false);
      }
    } else {
      setSelectedFormationId(null);
      setIsCustomYield(true);
    }
  };

  const handleReset = () => {
    setSelectedFormationId(null);
    setIsCustomYield(true);
    setCustomYieldInput('0.0032');
    setNetRiseGwlInput('5');
    setApportionment(78);
    setAreaInfluenceInput('282600');
    setShowNotice(true);
  };

  // Safe formatting helpers
  const formatNumber = (val: number, decimals: number = 3) => {
    if (isNaN(val) || !isFinite(val)) return '0.000';
    return val.toLocaleString(undefined, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  };

  // Scroll to Reference Database helper
  const scrollToDatabase = () => {
    const el = document.getElementById('reference-panel-root');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="min-h-screen bg-slate-50/50 text-slate-800 flex flex-col font-sans selection:bg-sky-100 selection:text-sky-900">
      {/* HEADER / NAVIGATION BAR */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-2xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            {/* Logo/Title */}
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-sky-600 to-teal-500 flex items-center justify-center text-white shadow-xs">
                <Droplet size={20} className="animate-pulse" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-display font-bold text-slate-900 tracking-tight text-base sm:text-lg">
                    Water Resources Toolkit
                  </span>
                  <span className="hidden sm:inline text-xs bg-slate-100 text-slate-500 px-2 py-0.5 rounded-full font-mono">
                    v1.3.0
                  </span>
                </div>
                <p className="text-[10px] text-slate-400 font-medium">Point Source Recharge Assessment</p>
              </div>
            </div>

            {/* Quick Actions */}
            <div className="flex items-center gap-2 sm:gap-4">
              <button
                type="button"
                onClick={() => setIsAboutModalOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-sky-600 hover:bg-sky-50/50 transition-all cursor-pointer"
              >
                <BookOpen size={14} />
                <span className="hidden sm:inline">About Calculation</span>
              </button>

              <button
                type="button"
                onClick={scrollToDatabase}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-sky-600 hover:bg-sky-50/50 transition-all cursor-pointer"
              >
                <Compass size={14} />
                <span className="hidden sm:inline">CGWB Reference</span>
              </button>

              <button
                type="button"
                onClick={handleReset}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-slate-200/80 text-slate-700 rounded-lg text-xs font-semibold transition-all shadow-2xs cursor-pointer"
                title="Reset calculator to default example state"
              >
                <RotateCcw size={13} />
                <span>Reset</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* HERO HERO TITLE */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="text-center md:text-left space-y-2 max-w-3xl">
          <div className="inline-flex items-center gap-1.5 bg-sky-50 text-sky-700 px-3 py-1 rounded-full text-xs font-medium">
            <TrendingUp size={12} />
            <span>CGWB Ground Water Assessment Guidelines</span>
          </div>
          <h1 className="font-display font-bold text-slate-900 tracking-tight text-2xl sm:text-3xl md:text-4xl">
            Point Source Recharge Calculator
          </h1>
          <p className="text-sm text-slate-500 leading-relaxed font-sans">
            Estimate groundwater recharge per recharge structure using groundwater level rise, specific yield, and area of influence. Aggregate shafts, check dams, percolation tanks, and pits in the project view, upload well readings to analyse hydrographs, seasonal rises, rainfall correlation, and recharge before and after construction, or use the Model Lab to compare scenarios, visualise aquifers and run a transient groundwater flow model.
          </p>
        </div>

        {/* DEFAULT VALUES WARNING / NOTICE */}
        {showNotice && (
          <div className="bg-amber-50/80 border border-amber-200 rounded-2xl p-4 flex items-start gap-3 text-amber-900 relative shadow-2xs">
            <Info size={18} className="text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs space-y-1 pr-6 font-sans">
              <span className="font-bold">Default Example Loaded:</span>
              <p className="text-amber-800 leading-relaxed">
                The application starts with standard sample parameters (Specific Yield <code className="font-mono bg-amber-100/80 px-1 rounded">0.0032</code>, GWL Rise <code className="font-mono bg-amber-100/80 px-1 rounded">5m</code>, Apportionment <code className="font-mono bg-amber-100/80 px-1 rounded">78%</code>, Area of Influence <code className="font-mono bg-amber-100/80 px-1 rounded">282,600 m²</code>). Replace these with site-specific regional data before utilizing the calculated outputs.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowNotice(false)}
              className="absolute right-3 top-3 text-amber-500 hover:text-amber-700 focus:outline-none cursor-pointer"
              aria-label="Dismiss notice"
            >
              <X size={16} />
            </button>
          </div>
        )}

        {/* WORKSPACE VIEW SWITCHER */}
        <div className="inline-flex flex-wrap items-center gap-1 bg-white border border-slate-200 rounded-xl p-1 shadow-2xs">
          <button
            type="button"
            onClick={() => setActiveView('calculator')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              activeView === 'calculator'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Calculator size={14} />
            Manual Calculator
          </button>
          <button
            type="button"
            onClick={() => setActiveView('map')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              activeView === 'map'
                ? 'bg-sky-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-sky-50'
            }`}
          >
            <MapIcon size={14} />
            GIS Mapping
          </button>
          <button
            type="button"
            onClick={() => setActiveView('project')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              activeView === 'project'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-indigo-50'
            }`}
          >
            <Boxes size={14} />
            Multi-Structure Project
          </button>
          <button
            type="button"
            onClick={() => setActiveView('monitoring')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              activeView === 'monitoring'
                ? 'bg-teal-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-teal-50'
            }`}
          >
            <Activity size={14} />
            Monitoring
          </button>
          <button
            type="button"
            onClick={() => setActiveView('rainfall')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              activeView === 'rainfall'
                ? 'bg-cyan-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-cyan-50'
            }`}
          >
            <CloudRain size={14} />
            Rainfall
          </button>
          <button
            type="button"
            onClick={() => setActiveView('lab')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              activeView === 'lab'
                ? 'bg-violet-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-violet-50'
            }`}
          >
            <FlaskConical size={14} />
            Model Lab
          </button>
        </div>

        {activeView === 'map' ? (
          <MappingWorkspace
            areaInfluenceM2={areaInfluence}
            netRiseGwl={netRiseGwl || 0}
            specificYield={specificYield}
            apportionment={apportionment}
            onAreaChange={(area) =>
              setAreaInfluenceInput(area === null ? '' : String(Math.round(area)))
            }
            onNetRiseChange={(rise) => setNetRiseGwlInput(String(rise))}
            onGenerateAssessment={() => setActiveView('calculator')}
          />
        ) : activeView === 'project' ? (
          <ProjectWorkspace />
        ) : activeView === 'monitoring' ? (
          <MonitoringWorkspace
            specificYield={specificYield}
            areaInfluenceM2={areaInfluence}
            onNavigateToCalculator={() => setActiveView('calculator')}
          />
        ) : activeView === 'rainfall' ? (
          <RainfallWorkspace onNavigateToMonitoring={() => setActiveView('monitoring')} />
        ) : activeView === 'lab' ? (
          <ModelLabWorkspace
            base={{
              specificYield: specificYield ?? 0.0032,
              netRiseM: netRiseGwl ?? 5,
              apportionmentPct: apportionment,
              areaInfluenceM2: areaInfluence ?? 282600,
            }}
          />
        ) : (
        /* TWO COLUMN RESPONSIVE WORKSPACE */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          
          {/* LEFT PANEL - CALCULATOR & INPUTS (65% on Desktop) */}
          <div className="lg:col-span-8 space-y-6">
            
            <div className="bg-white border border-slate-200 rounded-2xl shadow-xs p-6 space-y-6">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <h2 className="font-display font-bold text-slate-800 text-lg flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-sky-500" />
                  Structure Estimation Parameters
                </h2>
                <span className="text-[10px] text-slate-400 font-mono font-medium">Q = Sy × Hr × A</span>
              </div>

              {/* INPUT 1: GEOLOGICAL FORMATION DROPDOWN */}
              <div className="space-y-2">
                <FormationDropdown
                  selectedId={selectedFormationId}
                  onSelect={handleSelectFormation}
                  isCustomYield={isCustomYield}
                  onToggleCustom={setIsCustomYield}
                />
              </div>

              {/* INPUT 2: SPECIFIC YIELD CONFIGURATION */}
              <div className="bg-slate-50/50 p-4 border border-slate-150 rounded-xl space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center">
                    <span className="text-xs font-bold text-slate-700 font-sans">
                      Specific Yield Selection Mode
                    </span>
                    <Tooltip content={TOOLTIPS.specificYield} id="tooltip-sy" />
                  </div>
                  
                  {/* Mode switcher */}
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      className="sr-only peer"
                      checked={isCustomYield}
                      onChange={(e) => {
                        setIsCustomYield(e.target.checked);
                        if (!e.target.checked && !selectedFormationId) {
                          // Select default sandy alluvium if disabling custom mode without selection
                          handleSelectFormation('sandy_alluvium');
                        }
                      }}
                    />
                    <div className="relative w-9 h-5 bg-slate-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-sky-200 rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-500" />
                    <span className="text-xs font-medium text-slate-600 font-sans">
                      Enter Custom Value
                    </span>
                  </label>
                </div>

                {isCustomYield ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label htmlFor="custom-yield-input" className="text-xs text-slate-500">
                        Custom Specific Yield (Decimal value)
                      </label>
                      <span className="text-[10px] bg-amber-50 text-amber-700 px-2 py-0.5 rounded font-bold uppercase tracking-wider">
                        Custom Mode Active
                      </span>
                    </div>
                    <div className="relative rounded-xl shadow-2xs">
                      <input
                        id="custom-yield-input"
                        type="number"
                        step="any"
                        className={`w-full px-4 py-2.5 bg-white border rounded-xl text-sm font-mono focus:outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100 transition-all ${
                          validationErrors.specificYield ? 'border-red-300 focus:border-red-500 focus:ring-red-500/20' : 'border-slate-200'
                        }`}
                        placeholder="e.g. 0.0032"
                        value={customYieldInput}
                        onChange={(e) => setCustomYieldInput(e.target.value)}
                      />
                      <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none">
                        <span className="text-xs font-medium text-slate-400 font-sans">Sy</span>
                      </div>
                    </div>
                    {validationErrors.specificYield && (
                      <p className="text-xs text-red-500 font-sans flex items-center gap-1">
                        <AlertTriangle size={12} />
                        {validationErrors.specificYield}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="bg-white p-3 rounded-lg border border-slate-100">
                      <span className="block text-[10px] text-slate-400 uppercase tracking-widest font-bold">
                        CGWB Recommended Yield (%)
                      </span>
                      <span className="block text-base font-bold text-sky-700 font-mono mt-0.5">
                        {selectedFormation ? `${selectedFormation.recommendedYield.toFixed(1)}%` : 'Select formation'}
                      </span>
                    </div>
                    <div className="bg-white p-3 rounded-lg border border-slate-100">
                      <span className="block text-[10px] text-slate-400 uppercase tracking-widest font-bold">
                        Calculation Decimal Value (Sy)
                      </span>
                      <span className="block text-base font-bold text-slate-800 font-mono mt-0.5">
                        {selectedFormation ? selectedFormation.decimalValue : 'Select formation'}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* INPUT 3: NET ANNUAL RISE IN GWL */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center">
                    <label htmlFor="net-rise-gwl" className="text-xs font-bold text-slate-700 uppercase tracking-wider font-sans">
                      Net Annual Rise in GWL (Hr)
                    </label>
                    <Tooltip content={TOOLTIPS.netRiseGwl} id="tooltip-rise" />
                  </div>
                  <span className="text-xs font-medium text-slate-400">Unit: Metres (m)</span>
                </div>
                <div className="relative rounded-xl shadow-2xs">
                  <input
                    id="net-rise-gwl"
                    type="number"
                    step="any"
                    className={`w-full px-4 py-2.5 bg-white border rounded-xl text-sm font-mono focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100 transition-all ${
                      validationErrors.netRiseGwl ? 'border-red-300 focus:border-red-500 focus:ring-red-500/20' : 'border-slate-200'
                    }`}
                    placeholder="e.g. 5.0"
                    value={netRiseGwlInput}
                    onChange={(e) => setNetRiseGwlInput(e.target.value)}
                  />
                  <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none">
                    <span className="text-xs font-semibold text-slate-400 font-sans">metres</span>
                  </div>
                </div>
                {validationErrors.netRiseGwl && (
                  <p className="text-xs text-red-500 font-sans flex items-center gap-1">
                    <AlertTriangle size={12} />
                    {validationErrors.netRiseGwl}
                  </p>
                )}
              </div>

              {/* INPUT 4: RECHARGE STRUCTURE APPORTIONMENT */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center">
                    <label className="text-xs font-bold text-slate-700 uppercase tracking-wider font-sans">
                      Recharge Structure Apportionment (%)
                    </label>
                    <Tooltip content={TOOLTIPS.apportionment} id="tooltip-apportionment" />
                  </div>
                  <div className="flex items-center gap-1 text-slate-500 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      className="w-10 bg-transparent font-mono font-bold text-xs text-slate-800 text-center outline-none focus:ring-0 focus:ring-offset-0 border-none p-0"
                      value={apportionment}
                      onChange={(e) => {
                        let val = parseInt(e.target.value);
                        if (isNaN(val)) val = 0;
                        setApportionment(Math.min(100, Math.max(0, val)));
                      }}
                      aria-label="Apportionment percentage value"
                    />
                    <Percent size={12} className="text-slate-400" />
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <input
                    type="range"
                    min="0"
                    max="100"
                    className="w-full h-2 bg-slate-100 hover:bg-slate-200 rounded-lg appearance-none cursor-pointer accent-sky-600 transition-colors focus:outline-none"
                    value={apportionment}
                    onChange={(e) => setApportionment(parseInt(e.target.value))}
                    aria-label="Apportionment percentage slider"
                  />
                </div>

                <p className="text-[11px] text-slate-400 leading-relaxed font-sans">
                  Percentage of annual groundwater level rise apportioned to recharge structures.
                </p>
              </div>

              {/* DERIVED VALUE FIELD: RISE IN GWL APPORTIONED */}
              <div className="bg-sky-50/40 p-4 border border-sky-100 rounded-xl space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center text-xs text-sky-850 font-bold font-sans">
                    <span>Rise in GWL Apportioned to Recharge Structures (Hr)</span>
                    <Tooltip content={TOOLTIPS.apportionedRise} id="tooltip-hr" />
                  </div>
                  <span className="text-[10px] bg-sky-100/80 text-sky-800 px-2 py-0.5 rounded-full font-bold">
                    Derived Input
                  </span>
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-lg font-bold text-sky-900">
                    {formatNumber(apportionedRise, 3)}
                  </span>
                  <span className="text-xs text-slate-500 font-sans">metres (m)</span>
                </div>
                <p className="text-[10px] text-sky-700/80 font-sans">
                  Formula: Net Annual Rise in GWL ({formatNumber(netRiseGwl || 0, 2)}m) × Apportionment ({apportionment}%) / 100
                </p>
              </div>

              {/* INPUT 5: AREA OF INFLUENCE */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center">
                    <label htmlFor="area-influence" className="text-xs font-bold text-slate-700 uppercase tracking-wider font-sans">
                      Area of Influence of Structure (A)
                    </label>
                    <Tooltip content={TOOLTIPS.areaInfluence} id="tooltip-area" />
                  </div>
                  <span className="text-xs font-medium text-slate-400">Unit: Square Metres (m²)</span>
                </div>
                <div className="relative rounded-xl shadow-2xs">
                  <input
                    id="area-influence"
                    type="number"
                    step="any"
                    className={`w-full px-4 py-2.5 bg-white border rounded-xl text-sm font-mono focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100 transition-all ${
                      validationErrors.areaInfluence ? 'border-red-300 focus:border-red-500 focus:ring-red-500/20' : 'border-slate-200'
                    }`}
                    placeholder="e.g. 282600"
                    value={areaInfluenceInput}
                    onChange={(e) => setAreaInfluenceInput(e.target.value)}
                  />
                  <div className="absolute inset-y-0 right-0 pr-3 flex items-center pointer-events-none">
                    <span className="text-xs font-semibold text-slate-400 font-sans">m²</span>
                  </div>
                </div>
                
                {/* Micro engineering helper formatting display */}
                {areaInfluence !== null && areaInfluence > 0 && !validationErrors.areaInfluence && (
                  <p className="text-[11px] text-slate-400 font-sans font-medium">
                    Formatted Area: <span className="font-mono text-slate-600 font-semibold">{formatNumber(areaInfluence, 0)} m²</span>
                  </p>
                )}

                {validationErrors.areaInfluence && (
                  <p className="text-xs text-red-500 font-sans flex items-center gap-1">
                    <AlertTriangle size={12} />
                    {validationErrors.areaInfluence}
                  </p>
                )}
              </div>

            </div>

            {/* MAIN RESULTS DISPLAY DISPLAY */}
            <div className="bg-gradient-to-br from-slate-900 via-slate-950 to-sky-950 text-white rounded-2xl p-6 shadow-xl relative overflow-hidden border border-slate-800">
              {/* Droplet Background Glow */}
              <div className="absolute right-0 bottom-0 translate-x-12 translate-y-12 opacity-[0.03] text-sky-400 pointer-events-none">
                <Droplet size={300} />
              </div>

              <div className="relative space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/10 pb-4">
                  <div>
                    <span className="text-[10px] font-bold text-sky-400 uppercase tracking-widest font-sans">
                      Primary Assessment Output
                    </span>
                    <h3 className="font-display font-bold text-white text-base">
                      Point Source Recharge per Structure
                    </h3>
                  </div>
                  <span className="text-xs font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-3 py-1 rounded-full flex items-center gap-1.5 font-sans">
                    <CheckCircle size={13} />
                    <span>CGWB Calculated</span>
                  </span>
                </div>

                {!isValid ? (
                  <div className="py-6 text-center text-slate-400 space-y-2">
                    <AlertTriangle size={32} className="mx-auto text-amber-500 animate-bounce" />
                    <p className="text-sm font-medium font-sans text-amber-200">
                      Complete the required parameters to calculate recharge.
                    </p>
                    <p className="text-xs text-slate-400 font-sans max-w-md mx-auto">
                      Please correct the validation messages in red fields above to see live hydrological estimation outputs.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-6">
                    {/* Big Result Display */}
                    <div className="flex flex-col md:flex-row md:items-baseline justify-between gap-4">
                      <div className="space-y-1">
                        <span className="text-xs text-slate-400 font-sans">Recharge Volume (Q)</span>
                        <div className="flex items-baseline gap-2">
                          <span className="text-3xl sm:text-4xl md:text-5xl font-extrabold font-mono text-emerald-400 tracking-tight">
                            {formatNumber(pointSourceRecharge || 0, 3)}
                          </span>
                          <span className="text-lg text-slate-300 font-bold font-mono">m³</span>
                        </div>
                      </div>

                      <div className="text-left md:text-right space-y-1 bg-white/5 p-3 rounded-xl border border-white/10 shrink-0">
                        <span className="text-[10px] text-slate-400 uppercase tracking-wider font-bold">
                          Equivalent Water Volume
                        </span>
                        <div className="font-mono text-sky-300 font-bold text-lg sm:text-xl">
                          ≈ {formatNumber(pointSourceRechargeLitres || 0, 0)} Litres
                        </div>
                        <div className="text-slate-400 text-xs font-medium font-sans">
                          ≈ {formatNumber(millionLitres || 0, 3)} Million Litres (ML)
                        </div>
                      </div>
                    </div>

                    {/* LIVE MATHEMATICAL FORMULA STRING */}
                    <div className="bg-white/5 rounded-xl p-4 border border-white/10 space-y-2 font-mono text-xs">
                      <div className="text-slate-400 text-[10px] uppercase tracking-wider font-bold">
                        Mathematical Formula Breakdown:
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-slate-200 font-medium">
                        <span className="text-sky-400 font-bold">Q</span>
                        <span>=</span>
                        <span className="text-sky-300">Sy</span>
                        <span>×</span>
                        <span className="text-sky-300">Hr</span>
                        <span>×</span>
                        <span className="text-sky-300">A</span>
                      </div>
                      <div className="text-slate-300 flex flex-wrap items-center gap-1 text-[11px] sm:text-xs">
                        <span>{formatNumber(pointSourceRecharge || 0, 3)} m³</span>
                        <span>=</span>
                        <span className="text-amber-300" title="Specific Yield (Sy)">
                          {specificYield !== null ? formatNumber(specificYield, 5) : '0'}
                        </span>
                        <span>×</span>
                        <span className="text-sky-300" title="Apportioned Rise (Hr)">
                          {formatNumber(apportionedRise, 3)} m
                        </span>
                        <span>×</span>
                        <span className="text-teal-300" title="Area of Influence (A)">
                          {formatNumber(areaInfluence || 0, 0)} m²
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* COLLAPSIBLE DETAILED STEPS */}
            <CalculationDetails
              specificYield={specificYield}
              netRiseGwl={netRiseGwl || 0}
              apportionment={apportionment}
              apportionedRise={apportionedRise}
              areaInfluence={areaInfluence || 0}
              pointSourceRecharge={pointSourceRecharge}
              isValid={isValid}
            />

          </div>

          {/* RIGHT PANEL - REFERENCE PANEL & DATABASE (35% on Desktop) */}
          <div className="lg:col-span-4">
            <ReferencePanel
              specificYield={specificYield}
              netRiseGwl={netRiseGwl || 0}
              apportionment={apportionment}
              apportionedRise={apportionedRise}
              areaInfluence={areaInfluence || 0}
              pointSourceRecharge={pointSourceRecharge}
              selectedFormationId={selectedFormationId}
              isCustomYield={isCustomYield}
              onSelectFormation={handleSelectFormation}
              isValid={isValid}
            />
          </div>

        </div>
        )}
      </main>

      {/* FOOTER */}
      <footer className="bg-slate-900 text-slate-400 border-t border-slate-800 py-12 mt-16 text-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
          <div className="flex flex-col md:flex-row items-center justify-between gap-6 border-b border-slate-800 pb-8">
            <div className="flex items-center gap-2">
              <Droplet size={18} className="text-sky-500" />
              <span className="font-display font-semibold text-white text-sm">
                Central Ground Water Board (CGWB) Methodology
              </span>
            </div>
            <div className="flex items-center gap-6 font-sans">
              <span className="hover:text-white transition-colors cursor-pointer" onClick={() => setIsAboutModalOpen(true)}>
                Methodology Guide
              </span>
              <a
                href="#formation-dropdown-container"
                className="hover:text-white transition-colors"
                onClick={(e) => {
                  e.preventDefault();
                  document.getElementById('formation-dropdown-container')?.scrollIntoView({ behavior: 'smooth' });
                }}
              >
                Top of Calculator
              </a>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 text-[11px] text-slate-500 font-sans">
            <p>
              © 2026 Water Resources Toolkit. All calculations follow recommended Indian CGWB specific yield parameters.
            </p>
            <p>
              Designed for educational & professional assessment use.
            </p>
          </div>
        </div>
      </footer>

      {/* METHODOLOGY & ABOUT CALCULATION MODAL */}
      {isAboutModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full overflow-hidden shadow-2xl border border-slate-100 animate-in fade-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="bg-slate-900 text-white px-6 py-5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileText size={18} className="text-sky-400" />
                <h3 className="font-display font-bold text-base">Point Source Recharge Methodology Guide</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsAboutModalOpen(false)}
                className="text-slate-400 hover:text-white transition-colors focus:outline-none p-1 rounded-full cursor-pointer"
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-6 overflow-y-auto max-h-[75vh] space-y-5 text-sm leading-relaxed text-slate-600 font-sans">
              <section className="space-y-2">
                <h4 className="font-display font-bold text-slate-900">1. Methodology Overview</h4>
                <p>
                  Central Ground Water Board (CGWB) of India provides guidelines for estimating groundwater draft and recharge. For local artificial recharge structures (like percolation tanks, check dams, and recharge shafts), point-source recharge assessment relies on the volumetric rise of groundwater within the structure's physical area of influence.
                </p>
              </section>

              <section className="space-y-2">
                <h4 className="font-display font-bold text-slate-900">2. The Point Source Recharge Equation</h4>
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 font-mono text-slate-800 text-xs space-y-1 text-center">
                  <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block mb-1">Standard Hydrology Model</span>
                  <span className="text-sky-700 font-bold text-sm">Q = Sy × Hr × A</span>
                  <p className="text-[11px] text-slate-500 mt-2">
                    Where: Q is the total recharge (m³), Sy is the Specific Yield of the formation, Hr is the rise in groundwater level apportioned to structure (m), and A is the estimated plan area of influence of the structure (m²).
                  </p>
                </div>
              </section>

              <section className="space-y-2">
                <h4 className="font-display font-bold text-slate-900">3. Parameter Clarifications</h4>
                <ul className="list-disc pl-5 space-y-2.5 text-xs text-slate-600">
                  <li>
                    <strong className="text-slate-800">Specific Yield (Sy):</strong> Represents the drainable porosity of the aquifer. In clayey aquifers, specific yield can be as low as 6%, while in sandy alluvial sands it can reach up to 16%. In massive hard rock, it averages below 0.3%.
                  </li>
                  <li>
                    <strong className="text-slate-800">Recharge Apportionment (%):</strong> Not all observed seasonal groundwater rise is contributed by the structures themselves (some is due to lateral regional recharge, rainfall infiltration, etc.). An apportionment ratio (typically 78% default or site-specific) helps isolate the direct impact of artificial recharge structures.
                  </li>
                  <li>
                    <strong className="text-slate-800">Area of Influence (A):</strong> The zone surrounding the recharge shaft/tanks over which groundwater elevations are observed to show direct elevation rise due to percolation.
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h4 className="font-display font-bold text-slate-900">4. CGWB Specific Yield Standards</h4>
                <p className="text-xs text-slate-500">
                  The recommended values used in this calculator are derived directly from CGWB standards. Sandy Alluvium (16%), Silty Alluvium (10%), Clayey Alluvium (6%). Hard rock areas vary from Weathered Granites (1.5% to 3.0%), Sandstone (3.0%), Limestone (2.0%), Phyllites (1.5%), to Massive Poorly Fractured Rock (0.3%).
                </p>
              </section>
            </div>

            {/* Modal Footer */}
            <div className="bg-slate-50 px-6 py-4 flex justify-end border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsAboutModalOpen(false)}
                className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-xl text-xs transition-colors cursor-pointer"
              >
                Got it, thank you
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
