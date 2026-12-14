import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Boxes,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Info,
  PieChart,
  Plus,
  RefreshCw,
  Table2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  HydrogeologistReviewStatus,
  OverlapRuleStatus,
  ProjectStructure,
  StructureCategoryId,
  StructureProject,
} from '../types';
import { STRUCTURE_CATEGORIES } from '../types';
import RechargeBoreCapacity from './RechargeBoreCapacity';
import CrsProvenanceEditor from './CrsProvenanceEditor';
import { formatArea, parseGeoPolygonInput } from '../lib/geo';
import type { ExportFormat } from '../lib/tabular';
import {
  categoryColor,
  categoryLabel,
  computeProjectSummary,
  createEmptyProject,
  createSampleProject,
  downloadStructureTemplate,
  exportProjectData,
  loadLocalProject,
  newProjectId,
  parseStructuresFile,
  saveLocalProject,
} from '../lib/project';

interface StatusMessage {
  tone: 'ok' | 'error' | 'info';
  text: string;
}

function formatNumber(value: number | null, decimals = 2): string {
  if (value === null || !isFinite(value)) return '0';
  return value.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

interface ProjectWorkspaceProps {
  storageChangeM3?: number | null;
}

export default function ProjectWorkspace({ storageChangeM3 = null }: ProjectWorkspaceProps) {
  const [project, setProject] = useState<StructureProject>(() => loadLocalProject() ?? createEmptyProject());
  const [category, setCategory] = useState<StructureCategoryId>('recharge_shaft');
  const [name, setName] = useState('');
  const [count, setCount] = useState('1');
  const [recharge, setRecharge] = useState('');
  const [status, setStatus] = useState<StatusMessage | null>(null);
  const [busy, setBusy] = useState(false);
  const [exportFormat, setExportFormat] = useState<ExportFormat>('xlsx');
  const [overlapReviewed, setOverlapReviewed] = useState(false);
  const [geometryStructureId, setGeometryStructureId] = useState('');
  const [geometryText, setGeometryText] = useState('');
  const [geometryError, setGeometryError] = useState<string | null>(null);

  const summary = useMemo(() => computeProjectSummary(project.structures), [project.structures]);

  useEffect(() => {
    if (project.name.toLowerCase().includes('demonstration')) return;
    saveLocalProject(project);
  }, [project]);

  const updateProject = (updater: (prev: StructureProject) => StructureProject) => {
    setProject((prev) => ({ ...updater(prev), updatedAt: new Date().toISOString() }));
  };

  const updateReview = (patch: Partial<NonNullable<StructureProject['review']>>) => {
    updateProject((prev) => ({
      ...prev,
      review: {
        reviewer: '',
        date: '',
        status: 'pending',
        notes: '',
        overlapRule: '',
        overlapRuleStatus: 'pending',
        ...(prev.review ?? {}),
        ...patch,
      },
    }));
  };

  const updateStructure = (id: string, patch: Partial<ProjectStructure>) => {
    updateProject((prev) => ({
      ...prev,
      structures: prev.structures.map((structure) =>
        structure.id === id ? { ...structure, ...patch } : structure
      ),
    }));
  };

  const deleteStructure = (id: string) => {
    updateProject((prev) => ({
      ...prev,
      structures: prev.structures.filter((structure) => structure.id !== id),
    }));
    if (geometryStructureId === id) {
      setGeometryStructureId('');
      setGeometryText('');
      setGeometryError(null);
    }
  };

  const handleAttachGeometry = () => {
    if (!geometryStructureId) {
      setGeometryError('Select a structure first.');
      return;
    }
    const parsed = parseGeoPolygonInput(geometryText);
    if (!parsed.polygon) {
      setGeometryError(parsed.error ?? 'Could not read the polygon.');
      return;
    }
    const existing = project.structures.find((structure) => structure.id === geometryStructureId);
    updateStructure(geometryStructureId, {
      influencePolygon: parsed.polygon,
      crsProvenance: existing?.crsProvenance ?? project.crsProvenance ?? null,
    });
    setGeometryError(null);
    setGeometryText('');
    setStatus({ tone: 'ok', text: 'Influence-area geometry attached. Overlap check updated.' });
  };

  const handleRemoveGeometry = (id: string) => {
    updateStructure(id, { influencePolygon: null });
    setStatus({ tone: 'info', text: 'Influence-area geometry removed.' });
  };

  const handleAddStructure = () => {
    const parsedCount = Number(count);
    const parsedRecharge = Number(recharge);
    if (!isFinite(parsedCount) || parsedCount <= 0) {
      setStatus({ tone: 'error', text: 'Enter a valid structure count greater than 0.' });
      return;
    }
    if (!isFinite(parsedRecharge) || parsedRecharge < 0 || recharge.trim() === '') {
      setStatus({ tone: 'error', text: 'Enter a valid indicative storage change per structure (m³).' });
      return;
    }
    const structure: ProjectStructure = {
      id: newProjectId(),
      name: name.trim() || categoryLabel(category),
      category,
      count: Math.max(1, Math.round(parsedCount)),
      rechargePerStructure: parsedRecharge,
    };
    updateProject((prev) => ({ ...prev, structures: [...prev.structures, structure] }));
    setName('');
    setRecharge('');
    setCount('1');
    setStatus({ tone: 'ok', text: `Added ${structure.name}.` });
  };

  const handleClear = () => {
    if (project.structures.length === 0) return;
    if (!window.confirm('Remove all structures from this project?')) return;
    updateProject((prev) => ({ ...prev, structures: [] }));
    setStatus({ tone: 'info', text: 'All structures removed.' });
  };

  const handleLoadSample = () => {
    if (
      project.structures.length > 0 &&
      !window.confirm('Replace the current project with DEMONSTRATION DATA (synthetic, not for reporting)?')
    ) {
      return;
    }
    setProject(createSampleProject());
    setStatus({
      tone: 'info',
      text: 'DEMONSTRATION DATA loaded (synthetic). Replace with site-specific structures before reporting.',
    });
  };

  const handleImport = async (file: File) => {
    setBusy(true);
    try {
      const result = await parseStructuresFile(file);
      if (result.structures.length > 0) {
        if (
          project.structures.length > 0 &&
          !window.confirm(
            `Replace ${project.structures.length} existing structure entr${
              project.structures.length === 1 ? 'y' : 'ies'
            } with ${result.structures.length} imported row(s)?`
          )
        ) {
          return;
        }
        updateProject((prev) => ({ ...prev, structures: result.structures }));
        const message = `Imported ${result.structures.length} structure row(s) from ${file.name}.`;
        setStatus({
          tone: result.errors.length > 0 ? 'info' : 'ok',
          text:
            result.errors.length > 0
              ? `${message} ${result.errors.length} row(s) skipped.`
              : message,
        });
      } else {
        setStatus({
          tone: 'error',
          text: result.errors[0] ?? 'No usable structure rows were found.',
        });
      }
    } catch {
      setStatus({ tone: 'error', text: 'Could not import the spreadsheet.' });
    } finally {
      setBusy(false);
    }
  };

  const handleTemplate = async () => {
    setBusy(true);
    try {
      await downloadStructureTemplate(exportFormat);
      setStatus({ tone: 'ok', text: `Template downloaded as ${exportFormat.toUpperCase()}.` });
    } catch {
      setStatus({ tone: 'error', text: 'Could not generate the template.' });
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async () => {
    if (project.name.toLowerCase().includes('demonstration')) {
      setStatus({ tone: 'error', text: 'Demonstration data cannot be exported for reporting. Replace it with project data.' });
      return;
    }
    if (project.structures.length === 0) {
      setStatus({ tone: 'error', text: 'Add at least one structure before exporting.' });
      return;
    }
    setBusy(true);
    try {
      await exportProjectData(project, summary, exportFormat);
      setStatus({ tone: 'ok', text: `Project results exported to ${exportFormat.toUpperCase()}.` });
    } catch {
      setStatus({ tone: 'error', text: 'Could not export the project results.' });
    } finally {
      setBusy(false);
    }
  };

  const categoryStops = useMemo(() => {
    if (summary.totalRecharge <= 0 || summary.categories.length === 0) {
      return 'conic-gradient(#DBE3EA 0% 100%)';
    }
    let cursor = 0;
    const stops = summary.categories.map((item) => {
      const start = cursor;
      cursor += item.percent;
      return `${item.category.color} ${start}% ${cursor}%`;
    });
    return `conic-gradient(${stops.join(', ')})`;
  }, [summary]);

  const structureComparison = useMemo(
    () => [...summary.structures].sort((a, b) => b.total - a.total),
    [summary.structures]
  );

  const largest = structureComparison[0] ?? null;

  const reviewRecorded = project.review?.status === 'approved' || project.review?.status === 'reviewed';
  const badgeTone = summary.overlapDetected && !overlapReviewed && !reviewRecorded
    ? 'red'
    : overlapReviewed || reviewRecorded
      ? 'emerald'
      : 'amber';
  const badgeClasses =
    badgeTone === 'red'
      ? 'border-red-400/40 bg-red-400/10 text-red-200'
      : badgeTone === 'emerald'
        ? 'border-emerald-400/40 bg-emerald-400/10 text-emerald-200'
        : 'border-amber-400/40 bg-amber-400/10 text-amber-200';
  const badgeLabel =
    badgeTone === 'red'
      ? 'Overlap detected — review'
      : badgeTone === 'emerald'
        ? 'Overlap review recorded'
        : 'Provisional';

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
        <div className="space-y-1 max-w-3xl">
          <div className="inline-flex items-center gap-1.5 bg-indigo-50 text-indigo-700 px-3 py-1 rounded-full text-xs font-medium">
            <Boxes size={12} />
            <span>Multi-Structure Project Assessment</span>
          </div>
          <h2 className="font-display font-bold text-slate-900 text-xl sm:text-2xl flex items-center gap-2">
            <Boxes size={22} className="text-indigo-600" />
            Project storage-change calculator
          </h2>
          <p className="text-sm text-slate-500">
            Aggregate indicative groundwater storage change from every structure in one project. Add entries
            manually or import them from Excel, then compare totals by structure and category.
          </p>
          <div className="inline-flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-1.5 text-[11px] font-mono text-slate-600">
            <span>Q</span>
            <span className="text-slate-400">total</span>
            <span>=</span>
            <span className="text-indigo-600">Σ</span>
            <span>(Count × indicative storage change per structure)</span>
          </div>
          <p className="text-[10px] text-amber-700">
            No sample values are loaded by default. Project totals are <strong>PROVISIONAL</strong>. Attach influence polygons to auto-check geometric overlap; detected overlaps are flagged for review and volumes are not auto-adjusted.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleLoadSample}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-amber-700 border border-amber-200 bg-amber-50 hover:bg-amber-100 transition-colors cursor-pointer"
            title="Loads synthetic demonstration data — not for project reporting"
          >
            <RefreshCw size={13} /> Load demo data
          </button>
          <button
            type="button"
            onClick={handleClear}
            disabled={project.structures.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-red-600 border border-red-200 bg-white hover:bg-red-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <Trash2 size={13} /> Clear all
          </button>
        </div>
      </div>

      {status && (
        <div
          className={`flex items-start justify-between gap-3 rounded-xl border px-3 py-2 text-xs font-medium ${
            status.tone === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
              : status.tone === 'error'
                ? 'bg-red-50 border-red-200 text-red-700'
                : 'bg-sky-50 border-sky-200 text-sky-700'
          }`}
        >
          <span className="flex items-start gap-1.5">
            {status.tone === 'ok' ? (
              <CheckCircle2 size={14} className="mt-0.5 shrink-0" />
            ) : status.tone === 'error' ? (
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
            ) : (
              <Info size={14} className="mt-0.5 shrink-0" />
            )}
            {status.text}
          </span>
          <button
            type="button"
            onClick={() => setStatus(null)}
            className="opacity-60 hover:opacity-100 cursor-pointer"
            aria-label="Dismiss message"
          >
            <X size={14} />
          </button>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
        <label htmlFor="project-name" className="block text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1.5">
          Project name
        </label>
        <input
          id="project-name"
          type="text"
          value={project.name}
          onChange={(e) => updateProject((prev) => ({ ...prev, name: e.target.value }))}
          className="w-full px-3 py-2 text-sm font-medium bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
        />
        <label className="mt-3 flex items-start gap-2 text-[11px] text-slate-600 cursor-pointer">
          <input
            type="checkbox"
            checked={overlapReviewed}
            onChange={(e) => setOverlapReviewed(e.target.checked)}
            className="mt-0.5 accent-indigo-600"
          />
          <span>
            I have reviewed influence-area overlap and double-counting for these structures, including any
            geometric overlaps flagged below. This records a user review; it does not adjust the reported volumes.
          </span>
        </label>

        <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
              Hydrogeologist review record
            </span>
            <span className="text-[10px] text-slate-400">records review only — never auto-adjusts volumes</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <label className="block space-y-1">
              <span className="text-[10px] font-semibold text-slate-500">Reviewer</span>
              <input
                type="text"
                value={project.review?.reviewer ?? ''}
                onChange={(e) => updateReview({ reviewer: e.target.value })}
                placeholder="Name / affiliation"
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] font-semibold text-slate-500">Date</span>
              <input
                type="date"
                value={project.review?.date ?? ''}
                onChange={(e) => updateReview({ date: e.target.value })}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] font-semibold text-slate-500">Status</span>
              <select
                value={project.review?.status ?? 'pending'}
                onChange={(e) => updateReview({ status: e.target.value as HydrogeologistReviewStatus })}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500 cursor-pointer"
              >
                <option value="pending">Pending</option>
                <option value="reviewed">Reviewed</option>
                <option value="approved">Approved</option>
                <option value="not_required">Not required</option>
              </select>
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-[10px] font-semibold text-slate-500">Notes</span>
            <textarea
              value={project.review?.notes ?? ''}
              onChange={(e) => updateReview({ notes: e.target.value })}
              rows={2}
              placeholder="Attribution method, accepted assumptions, conditions of approval..."
              className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
            />
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_170px] gap-2">
            <label className="block space-y-1">
              <span className="text-[10px] font-semibold text-slate-500">Overlap / double-counting rule</span>
              <textarea
                value={project.review?.overlapRule ?? ''}
                onChange={(e) => updateReview({ overlapRule: e.target.value })}
                rows={2}
                placeholder="Approved method for apportioning shared influence area; state that volumes remain unadjusted..."
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[10px] font-semibold text-slate-500">Rule approval</span>
              <select
                value={project.review?.overlapRuleStatus ?? 'pending'}
                onChange={(e) => updateReview({ overlapRuleStatus: e.target.value as OverlapRuleStatus })}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500 cursor-pointer"
              >
                <option value="pending">Pending</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </select>
              <p className="text-[9px] text-slate-400 leading-snug">
                Approval records the rule only; the software never auto-subtracts overlap.
              </p>
            </label>
          </div>
        </div>
      </div>

      <details className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
        <summary className="cursor-pointer text-xs font-bold text-slate-700 flex items-center gap-2">
          <AlertTriangle size={14} className="text-indigo-500" />
          Influence-area geometry &amp; overlap check (optional)
        </summary>
        <div className="mt-3 space-y-3">
          <p className="text-[10px] text-slate-500 leading-relaxed">
            Attach a WGS 84 GeoJSON Polygon to a structure to auto-check geometric overlap between influence
            areas. Detected overlaps are flagged for review; volumes are never auto-adjusted because the
            attribution rule requires hydrogeological validation.
          </p>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
            <CrsProvenanceEditor
              label="Project coordinate provenance"
              value={project.crsProvenance}
              onChange={(crsProvenance) => updateProject((prev) => ({ ...prev, crsProvenance }))}
            />
          </div>

          {summary.structuresWithGeometry > 0 && (
            <div className="space-y-1">
              {summary.geometry
                .filter((item) => item.areaM2 !== null)
                .map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="flex items-center gap-1.5 text-slate-600 truncate">
                      <span className="w-2 h-2 rounded-full bg-indigo-400 shrink-0" />
                      {item.name}
                    </span>
                    <span className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-slate-500">{formatArea(item.areaM2)}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveGeometry(item.id)}
                        className="text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                        aria-label={`Remove influence area for ${item.name}`}
                      >
                        <Trash2 size={12} />
                      </button>
                    </span>
                  </div>
                ))}
            </div>
          )}

          {summary.structuresWithGeometry > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px]">
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2">
                <span className="block uppercase tracking-wider text-slate-400 font-bold">Mapped structures</span>
                <span className="font-mono text-slate-700">{summary.structuresWithGeometry} / {project.structures.length}</span>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2">
                <span className="block uppercase tracking-wider text-slate-400 font-bold">Mapped area (sum)</span>
                <span className="font-mono text-slate-700">{formatArea(summary.combinedMappedAreaM2)}</span>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2">
                <span className="block uppercase tracking-wider text-slate-400 font-bold">Unmapped</span>
                <span className="font-mono text-slate-700">{summary.unmappedStructures}</span>
              </div>
              <div className={`rounded-lg border px-2.5 py-2 ${summary.overlapDetected ? 'border-red-200 bg-red-50' : 'border-slate-200 bg-slate-50'}`}>
                <span className="block uppercase tracking-wider text-slate-400 font-bold">Overlap (pairwise)</span>
                <span className={`font-mono ${summary.overlapDetected ? 'text-red-700' : 'text-slate-700'}`}>
                  {summary.overlapDetected ? formatArea(summary.overlappingAreaM2) : 'none detected'}
                </span>
              </div>
            </div>
          )}

          {summary.overlapDetected && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-2 text-[10px] text-red-700 space-y-0.5">
              <span className="font-bold flex items-center gap-1.5">
                <AlertTriangle size={12} />
                Geometric overlap detected
              </span>
              {summary.overlaps.map((overlap) => (
                <p key={`${overlap.structureAId}-${overlap.structureBId}`}>
                  {overlap.structureAName} ↔ {overlap.structureBName}: {formatArea(overlap.overlapAreaM2)} overlap
                </p>
              ))}
              {project.review?.overlapRuleStatus !== 'approved' && (
                <p className="pt-1 border-t border-red-200 font-semibold">
                  No approved overlap rule is recorded. Reported volumes remain unadjusted and provisional.
                </p>
              )}
            </div>
          )}

          {project.structures.length === 0 ? (
            <p className="text-[10px] text-slate-400">Add a structure before attaching an influence area.</p>
          ) : (
            <>
              <select
                value={geometryStructureId}
                onChange={(e) => {
                  setGeometryStructureId(e.target.value);
                  setGeometryError(null);
                }}
                className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500 cursor-pointer"
              >
                <option value="">Select structure…</option>
                {project.structures.map((structure) => (
                  <option key={structure.id} value={structure.id}>
                    {structure.name}
                    {structure.influencePolygon ? ' (replace area)' : ''}
                  </option>
                ))}
              </select>
              <textarea
                value={geometryText}
                onChange={(e) => {
                  setGeometryText(e.target.value);
                  setGeometryError(null);
                }}
                placeholder='{"type":"Polygon","coordinates":[[[77.10,28.50],[77.11,28.50],[77.11,28.51],[77.10,28.51],[77.10,28.50]]]}'
                className="w-full h-24 px-2.5 py-2 text-[10px] font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500 resize-y"
              />
              {geometryError && <p className="text-[10px] text-red-600">{geometryError}</p>}
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleAttachGeometry}
                  disabled={!geometryStructureId || !geometryText.trim()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  Attach / replace area
                </button>
              </div>
            </>
          )}
        </div>
      </details>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="bg-brand-navy text-white rounded-2xl p-4 sm:col-span-2 xl:col-span-1">
          <span className="text-[10px] font-bold uppercase tracking-widest text-sky-200/70">
            Total project indicative storage change
          </span>
          <div className="flex items-baseline gap-1.5 mt-1">
            <span className="text-3xl font-extrabold font-mono text-emerald-400">
              {formatNumber(summary.totalRecharge, 2)}
            </span>
            <span className="text-sm font-bold text-slate-300 font-mono">m³</span>
          </div>
          <div className="mt-2 space-y-0.5 text-[10px] text-slate-400 font-mono">
            <div>≈ {formatNumber(summary.litres, 0)} litres</div>
            <div>≈ {formatNumber(summary.millionLitres, 4)} ML</div>
          </div>
          <span className={`mt-2 inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${badgeClasses}`}>
            {badgeTone === 'emerald' ? <CheckCircle2 size={9} /> : <AlertTriangle size={9} />}
            {badgeLabel}
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Structures
          </span>
          <div className="flex items-baseline gap-1.5 mt-1">
            <span className="text-3xl font-extrabold font-mono text-slate-900">
              {summary.totalStructures.toLocaleString()}
            </span>
            <span className="text-xs text-slate-400 font-medium">units</span>
          </div>
          <p className="text-[10px] text-slate-400 mt-2">
            {summary.totalEntries} structure entr{summary.totalEntries === 1 ? 'y' : 'ies'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Categories in use
          </span>
          <div className="flex items-baseline gap-1.5 mt-1">
            <span className="text-3xl font-extrabold font-mono text-slate-900">
              {summary.categories.length}
            </span>
            <span className="text-xs text-slate-400 font-medium">/ {STRUCTURE_CATEGORIES.length}</span>
          </div>
          <p className="text-[10px] text-slate-400 mt-2">Structure categories</p>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Largest contributor
          </span>

          {largest ? (
            <>
              <div className="flex items-center gap-1.5 mt-1">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: categoryColor(largest.structure.category) }}
                />
                <span className="text-sm font-bold text-slate-900 truncate">{largest.structure.name}</span>
              </div>
              <p className="text-[10px] text-slate-500 mt-1 font-mono">
                {formatNumber(largest.total, 2)} m³ · {formatNumber(largest.percent, 1)}%
              </p>
            </>
          ) : (
            <p className="text-xs text-slate-400 mt-2">No structures yet</p>
          )}
        </div>
      </div>

      {summary.warnings.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] text-amber-800 space-y-1">
          <span className="font-bold flex items-center gap-1.5">
            <AlertTriangle size={13} />
            Aggregation checks
          </span>
          {summary.warnings.map((warning) => (
            <p key={warning}>{warning}</p>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8 space-y-5">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100">
              <h3 className="font-display font-bold text-slate-800 text-sm flex items-center gap-2">
                <Plus size={16} className="text-indigo-600" />
                Add a structure entry
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 mt-3">
                <div className="sm:col-span-4">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as StructureCategoryId)}
                    className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                  >
                    {STRUCTURE_CATEGORIES.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Structure name
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Recharge shaft A"
                    className="w-full px-2.5 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Count
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={count}
                    onChange={(e) => setCount(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    m³ / structure (indicative)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={recharge}
                    onChange={(e) => setRecharge(e.target.value)}
                    placeholder="120"
                    className="w-full px-2.5 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-500"
                  />
                </div>
                <div className="sm:col-span-12 flex justify-end">
                  <button
                    type="button"
                    onClick={handleAddStructure}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 transition-colors cursor-pointer"
                  >
                    <Plus size={14} /> Add structure
                  </button>
                </div>
              </div>
            </div>

            {project.structures.length === 0 ? (
              <div className="px-5 py-12 text-center text-slate-400">
                <Boxes size={32} className="mx-auto text-slate-300 mb-2" />
                <p className="text-sm font-medium text-slate-500">No structures in this project yet.</p>
                <p className="text-xs mt-1">Add a structure above or import a spreadsheet to begin.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-400">
                    <tr>
                      <th className="text-left font-bold uppercase tracking-wider text-[10px] px-3 py-2 min-w-[150px]">
                        Structure
                      </th>
                      <th className="text-left font-bold uppercase tracking-wider text-[10px] px-3 py-2 min-w-[140px]">
                        Category
                      </th>
                      <th className="text-right font-bold uppercase tracking-wider text-[10px] px-3 py-2">Count</th>
                      <th className="text-right font-bold uppercase tracking-wider text-[10px] px-3 py-2 min-w-[130px]">
                        m³ / structure
                      </th>
                      <th className="text-right font-bold uppercase tracking-wider text-[10px] px-3 py-2 min-w-[110px]">
                        Total m³
                      </th>
                      <th className="text-right font-bold uppercase tracking-wider text-[10px] px-3 py-2 min-w-[90px]">
                        Share
                      </th>
                      <th className="px-2 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {summary.structures.map((item) => (
                      <tr key={item.structure.id} className="hover:bg-slate-50/60">
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: categoryColor(item.structure.category) }}
                            />
                            <input
                              type="text"
                              value={item.structure.name}
                              onChange={(e) => updateStructure(item.structure.id, { name: e.target.value })}
                              className="w-full px-1.5 py-1 text-xs font-medium bg-transparent border border-transparent hover:border-slate-200 focus:border-indigo-500 focus:bg-white rounded focus:outline-none"
                            />
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <select
                            value={item.structure.category}
                            onChange={(e) =>
                              updateStructure(item.structure.id, {
                                category: e.target.value as StructureCategoryId,
                              })
                            }
                            className="w-full px-1.5 py-1 text-xs bg-transparent border border-transparent hover:border-slate-200 focus:border-indigo-500 focus:bg-white rounded focus:outline-none cursor-pointer"
                          >
                            {STRUCTURE_CATEGORIES.map((option) => (
                              <option key={option.id} value={option.id}>
                                {option.shortName}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <input
                            type="number"
                            min="1"
                            step="1"
                            value={item.structure.count}
                            onChange={(e) =>
                              updateStructure(item.structure.id, {
                                count: Number(e.target.value) || 0,
                              })
                            }
                            onBlur={() =>
                              updateStructure(item.structure.id, {
                                count: Math.max(1, Math.round(item.structure.count || 1)),
                              })
                            }
                            className="w-16 px-1.5 py-1 text-xs font-mono text-right bg-transparent border border-transparent hover:border-slate-200 focus:border-indigo-500 focus:bg-white rounded focus:outline-none"
                          />
                        </td>
                        <td className="px-3 py-2 text-right">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={item.structure.rechargePerStructure}
                            onChange={(e) =>
                              updateStructure(item.structure.id, {
                                rechargePerStructure: Number(e.target.value) || 0,
                              })
                            }
                            onBlur={() =>
                              updateStructure(item.structure.id, {
                                rechargePerStructure: Math.max(0, item.structure.rechargePerStructure || 0),
                              })
                            }
                            className="w-24 px-1.5 py-1 text-xs font-mono text-right bg-transparent border border-transparent hover:border-slate-200 focus:border-indigo-500 focus:bg-white rounded focus:outline-none"
                          />
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-semibold text-slate-800">
                          {formatNumber(item.total, 2)}
                        </td>
                        <td className="px-3 py-2 text-right">
                          <span
                            className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold font-mono"
                            style={{
                              color: categoryColor(item.structure.category),
                              backgroundColor: `${categoryColor(item.structure.category)}1a`,
                            }}
                          >
                            {formatNumber(item.percent, 1)}%
                          </span>
                        </td>
                        <td className="px-2 py-2 text-center">
                          <button
                            type="button"
                            onClick={() => deleteStructure(item.structure.id)}
                            className="text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                            aria-label={`Remove ${item.structure.name}`}
                          >
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display font-bold text-slate-800 text-sm flex items-center gap-2">
                <BarChart3 size={16} className="text-indigo-600" />
                Structure comparison
              </h3>
              <span className="text-[10px] text-slate-400 font-sans">By indicative storage change (m³)</span>
            </div>
            {structureComparison.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">
                Add structures to compare their indicative storage-change contributions.
              </p>
            ) : (
              <div className="space-y-3">
                {structureComparison.map((item) => {
                  const width =
                    summary.maxStructureTotal > 0 ? (item.total / summary.maxStructureTotal) * 100 : 0;
                  return (
                    <div key={item.structure.id} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="flex items-center gap-1.5 font-medium text-slate-700 truncate">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: categoryColor(item.structure.category) }}
                          />
                          {item.structure.name}
                          <span className="text-[10px] text-slate-400 font-normal">
                            ×{item.structure.count}
                          </span>
                        </span>
                        <span className="font-mono text-slate-600 shrink-0">
                          {formatNumber(item.total, 2)} m³ · {formatNumber(item.percent, 1)}%
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${Math.max(width, item.total > 0 ? 1.5 : 0)}%`,
                            backgroundColor: categoryColor(item.structure.category),
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="xl:col-span-4 space-y-5 xl:sticky xl:top-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
            <h3 className="font-display font-bold text-slate-800 text-sm flex items-center gap-2 mb-4">
              <PieChart size={16} className="text-indigo-600" />
              Category contribution
            </h3>

            <div className="relative w-40 h-40 mx-auto">
              <div className="w-full h-full rounded-full" style={{ background: categoryStops }} />
              <div className="absolute inset-[14px] bg-white rounded-full flex flex-col items-center justify-center shadow-inner">
                <span className="text-[9px] font-bold uppercase tracking-widest text-slate-400">
                  Total
                </span>
                <span className="font-mono font-extrabold text-slate-900 text-lg leading-tight">
                  {formatNumber(summary.totalRecharge, 0)}
                </span>
                <span className="text-[10px] text-slate-400 font-mono">m³</span>
              </div>
            </div>

            {summary.categories.length === 0 ? (
              <p className="text-xs text-slate-400 text-center mt-4">No category data yet.</p>
            ) : (
              <div className="mt-4 space-y-1.5">
                {summary.categories.map((item) => (
                  <div key={item.category.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex items-center gap-1.5 text-slate-600 truncate">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.category.color }}
                      />
                      {item.category.name}
                    </span>
                    <span className="font-mono text-slate-500 shrink-0">
                      {formatNumber(item.percent, 1)}%
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs">
            <h3 className="font-display font-bold text-slate-800 text-sm flex items-center gap-2 mb-3">
              <Table2 size={16} className="text-indigo-600" />
              Indicative storage change by category
            </h3>
            {summary.categories.length === 0 ? (
              <p className="text-xs text-slate-400 py-3 text-center">No structures to summarise.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="text-slate-400">
                    <tr>
                      <th className="text-left font-bold uppercase tracking-wider text-[9px] py-1.5">Category</th>
                      <th className="text-right font-bold uppercase tracking-wider text-[9px] py-1.5">Units</th>
                      <th className="text-right font-bold uppercase tracking-wider text-[9px] py-1.5">Total m³</th>
                      <th className="text-right font-bold uppercase tracking-wider text-[9px] py-1.5">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {summary.categories.map((item) => (
                      <tr key={item.category.id}>
                        <td className="py-2 pr-2">
                          <div className="flex items-center gap-1.5 text-slate-700 font-medium">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: item.category.color }}
                            />
                            <span className="truncate">{item.category.shortName}</span>
                          </div>
                          <span className="text-[9px] text-slate-400 font-mono">
                            avg {formatNumber(item.averagePerStructure, 2)} m³/unit
                          </span>
                        </td>
                        <td className="py-2 text-right font-mono text-slate-600">{item.count}</td>
                        <td className="py-2 text-right font-mono font-semibold text-slate-800">
                          {formatNumber(item.total, 2)}
                        </td>
                        <td className="py-2 text-right font-mono text-slate-500">
                          {formatNumber(item.percent, 1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-slate-200">
                      <td className="pt-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">Total</td>
                      <td className="pt-2 text-right font-mono font-bold text-slate-800">
                        {summary.totalStructures}
                      </td>
                      <td className="pt-2 text-right font-mono font-bold text-emerald-600">
                        {formatNumber(summary.totalRecharge, 2)}
                      </td>
                      <td className="pt-2 text-right font-mono font-bold text-slate-800">100%</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-3">
            <h3 className="font-display font-bold text-slate-800 text-sm flex items-center gap-2">
              <FileSpreadsheet size={16} className="text-indigo-600" />
              Excel import &amp; export
            </h3>
            <p className="text-[10px] text-slate-400 leading-relaxed">
              Columns are auto-detected from names such as <code className="font-mono">Structure Name, Category, Count, Recharge per Structure (m³)</code>; extra columns are ignored. Here, the per-structure value is the calculator's indicative storage-change output.
              CSV, TSV and TXT files are also accepted.
            </p>
            <div className="flex flex-wrap gap-1.5">
              <label
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[10px] font-semibold rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer ${
                  busy ? 'opacity-50 pointer-events-none' : ''
                }`}
              >
                <Upload size={12} /> Import Excel / CSV
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleImport(file);
                    e.target.value = '';
                  }}
                />
              </label>
              <select
                value={exportFormat}
                onChange={(e) => setExportFormat(e.target.value as ExportFormat)}
                aria-label="Export format"
                className="px-2 py-1.5 text-[10px] font-semibold rounded-lg border border-slate-200 text-slate-600 bg-white focus:outline-none focus:border-indigo-500 cursor-pointer"
              >
                <option value="xlsx">Excel (.xlsx)</option>
                <option value="csv">CSV (.csv)</option>
                <option value="txt">Text (.txt)</option>
              </select>
              <button
                type="button"
                onClick={() => void handleTemplate()}
                disabled={busy}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[10px] font-semibold rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                <Download size={12} /> Template
              </button>
              <button
                type="button"
                onClick={() => void handleExport()}
                disabled={busy || project.structures.length === 0}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[10px] font-semibold rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <Download size={12} /> Export results
              </button>
            </div>
            <p className="text-[10px] text-slate-400">
              Project data is saved automatically in this browser.
            </p>
          </div>
        </div>
      </div>

      <RechargeBoreCapacity storageChangeM3={storageChangeM3} />
    </div>
  );
}
