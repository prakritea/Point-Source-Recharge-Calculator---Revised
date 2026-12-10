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
  FlaskConical,
  Droplets,
  ClipboardCheck,
  LineChart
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
import PrbEventWorkspace from './components/PrbEventWorkspace';
import RainfallEventValidation from './components/RainfallEventValidation';
import HydrographComparison from './components/HydrographComparison';
import { apportionedRiseM, calculateStorageChangeM3 } from './lib/recharge';

export default function App() {
  // --- STATE ---
  const [selectedFormationId, setSelectedFormationId] = useState<string | null>(null);
  const [isCustomYield, setIsCustomYield] = useState<boolean>(true);
  const [customYieldInput, setCustomYieldInput] = useState<string>('');
  const [useYieldRange, setUseYieldRange] = useState<boolean>(false);
  const [yieldRangeLow, setYieldRangeLow] = useState<string>('');
  const [yieldRangeBase, setYieldRangeBase] = useState<string>('');
  const [yieldRangeHigh, setYieldRangeHigh] = useState<string>('');
  const [yieldRangeChoice, setYieldRangeChoice] = useState<'low' | 'base' | 'high'>('base');
  const [netRiseGwlInput, setNetRiseGwlInput] = useState<string>('');
  const [measurementStart, setMeasurementStart] = useState<string>('');
  const [measurementEnd, setMeasurementEnd] = useState<string>('');
  const [aquiferCondition, setAquiferCondition] = useState<'unconfined' | 'confined'>('unconfined');
  const [apportionmentInput, setApportionmentInput] = useState<string>('0');
  const [areaInfluenceInput, setAreaInfluenceInput] = useState<string>('');
  const [areaSource, setAreaSource] = useState<'manual' | 'gis-polygon' | 'unset'>('unset');
  
  // Modals / Guides
  const [isAboutModalOpen, setIsAboutModalOpen] = useState<boolean>(false);
  const [showNotice, setShowNotice] = useState<boolean>(true);

  // Workspace view
  const [activeView, setActiveView] = useState<
    'calculator' | 'map' | 'project' | 'monitoring' | 'rainfall' | 'prb' | 'event' | 'hydrograph' | 'lab'
  >('calculator');

  const workspaceViews = [
    { id: 'calculator', label: 'Storage-Change Calculator', Icon: Calculator },
    { id: 'map', label: 'GIS Mapping', Icon: MapIcon },
    { id: 'project', label: 'Multi-Structure Project', Icon: Boxes },
    { id: 'monitoring', label: 'Monitoring', Icon: Activity },
    { id: 'rainfall', label: 'Rainfall', Icon: CloudRain },
    { id: 'prb', label: 'PRB Event', Icon: Droplets },
    { id: 'event', label: 'Event Validation', Icon: ClipboardCheck },
    { id: 'hydrograph', label: 'Hydrograph', Icon: LineChart },
    { id: 'lab', label: 'Model Lab', Icon: FlaskConical },
  ] as const;

  // --- DERIVED / CALCULATED STATES ---
  const selectedFormation = useMemo(() => {
    if (isCustomYield || !selectedFormationId) return null;
    return FORMATIONS.find((f) => f.id === selectedFormationId) || null;
  }, [selectedFormationId, isCustomYield]);

  // Specific Yield (Sy)
  const specificYield = useMemo<number | null>(() => {
    if (useYieldRange) {
      const raw =
        yieldRangeChoice === 'low'
          ? yieldRangeLow
          : yieldRangeChoice === 'high'
            ? yieldRangeHigh
            : yieldRangeBase;
      const val = parseFloat(raw);
      return isNaN(val) ? null : val;
    }
    if (isCustomYield) {
      const val = parseFloat(customYieldInput);
      return isNaN(val) ? null : val;
    }
    return selectedFormation ? selectedFormation.decimalValue : null;
  }, [
    useYieldRange,
    yieldRangeChoice,
    yieldRangeLow,
    yieldRangeBase,
    yieldRangeHigh,
    isCustomYield,
    customYieldInput,
    selectedFormation,
  ]);

  // Assumed contribution is kept as raw text so decimal entry is not rewritten
  // while the user types. The numeric value is used only for the calculation.
  const apportionment = useMemo<number>(() => {
    const val = parseFloat(apportionmentInput);
    return Number.isFinite(val) ? val : Number.NaN;
  }, [apportionmentInput]);
  const apportionmentValue = Number.isFinite(apportionment) ? apportionment : 0;

  // Groundwater-level change over the selected measurement period
  const netRiseGwl = useMemo<number | null>(() => {
    const val = parseFloat(netRiseGwlInput);
    return isNaN(val) ? null : val;
  }, [netRiseGwlInput]);

  // Measurement period. The storage-change formula itself is unchanged; the
  // period controls how the result is reported (m³ for the period vs m³/year).
  const measurementPeriod = useMemo(() => {
    const start = Date.parse(`${measurementStart}T00:00:00`);
    const end = Date.parse(`${measurementEnd}T00:00:00`);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
    const days = Math.round((end - start) / 86_400_000);
    return {
      start: new Date(start),
      end: new Date(end),
      days,
      isFullYear: days >= 365 && days <= 366,
    };
  }, [measurementStart, measurementEnd]);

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

    // 2. Groundwater-level change over the selected period
    if (netRiseGwl === null || isNaN(netRiseGwl)) {
      errors.netRiseGwl = 'Groundwater-level change over the selected period is required.';
    }
    if (aquiferCondition === 'confined') {
      errors.aquiferCondition =
        'Specific yield applies to an unconfined water table. A pressure-head rise in a confined bore cannot be used as the input for this storage-change calculation.';
    }

    // 3. Measurement dates
    if (!measurementStart || !measurementEnd) {
      errors.measurementPeriod = 'Enter the start and end dates of the water-level measurement period.';
    } else if (!measurementPeriod) {
      errors.measurementPeriod = 'The measurement end date must be after the start date.';
    }

    // 4. Assumed structure contribution
    if (!Number.isFinite(apportionment)) {
      errors.apportionment = 'Assumed structure contribution is required.';
    } else if (apportionment < 0 || apportionment > 100) {
      errors.apportionment = 'Assumed structure contribution must be between 0% and 100%.';
    }

    // 5. Area of Influence
    if (areaInfluence === null || isNaN(areaInfluence)) {
      errors.areaInfluence = 'Area of influence is required.';
    } else if (areaInfluence <= 0) {
      errors.areaInfluence = 'Enter a valid area greater than 0 m².';
    }

    return errors;
  }, [specificYield, netRiseGwl, aquiferCondition, measurementStart, measurementEnd, measurementPeriod, apportionment, areaInfluence]);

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

  const isDecline = netRiseGwl !== null && netRiseGwl < 0;
  const resultHeading = isDecline
    ? 'Indicative groundwater storage decline'
    : 'Indicative groundwater storage change';
  const resultPeriodLabel = measurementPeriod
    ? `${measurementPeriod.start.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' })} → ${measurementPeriod.end.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' })} (${measurementPeriod.days} days)`
    : 'selected period not set';
  const resultPeriodUnit = measurementPeriod?.isFullYear ? 'm³/year' : 'm³ for selected period';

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
    setUseYieldRange(false);
    setYieldRangeLow('');
    setYieldRangeBase('');
    setYieldRangeHigh('');
    setYieldRangeChoice('base');
    setNetRiseGwlInput('');
    setApportionmentInput('0');
    setMeasurementStart('');
    setMeasurementEnd('');
    setAquiferCondition('unconfined');
    setAreaInfluenceInput('');
    setAreaSource('unset');
    setShowNotice(true);
  };

  const handleLoadExample = () => {
    setSelectedFormationId(null);
    setIsCustomYield(true);
    setCustomYieldInput('0.10');
    setUseYieldRange(false);
    setNetRiseGwlInput('2');
    setApportionmentInput('25');
    setMeasurementStart('2024-01-01');
    setMeasurementEnd('2024-12-31');
    setAquiferCondition('unconfined');
    setAreaInfluenceInput('10000');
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
            Estimate indicative groundwater storage change per structure from a dated groundwater-level change, specific yield, and area of influence — then map the influence zone, aggregate structures, analyse monitoring data, or model scenarios.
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
            apportionment={apportionmentValue}
            onAreaChange={(area) => {
              setAreaInfluenceInput(area === null ? '' : String(Math.round(area)));
              setAreaSource(area === null ? 'unset' : 'gis-polygon');
            }}
            onNetRiseChange={(rise) => setNetRiseGwlInput(String(rise))}
            onGenerateAssessment={() => setActiveView('calculator')}
          />
        ) : activeView === 'project' ? (
          <ProjectWorkspace storageChangeM3={pointSourceRecharge} />
        ) : activeView === 'monitoring' ? (
          <MonitoringWorkspace
            specificYield={specificYield}
            areaInfluenceM2={areaInfluence}
            onNavigateToCalculator={() => setActiveView('calculator')}
          />
        ) : activeView === 'rainfall' ? (
          <RainfallWorkspace onNavigateToMonitoring={() => setActiveView('monitoring')} />
        ) : activeView === 'prb' ? (
          <PrbEventWorkspace />
        ) : activeView === 'event' ? (
          <RainfallEventValidation />
        ) : activeView === 'hydrograph' ? (
          <HydrographComparison />
        ) : activeView === 'lab' ? (
          <ModelLabWorkspace
            base={{
              specificYield: specificYield ?? 0,
              netRiseM: netRiseGwl ?? 0,
              apportionmentPct: Number.isFinite(apportionment) ? apportionment : 0,
              areaInfluenceM2: areaInfluence ?? 0,
            }}
          />
        ) : (
        /* TWO COLUMN RESPONSIVE WORKSPACE */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">

          {/* PRIMARY OUTPUT — leads the view so it stays visible while editing */}
          <section
            className="lg:col-span-12 bg-brand-navy text-white border border-brand-navy"
            aria-label="Primary result: indicative groundwater storage change per structure"
          >
            <div className="flex flex-col gap-4 px-5 py-4 sm:px-6 md:flex-row md:items-center md:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-sky-200/70">
                    {resultHeading}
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
                  <span className="text-[11px] text-sky-200/50">
                    {resultPeriodUnit} · per structure (under assumptions)
                  </span>
                </div>
                <div className="mt-1 text-[10px] font-mono text-sky-200/55">
                  Measurement period: {resultPeriodLabel}
                  {measurementPeriod?.isFullYear ? ' · reported as m³/year because the input covers a full year.' : ''}
                </div>
                {isValid && (
                  <div className="mt-1 font-mono text-[11px] text-sky-100/70">
                    = Sy {specificYield !== null ? formatNumber(specificYield, 5) : '0'} × Hr{' '}
                    {formatNumber(apportionedRise, 3)} m × A {formatNumber(areaInfluence || 0, 0)} m²
                    <span className="ml-2 text-sky-200/50 font-sans">[area: {areaSource === 'gis-polygon' ? 'GIS polygon' : areaSource === 'manual' ? 'manual' : 'not set'}]</span>
                  </div>
                )}
                <p className="mt-2 text-[10px] text-sky-100/65 max-w-3xl">
                  Indicative groundwater storage change only. Not measured recharge and not proof of structure-attributable recharge. {isDecline ? 'A negative result indicates a groundwater storage decline. ' : ''}Use for screening only unless supported by site data and qualified hydrogeological review.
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
                        Indicative reference yield (%) — unverified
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

                <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                  <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-600">
                    <input
                      type="checkbox"
                      checked={useYieldRange}
                      onChange={(e) => setUseYieldRange(e.target.checked)}
                      className="accent-sky-600"
                    />
                    Use a measured site-specific low / base / high range
                  </label>
                  {useYieldRange && (
                    <>
                      <p className="text-[10px] text-slate-400">
                        Enter measured values as decimals. Select which value feeds the calculation. These are
                        site-specific values, not the unverified reference table.
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {([
                          ['low', 'Low', yieldRangeLow, setYieldRangeLow],
                          ['base', 'Base', yieldRangeBase, setYieldRangeBase],
                          ['high', 'High', yieldRangeHigh, setYieldRangeHigh],
                        ] as const).map(([id, label, value, setter]) => (
                          <label
                            key={id}
                            className={`rounded-lg border p-2 space-y-1 cursor-pointer ${
                              yieldRangeChoice === id ? 'border-sky-400 bg-sky-50' : 'border-slate-200'
                            }`}
                          >
                            <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                              <input
                                type="radio"
                                name="yield-range-choice"
                                checked={yieldRangeChoice === id}
                                onChange={() => setYieldRangeChoice(id)}
                                className="accent-sky-600"
                              />
                              {label} Sy
                            </span>
                            <input
                              type="number"
                              step="any"
                              value={value}
                              onChange={(e) => setter(e.target.value)}
                              placeholder={id === 'base' ? '0.10' : id === 'low' ? '0.06' : '0.16'}
                              className="w-full rounded border border-slate-200 px-2 py-1.5 text-xs font-mono focus:border-sky-400 focus:outline-none"
                            />
                          </label>
                        ))}
                      </div>
                      <p className="text-[10px] text-sky-700 font-medium">
                        Active value: {specificYield !== null ? specificYield : 'not set'} ({yieldRangeChoice})
                      </p>
                    </>
                  )}
                </div>
              </div>

              {/* GROUP 02: WATER-LEVEL CHANGE */}
              <div className="flex items-center gap-2 border-t border-slate-100 pt-5">
                <span className="flex h-5 w-5 items-center justify-center bg-brand-navy font-mono text-[10px] font-bold text-white">02</span>
                <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">Water-level change and period</span>
              </div>

              {/* MEASUREMENT PERIOD */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center">
                    <label className="text-xs font-bold text-slate-700 uppercase tracking-wider font-sans">
                      Water-level measurement period
                    </label>
                    <Tooltip content={TOOLTIPS.measurementPeriod} id="tooltip-period" />
                  </div>
                  <span className="text-xs font-medium text-slate-400">Start and end dates</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="measurement-start" className="block text-[10px] text-slate-400 font-semibold uppercase tracking-wider mb-1">Start date</label>
                    <input
                      id="measurement-start"
                      type="date"
                      value={measurementStart}
                      onChange={(e) => setMeasurementStart(e.target.value)}
                      className={`w-full px-3 py-2.5 bg-white border rounded-xl text-sm font-mono focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100 transition-all ${
                        validationErrors.measurementPeriod ? 'border-red-300 focus:border-red-500 focus:ring-red-500/20' : 'border-slate-200'
                      }`}
                    />
                  </div>
                  <div>
                    <label htmlFor="measurement-end" className="block text-[10px] text-slate-400 font-semibold uppercase tracking-wider mb-1">End date</label>
                    <input
                      id="measurement-end"
                      type="date"
                      value={measurementEnd}
                      onChange={(e) => setMeasurementEnd(e.target.value)}
                      className={`w-full px-3 py-2.5 bg-white border rounded-xl text-sm font-mono focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100 transition-all ${
                        validationErrors.measurementPeriod ? 'border-red-300 focus:border-red-500 focus:ring-red-500/20' : 'border-slate-200'
                      }`}
                    />
                  </div>
                </div>
                {measurementPeriod && (
                  <p className="text-[11px] text-slate-500 font-sans">
                    {measurementPeriod.days} days selected. Results are reported in m³ for this period
                    {measurementPeriod.isFullYear ? '; a full-year period may be described as m³/year.' : '. Do not describe them as m³/year unless the input covers a full year.'}
                  </p>
                )}
                {validationErrors.measurementPeriod && (
                  <p className="text-xs text-red-500 font-sans flex items-center gap-1">
                    <AlertTriangle size={12} />
                    {validationErrors.measurementPeriod}
                  </p>
                )}
              </div>

              {/* AQUIFER CONDITION */}
              <div className="space-y-2">
                <div className="flex items-center">
                  <span className="text-xs font-bold text-slate-700 uppercase tracking-wider font-sans">Aquifer condition</span>
                  <Tooltip content={TOOLTIPS.aquiferCondition} id="tooltip-aquifer-condition" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAquiferCondition('unconfined')}
                    className={`rounded-xl border px-3 py-2.5 text-left text-xs transition-colors cursor-pointer ${
                      aquiferCondition === 'unconfined'
                        ? 'border-sky-400 bg-sky-50 text-sky-900 font-semibold'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    Unconfined water table
                    <span className="block text-[10px] font-normal text-slate-500 mt-0.5">Specific yield is applicable.</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAquiferCondition('confined')}
                    className={`rounded-xl border px-3 py-2.5 text-left text-xs transition-colors cursor-pointer ${
                      aquiferCondition === 'confined'
                        ? 'border-rose-400 bg-rose-50 text-rose-900 font-semibold'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    Confined / pressure head
                    <span className="block text-[10px] font-normal text-slate-500 mt-0.5">Not valid for a specific-yield calculation.</span>
                  </button>
                </div>
                {validationErrors.aquiferCondition && (
                  <p className="text-xs text-red-500 font-sans flex items-center gap-1">
                    <AlertTriangle size={12} />
                    {validationErrors.aquiferCondition}
                  </p>
                )}
              </div>

              {/* INPUT 3: GROUNDWATER-LEVEL CHANGE */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center">
                    <label htmlFor="net-rise-gwl" className="text-xs font-bold text-slate-700 uppercase tracking-wider font-sans">
                      Groundwater-level change over period (Δh)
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
                    placeholder="e.g. 2.0 or -0.4 for a decline"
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
                <p className="text-[10px] text-slate-400 font-sans">
                  Enter the observed water-level change over the dated period. A negative value is retained and
                  reported as a groundwater storage decline, not as zero recharge. Use the average change across
                  mapped wells, not the maximum rise in a single bore.
                </p>
              </div>

              {/* INPUT 4: RECHARGE STRUCTURE APPORTIONMENT */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center">
                    <label className="text-xs font-bold text-slate-700 uppercase tracking-wider font-sans">
                      Assumed structure contribution (%)
                    </label>
                    <Tooltip content={TOOLTIPS.apportionment} id="tooltip-apportionment" />
                  </div>
                  <div className="flex items-center gap-1 text-slate-500 bg-slate-50 px-2.5 py-1 rounded-lg border border-slate-200">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="any"
                      className="w-14 bg-transparent font-mono font-bold text-xs text-slate-800 text-center outline-none focus:ring-0 focus:ring-offset-0 border-none p-0"
                      value={apportionmentInput}
                      onChange={(e) => setApportionmentInput(e.target.value)}
                      aria-label="Assumed structure contribution percentage value"
                    />
                    <Percent size={12} className="text-slate-400" />
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="0.1"
                    className="w-full h-2 bg-slate-100 hover:bg-slate-200 rounded-lg appearance-none cursor-pointer accent-sky-600 transition-colors focus:outline-none"
                    value={Math.min(100, Math.max(0, Number.isFinite(apportionment) ? apportionment : 0))}
                    onChange={(e) => setApportionmentInput(e.target.value)}
                    aria-label="Assumed structure contribution percentage slider"
                  />
                </div>

                {validationErrors.apportionment ? (
                  <p className="text-xs text-red-500 font-sans flex items-center gap-1">
                    <AlertTriangle size={12} />
                    {validationErrors.apportionment}
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-400 leading-relaxed font-sans">
                    User assumption, not a measured attribution. Decimal values are retained (for example,
                    25.5%). Compare nearby and control-well hydrographs, rainfall, pumping, and the pre-event
                    water-level trend before using this percentage in a report.
                  </p>
                )}
              </div>

              {/* DERIVED VALUE FIELD: RISE IN GWL APPORTIONED */}
              <div className="bg-sky-50/40 p-4 border border-sky-100 rounded-xl space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center text-xs text-sky-850 font-bold font-sans">
                    <span>Groundwater-level change apportioned to structures (Hr)</span>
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
                  Formula: Groundwater-level change ({formatNumber(netRiseGwl || 0, 2)} m) × assumed contribution ({apportionmentInput || '0'}%) / 100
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
              apportionment={apportionmentValue}
              apportionedRise={apportionedRise}
              areaInfluence={areaInfluence || 0}
              pointSourceRecharge={pointSourceRecharge}
              selectedFormationId={selectedFormationId}
              isCustomYield={isCustomYield}
              onSelectFormation={handleSelectFormation}
              isValid={isValid}
              periodLabel={resultPeriodLabel}
              isDecline={isDecline}
            />
          </div>

          {/* FULL-WIDTH STEP-BY-STEP WORKING */}
          <div className="lg:col-span-12">
            <CalculationDetails
              specificYield={specificYield}
              netRiseGwl={netRiseGwl || 0}
              apportionment={apportionmentValue}
              apportionedRise={apportionedRise}
              areaInfluence={areaInfluence || 0}
              pointSourceRecharge={pointSourceRecharge}
              isValid={isValid}
              periodLabel={resultPeriodLabel}
              resultUnit={resultPeriodUnit}
              isDecline={isDecline}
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
              Point Source Recharge Calculator — a Waterloo Scale product. Indicative groundwater storage-change screening; hydrogeological validation required.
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
                  This calculator applies a transparent storage-change equation to a dated, user-defined groundwater-level change and influence area. It is a screening tool for local recharge structures such as percolation tanks, check dams, and recharge shafts. It does not establish measured recharge, structure-attributable recharge, or regulatory compliance. The specific-yield equation applies to an unconfined water table; a pressure-head rise in a confined bore is not a valid input.
                </p>
              </section>

              <section className="space-y-2">
                <h4 className="font-display font-bold text-slate-900">2. The Point Source Recharge Equation</h4>
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 font-mono text-slate-800 text-xs space-y-1 text-center">
                  <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider block mb-1">Standard Hydrology Model</span>
                  <span className="text-sky-700 font-bold text-sm">Q = Sy × Hr × A</span>
                  <p className="text-[11px] text-slate-500 mt-2">
                    Where: Q is the indicative groundwater storage change (m³) for the selected measurement period, Sy is the specific yield of the formation, Hr is the groundwater-level change apportioned to the structure (m), and A is the plan area of influence (m²). A negative result is a storage decline. Report m³/year only when the input covers a full year. The result requires hydrogeological validation.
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
                    <strong className="text-slate-800">Assumed structure contribution (%):</strong> Not all observed groundwater-level change is caused by the structures (some may reflect lateral inflow, rainfall, pumping changes, or other processes). This percentage is a user assumption unless supported by monitoring. Compare nearby and control-well hydrographs, rainfall, pumping, and the pre-event trend, and use the average water-level change over the mapped area rather than the maximum rise in a single bore. It does not by itself establish structure attribution.
                  </li>
                  <li>
                    <strong className="text-slate-800">Area of Influence (A):</strong> The zone surrounding the recharge shaft/tanks over which groundwater elevations are observed to respond. Overlapping influence areas must be identified and resolved before project totals are reported; until then, project totals are provisional.
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h4 className="font-display font-bold text-slate-900">4. Indicative Specific Yield Ranges</h4>
                <p className="text-xs text-slate-500">
                  Formation values shown in the reference dropdown are indicative reference values and remain unverified pending source review (see `CGWB_REFERENCE_REGISTER.md`). Do not cite them as official CGWB standards or use them as project defaults without verifying the primary source and aquifer conditions. Enter a site-specific value, or a measured low / base / high range, where available.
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
