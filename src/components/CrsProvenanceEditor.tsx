import { AlertTriangle, CheckCircle2, Plus, Trash2 } from 'lucide-react';
import type { CrsProvenance } from '../types';
import {
  GEO_CRS_NAME,
  GEO_CRS_NOTE,
  createEmptyCrsProvenance,
  crsProvenanceWarnings,
} from '../lib/geo';

interface CrsProvenanceEditorProps {
  value?: CrsProvenance | null;
  onChange: (next: CrsProvenance | null) => void;
  label?: string;
}

const inputClass =
  'w-full px-2 py-1.5 text-[11px] bg-white border border-slate-200 rounded-md focus:outline-none focus:border-sky-500';
const labelClass = 'block text-[9px] font-bold uppercase tracking-wider text-slate-400 mb-0.5';

export default function CrsProvenanceEditor({ value, onChange, label = 'CRS provenance' }: CrsProvenanceEditorProps) {
  const warnings = crsProvenanceWarnings(value);
  const complete = warnings.length === 0;

  const patch = (next: Partial<CrsProvenance>) => {
    onChange({ ...(value ?? createEmptyCrsProvenance()), ...next });
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-600">{label}</span>
          <p className="text-[9px] text-slate-400 leading-relaxed mt-0.5">
            App computation CRS: <code className="font-mono">{GEO_CRS_NAME}</code>. {GEO_CRS_NOTE}
          </p>
        </div>
        {value ? (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="shrink-0 inline-flex items-center gap-1 px-2 py-1 text-[9px] font-semibold rounded-md border border-slate-200 text-slate-500 hover:text-red-600 hover:border-red-200 cursor-pointer"
          >
            <Trash2 size={10} /> Clear
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onChange(createEmptyCrsProvenance())}
            className="shrink-0 inline-flex items-center gap-1 px-2 py-1 text-[9px] font-bold rounded-md bg-sky-600 text-white hover:bg-sky-700 cursor-pointer"
          >
            <Plus size={10} /> Add
          </button>
        )}
      </div>

      {!value ? (
        <p className="text-[10px] text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2 py-1.5">
          No CRS provenance recorded. Coordinates are not validated, and no CRS is inferred from coordinate values.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <label>
              <span className={labelClass}>CRS name</span>
              <input
                className={inputClass}
                value={value.declaredCrsName}
                onChange={(e) => patch({ declaredCrsName: e.target.value })}
                placeholder="e.g. WGS 84"
              />
            </label>
            <label>
              <span className={labelClass}>EPSG code</span>
              <input
                className={inputClass}
                value={value.epsgCode}
                onChange={(e) => patch({ epsgCode: e.target.value })}
                placeholder="e.g. 4326"
              />
            </label>
            <label>
              <span className={labelClass}>Coordinate units</span>
              <input
                className={inputClass}
                value={value.coordinateUnits}
                onChange={(e) => patch({ coordinateUnits: e.target.value })}
                placeholder="e.g. decimal degrees / metres"
              />
            </label>
            <label>
              <span className={labelClass}>Source</span>
              <input
                className={inputClass}
                value={value.source}
                onChange={(e) => patch({ source: e.target.value })}
                placeholder="e.g. DGPS survey export"
              />
            </label>
          </div>

          <label className="block">
            <span className={labelClass}>Transformation history</span>
            <input
              className={inputClass}
              value={value.transformationHistory}
              onChange={(e) => patch({ transformationHistory: e.target.value })}
              placeholder='Record "None" if no transformation was applied'
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label>
              <span className={labelClass}>Geometry validation</span>
              <select
                className={`${inputClass} cursor-pointer`}
                value={value.geometryValidationStatus}
                onChange={(e) =>
                  patch({ geometryValidationStatus: e.target.value as CrsProvenance['geometryValidationStatus'] })
                }
              >
                <option value="unvalidated">Unvalidated</option>
                <option value="validated">Validated</option>
                <option value="failed">Failed</option>
              </select>
            </label>
            <label>
              <span className={labelClass}>Approval</span>
              <select
                className={`${inputClass} cursor-pointer`}
                value={value.approvalStatus}
                onChange={(e) => patch({ approvalStatus: e.target.value as CrsProvenance['approvalStatus'] })}
              >
                <option value="pending">Pending</option>
                <option value="approved">Approved for project use</option>
                <option value="rejected">Rejected</option>
              </select>
            </label>
            <label>
              <span className={labelClass}>Reviewer</span>
              <input
                className={inputClass}
                value={value.reviewer}
                onChange={(e) => patch({ reviewer: e.target.value })}
                placeholder="Name / organisation"
              />
            </label>
            <label>
              <span className={labelClass}>Review date</span>
              <input
                type="date"
                className={inputClass}
                value={value.reviewDate}
                onChange={(e) => patch({ reviewDate: e.target.value })}
              />
            </label>
          </div>

          <label className="block">
            <span className={labelClass}>Notes</span>
            <input
              className={inputClass}
              value={value.notes ?? ''}
              onChange={(e) => patch({ notes: e.target.value })}
              placeholder="Optional"
            />
          </label>

          {complete ? (
            <p className="flex items-center gap-1.5 text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-2 py-1.5">
              <CheckCircle2 size={11} /> CRS provenance complete and approved for project use.
            </p>
          ) : (
            <div className="text-[10px] text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-2 py-1.5 space-y-0.5">
              <span className="font-bold flex items-center gap-1.5">
                <AlertTriangle size={11} /> CRS provenance incomplete
              </span>
              {warnings.map((warning) => (
                <p key={warning}>• {warning}</p>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
