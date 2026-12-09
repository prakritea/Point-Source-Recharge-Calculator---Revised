/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import { motion, AnimatePresence, MotionConfig } from 'motion/react';
import {
  RotateCcw,
  BookOpen,
  Info,
  X,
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
import { apportionedRiseM, calculateStorageChangeM3 } from './lib/recharge';

export default function App() {
  // --- STATE ---
  const [selectedFormationId, setSelectedFormationId] = useState<string | null>(null);
  const [isCustomYield, setIsCustomYield] = useState<boolean>(true);
  const [customYieldInput, setCustomYieldInput] = useState<string>('');
  const [netRiseGwlInput, setNetRiseGwlInput] = useState<string>('');
  const [apportionment, setApportionment] = useState<number>(0);
  const [areaInfluenceInput, setAreaInfluenceInput] = useState<string>('');
  const [areaSource, setAreaSource] = useState<'manual' | 'gis-polygon' | 'unset'>('unset');
  
  // Modals / Guides
  const [isAboutModalOpen, setIsAboutModalOpen] = useState<boolean>(false);
  const [showNotice, setShowNotice] = useState<boolean>(true);

  // Workspace view: calculator, GIS, project, monitoring, rainfall, or advanced model lab
  const [activeView, setActiveView] = useState<
    'calculator' | 'map' | 'project' | 'monitoring' | 'rainfall' | 'lab'
  >('calculator');

  const workspaceViews = [
    { id: 'calculator', label: 'Recharge Calculator', Icon: Calculator },
    { id: 'map', label: 'GIS Mapping', Icon: MapIcon },
    { id: 'project', label: 'Multi-Structure Project', Icon: Boxes },
    { id: 'monitoring', label: 'Monitoring', Icon: Activity },
    { id: 'rainfall', label: 'Rainfall', Icon: CloudRain },
    { id: 'lab', label: 'Model Lab', Icon: FlaskConical },
  ] as const;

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
  const apportionedRise = useMemo<number>(
    () => apportionedRiseM(netRiseGwl ?? 0, apportionment),
    [netRiseGwl, apportionment]
  );

  const pointSourceRecharge = useMemo<number | null>(() => {
    if (!isValid || specificYield === null || netRiseGwl === null || areaInfluence === null) {
      return null;
    }
    return calculateStorageChangeM3({
      specificYield,
      netRiseM: netRiseGwl,
      apportionmentPct: apportionment,
      areaInfluenceM2: areaInfluence,
    });
  }, [isValid, specificYield, netRiseGwl, apportionment, areaInfluence]);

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
    setCustomYieldInput('');
    setNetRiseGwlInput('');
    setApportionment(0);
    setAreaInfluenceInput('');
    setAreaSource('unset');
    setShowNotice(true);
  };

  const handleLoadExample = () => {
    setSelectedFormationId(null);
    setIsCustomYield(true);
    setCustomYieldInput('0.0032');
    setNetRiseGwlInput('5');
    setApportionment(78);
    setAreaInfluenceInput('282600');
    setAreaSource('manual');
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
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col font-sans antialiased">
      {/* TOP CONTACT BAR */}
      <div className="bg-brand-navy text-sky-100">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-wrap items-center gap-x-5 gap-y-1 py-2 text-[11.5px] font-medium">
          <span>New Delhi, India</span>
          <span className="hidden sm:inline text-white/25">|</span>
          <span className="hidden sm:inline text-sky-200/80">Water Resources Consultancy</span>
          <a
            href="mailto:contact@waterlooscale.in"
            className="ml-auto hover:text-white transition-colors"
          >
            contact@waterlooscale.in
          </a>
        </div>
      </div>

      {/* HEADER / NAVIGATION BAR */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16 gap-3">
            {/* Brand */}
            <a href="/" className="flex items-center gap-3 shrink-0" aria-label="Waterloo Scale home">
              <span className="w-9 h-9 overflow-hidden border border-slate-200 bg-white shrink-0">
                <img
                  src="/waterloo-scale-logo.png"
                  alt="Waterloo Scale logo"
                  className="w-full h-full object-cover"
                />
              </span>
              <div className="leading-tight">
                <div className="flex items-baseline gap-2">
                  <span className="font-display font-bold text-brand-navy tracking-tight text-[15px] sm:text-base">
                    Waterloo Scale
                  </span>
                  <span className="hidden sm:inline text-[10px] text-slate-400 font-mono">v1.3.0</span>
                </div>
                <span className="block text-[11px] text-slate-500 font-medium">
                  Water Resources Consultancy
                </span>
              </div>
            </a>

            {/* Quick Actions */}
            <div className="flex items-center gap-1 sm:gap-2">
              <button
                type="button"
                onClick={() => setIsAboutModalOpen(true)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-brand-navy transition-colors cursor-pointer"
              >
                <BookOpen size={14} />
                <span className="hidden sm:inline">About Calculation</span>
              </button>

              <button
                type="button"
                onClick={scrollToDatabase}
                className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-brand-navy transition-colors cursor-pointer"
              >
                <Compass size={14} />
                <span className="hidden sm:inline">CGWB Reference</span>
              </button>

              <span className="hidden sm:block w-px h-5 bg-slate-200 mx-1" />

              <button
                type="button"
                onClick={handleReset}
                className="flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 text-slate-700 hover:border-brand-navy hover:text-brand-navy text-xs font-semibold transition-colors cursor-pointer"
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
        <div className="max-w-3xl space-y-3">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-brand-blue">
            By Waterloo Scale · Groundwater Assessment
          </p>
          <h1 className="font-display font-bold text-brand-navy tracking-tight text-3xl sm:text-4xl">
            Point Source Recharge Calculator
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed max-w-2xl">
            Estimate groundwater recharge per structure from groundwater level rise, specific yield, and area of influence — then map the influence zone, aggregate structures, analyse monitoring data, or model scenarios.
          </p>
        </div>

        {/* DEFAULT VALUES WARNING / NOTICE */}
        {showNotice && (
          <div className="border-l-2 border-amber-500 bg-amber-50 px-3 py-2 flex items-start gap-2 text-amber-900 relative">
            <Info size={14} className="text-amber-600 shrink-0 mt-0.5" />
            <div className="text-[11px] leading-snug pr-5">
              <p>
                <span className="font-bold">No project data loaded.</span> Enter site-specific parameters or draw/import an influence area in GIS. Outputs are indicative storage-change estimates only and require hydrogeological validation.
              </p>
              <button type="button" onClick={handleLoadExample} className="mt-1 font-semibold underline underline-offset-2 text-amber-800 hover:text-amber-950 cursor-pointer">
                Load illustrative example (not for reporting)
              </button>
            </div>
            <button
              type="button"
              onClick={() => setShowNotice(false)}
              className="absolute right-2 top-2 text-amber-500 hover:text-amber-700 focus:outline-none cursor-pointer"
              aria-label="Dismiss notice"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {/* WORKSPACE VIEW SWITCHER */}
        <div className="flex flex-wrap items-center gap-1 border-b border-slate-200">
          {workspaceViews.map(({ id, label, Icon }) => {
            const isActive = activeView === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveView(id)}
                className={`relative -mb-px flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold transition-colors cursor-pointer active:scale-[0.98] ${
                  isActive
                    ? 'text-brand-blue'
                    : 'text-slate-500 hover:text-brand-navy'
                }`}
              >
                <Icon size={14} />
                {label}
                {isActive && (
                  <motion.span
                    layoutId="workspace-tab-underline"
                    className="absolute inset-x-0 -bottom-px h-0.5 bg-brand-blue"
                    transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                  />
                )}
              </button>
            );
          })}
        </div>

        <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={activeView}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
        >
        {activeView === 'map' ? (
          <MappingWorkspace
            areaInfluenceM2={areaInfluence}
            netRiseGwl={netRiseGwl || 0}
            specificYield={specificYield}
            apportionment={apportionment}
            onAreaChange={(area) => {
              setAreaInfluenceInput(area === null ? '' : String(Math.round(area)));
              setAreaSource(area === null ? 'unset' : 'gis-polygon');
            }}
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
              specificYield: specificYield ?? 0,
              netRiseM: netRiseGwl ?? 0,
              apportionmentPct: apportionment,
              areaInfluenceM2: areaInfluence ?? 0,
            }}
          />
        ) : (
        /* TWO COLUMN RESPONSIVE WORKSPACE */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">

          {/* PRIMARY OUTPUT — leads the view so it stays visible while editing */}
          <section
            className="lg:col-span-12 bg-brand-navy text-white border border-brand-navy"
            aria-label="Primary result: estimated groundwater storage change per structure"
          >
            <div className="flex flex-col gap-4 px-5 py-4 sm:px-6 md:flex-row md:items-center md:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-sky-200/70">
                    Estimated groundwater storage change (indicative)
                  </span>
                  {isValid ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-200">
                      <AlertTriangle size={11} /> Requires hydrogeological validation
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-300">
                      <AlertTriangle size={11} /> Complete inputs
                    </span>
                  )}
                </div>
                <div className="mt-1 flex items-baseline gap-2">
                  <motion.span
                    key={isValid && pointSourceRecharge !== null ? pointSourceRecharge : 'invalid'}
                    initial={{ opacity: 0.35, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.25, ease: 'easeOut' }}
                    className="font-mono text-3xl sm:text-4xl font-bold tracking-tight text-white"
                  >
                    {isValid ? formatNumber(pointSourceRecharge || 0, 3) : '—'}
                  </motion.span>
                  <span className="font-mono text-base text-sky-200/70">m³</span>
                  <span className="text-[11px] text-sky-200/50">per structure / year (under assumptions)</span>
                </div>
                {isValid && (
                  <div className="mt-1 font-mono text-[11px] text-sky-100/70">
                    = Sy {specificYield !== null ? formatNumber(specificYield, 5) : '0'} × Hr{' '}
                    {formatNumber(apportionedRise, 3)} m × A {formatNumber(areaInfluence || 0, 0)} m²
                    <span className="ml-2 text-sky-200/50 font-sans">[area: {areaSource === 'gis-polygon' ? 'GIS polygon' : areaSource === 'manual' ? 'manual' : 'not set'}]</span>
                  </div>
                )}
                <p className="mt-2 text-[10px] text-sky-100/65 max-w-3xl">
                  Not measured recharge and not proof of structure-attributable recharge. Use for screening only unless supported by site data and qualified hydrogeological review.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 md:border-l md:border-white/15 md:pl-6">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-sky-200/60">
                    Litres
                  </div>
                  <div className="font-mono text-sm font-semibold text-white">
                    {isValid ? formatNumber(pointSourceRechargeLitres || 0, 0) : '—'} L
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-sky-200/60">
                    Million litres
                  </div>
                  <div className="font-mono text-sm font-semibold text-white">
                    {isValid ? formatNumber(millionLitres || 0, 3) : '—'} ML
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* LEFT PANEL - CALCULATOR & INPUTS (65% on Desktop) */}
          <div className="lg:col-span-8 space-y-6">
            
            <div className="bg-white border border-slate-200 p-6 space-y-6">
              <div className="flex items-end justify-between border-b-2 border-brand-blue pb-3">
                <h2 className="font-display font-bold text-brand-navy text-lg">
                  Structure Estimation Parameters
                </h2>
                <span className="text-[11px] text-slate-400 font-mono">Q = Sy × Hr × A</span>
              </div>

              {/* GROUP 01: AQUIFER & SPECIFIC YIELD */}
              <div className="flex items-center gap-2">
                <span className="flex h-5 w-5 items-center justify-center bg-brand-navy font-mono text-[10px] font-bold text-white">01</span>
                <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Aquifer &amp; specific yield</span>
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
                      <span className="text-[10px] text-amber-700 border border-amber-300 px-1.5 py-0.5 font-semibold uppercase tracking-wide">
                        Custom mode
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

              {/* GROUP 02: WATER-LEVEL RISE */}
              <div className="flex items-center gap-2 border-t border-slate-100 pt-5">
                <span className="flex h-5 w-5 items-center justify-center bg-brand-navy font-mono text-[10px] font-bold text-white">02</span>
                <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Water-level rise</span>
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
                  <span className="text-[10px] text-sky-700 font-semibold uppercase tracking-wide">
                    Derived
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

              {/* GROUP 03: AREA OF INFLUENCE */}
              <div className="flex items-center gap-2 border-t border-slate-100 pt-5">
                <span className="flex h-5 w-5 items-center justify-center bg-brand-navy font-mono text-[10px] font-bold text-white">03</span>
                <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Area of influence</span>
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
                  <span className="text-xs font-medium text-slate-400">Unit: m² · Source: {areaSource === 'gis-polygon' ? 'GIS polygon' : areaSource === 'manual' ? 'Manual' : 'Not set'}</span>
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
                    onChange={(e) => {
                      setAreaInfluenceInput(e.target.value);
                      setAreaSource(e.target.value.trim() === '' ? 'unset' : 'manual');
                    }}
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

          {/* FULL-WIDTH STEP-BY-STEP WORKING */}
          <div className="lg:col-span-12">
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

        </div>
        )}
        </motion.div>
        </AnimatePresence>
      </main>

      {/* FOOTER */}
      <footer className="bg-brand-navy text-sky-100/80 border-t border-white/10 py-10 mt-16 text-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 pb-8 border-b border-white/10">
            {/* Brand / org */}
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 overflow-hidden ring-1 ring-white/20 shrink-0">
                  <img
                    src="/waterloo-scale-logo.png"
                    alt="Waterloo Scale logo"
                    className="w-full h-full object-cover"
                  />
                </span>
                <div className="leading-tight">
                  <div className="font-display font-bold text-white text-sm">Waterloo Scale</div>
                  <div className="text-[10px] uppercase tracking-[0.14em] text-sky-200/70 font-semibold">
                    Water Resources Consultancy
                  </div>
                </div>
              </div>
              <p className="text-sky-100/70 leading-relaxed max-w-xs">
                Water resources planning, engineering and remediation. Point Source Recharge
                Calculator is a Waterloo Scale product.
              </p>
            </div>

            {/* Explore */}
            <div>
              <h4 className="text-white font-semibold text-sm mb-3">Explore</h4>
              <div className="space-y-2 font-sans">
                <button
                  type="button"
                  onClick={() => setIsAboutModalOpen(true)}
                  className="block text-left hover:text-white transition-colors cursor-pointer"
                >
                  Methodology Guide
                </button>
                <button
                  type="button"
                  onClick={scrollToDatabase}
                  className="block text-left hover:text-white transition-colors cursor-pointer"
                >
                  CGWB Reference
                </button>
                <a
                  href="#formation-dropdown-container"
                  className="block hover:text-white transition-colors"
                  onClick={(e) => {
                    e.preventDefault();
                    document
                      .getElementById('formation-dropdown-container')
                      ?.scrollIntoView({ behavior: 'smooth' });
                  }}
                >
                  Top of Calculator
                </a>
              </div>
            </div>

            {/* Contact */}
            <div className="space-y-2">
              <h4 className="text-white font-semibold text-sm mb-3">Contact</h4>
              <a
                href="mailto:contact@waterlooscale.in"
                className="block hover:text-white transition-colors"
              >
                contact@waterlooscale.in
              </a>
              <a
                href="https://www.linkedin.com/company/waterlooscale/"
                target="_blank"
                rel="noopener noreferrer"
                className="block hover:text-white transition-colors"
              >
                LinkedIn
              </a>
              <span className="block text-sky-100/70">New Delhi, India</span>
              <span className="block text-sky-100/60 pt-1">
                D-66-A, Munirka, New Delhi, 110067
              </span>
              <span className="block font-mono text-[10px] text-sky-200/50">
                GST No. 07BQIPG0821J1Z1
              </span>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-sky-200/60 font-sans">
            <p>© 2026 Waterloo Scale. All rights reserved.</p>
            <p>
              Point Source Recharge Calculator — a Waterloo Scale product. Indicative storage-change screening; hydrogeological validation required.
            </p>
          </div>
        </div>
      </footer>

      {/* METHODOLOGY & ABOUT CALCULATION MODAL */}
      <AnimatePresence>
      {isAboutModalOpen && (
        <motion.div
          className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          onClick={() => setIsAboutModalOpen(false)}
        >
          <motion.div
            className="bg-white rounded-3xl max-w-2xl w-full overflow-hidden shadow-xl border border-slate-200"
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 8 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="bg-brand-navy text-white px-6 py-5 flex items-center justify-between">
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
                  This calculator applies a transparent storage-change equation to a user-defined groundwater-level rise and influence area. It is a screening tool for local recharge structures such as percolation tanks, check dams, and recharge shafts. It does not establish measured recharge, structure-attributable recharge, or regulatory compliance.
                </p>
              </section>

              <section className="space-y-2">
                <h4 className="font-display font-bold text-slate-900">2. The Point Source Recharge Equation</h4>
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 font-mono text-slate-800 text-xs space-y-1 text-center">
                  <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block mb-1">Standard Hydrology Model</span>
                  <span className="text-sky-700 font-bold text-sm">Q = Sy × Hr × A</span>
                  <p className="text-[11px] text-slate-500 mt-2">
                    Where: Q is the indicative groundwater storage change (m³), Sy is the specific yield of the formation, Hr is the groundwater-level rise apportioned to the structure (m), and A is the plan area of influence (m²). The result requires hydrogeological validation.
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
                    <strong className="text-slate-800">Recharge Apportionment (%):</strong> Not all observed seasonal groundwater rise is caused by the structures (some may reflect lateral inflow, rainfall infiltration, pumping changes, or other processes). Any apportionment is a user assumption and must be justified for the project. It does not by itself establish structure attribution.
                  </li>
                  <li>
                    <strong className="text-slate-800">Area of Influence (A):</strong> The zone surrounding the recharge shaft/tanks over which groundwater elevations are observed to show direct elevation rise due to percolation.
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h4 className="font-display font-bold text-slate-900">4. Indicative Specific Yield Ranges</h4>
                <p className="text-xs text-slate-500">
                  Formation values shown in the reference dropdown are unverified reference values pending source review (see `CGWB_REFERENCE_REGISTER.md`). Do not cite them as official CGWB standards or use them as project defaults without verifying the primary source and aquifer conditions.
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
          </motion.div>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
    </MotionConfig>
  );
}
