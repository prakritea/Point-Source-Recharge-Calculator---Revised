import React, { useState } from 'react';
import { FlaskConical, Layers3, Sparkles } from 'lucide-react';
import AquiferVisualizer from './AquiferVisualizer';
import NumericalModelWorkspace from './NumericalModelWorkspace';

interface ModelLabWorkspaceProps {
  areaInfluenceM2: number | null;
}

type LabView = 'aquifer' | 'model';

export default function ModelLabWorkspace({ areaInfluenceM2 }: ModelLabWorkspaceProps) {
  const [view, setView] = useState<LabView>('aquifer');

  const tabs: { id: LabView; label: string; description: string; Icon: typeof Layers3 }[] = [
    {
      id: 'aquifer',
      label: 'Aquifer visualiser',
      description: '2D / 3D geological stack',
      Icon: Layers3,
    },
    {
      id: 'model',
      label: 'Numerical model',
      description: 'Local setup required',
      Icon: FlaskConical,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="border border-slate-200 bg-white p-5 border-l-2 border-l-brand-blue">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <span className="inline-flex items-center gap-1.5 text-brand-blue text-[10px] font-bold uppercase tracking-[0.14em]">
              <Sparkles size={11} />
              Advanced groundwater modelling · Local setup required
            </span>
            <h2 className="font-display font-bold text-slate-900 text-xl">Model Lab</h2>
            <p className="text-xs text-slate-500 leading-relaxed">
              Interpret a layered aquifer in 2D and 3D. The numerical MODFLOW lab requires a local Python bridge and a benchmark simulation; the hosted/public model API is not operational, so MODFLOW results are not available until local setup and benchmarking are completed.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center shrink-0">
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
              <span className="block font-mono font-bold text-violet-700 text-base">2</span>
              <span className="text-[9px] text-slate-500 uppercase tracking-wider font-semibold">Modules</span>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
              <span className="block font-mono font-bold text-sky-700 text-base">2D/3D</span>
              <span className="text-[9px] text-slate-500 uppercase tracking-wider font-semibold">Views</span>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
              <span className="block font-mono font-bold text-emerald-700 text-base">FloPy</span>
              <span className="text-[9px] text-slate-500 uppercase tracking-wider font-semibold">Bridge</span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        {tabs.map(({ id, label, description, Icon }) => {
          const active = view === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setView(id)}
              className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-all ${
                active
                  ? 'border-violet-300 bg-white shadow-sm ring-2 ring-violet-100'
                  : 'border-slate-200 bg-white/70 hover:border-slate-300 hover:bg-white'
              }`}
            >
              <span
                className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                  active ? 'bg-violet-600 text-white' : 'bg-slate-100 text-slate-500'
                }`}
              >
                <Icon size={17} />
              </span>
              <span className="min-w-0">
                <span className={`block text-xs font-bold ${active ? 'text-slate-900' : 'text-slate-600'}`}>{label}</span>
                <span className="block text-[10px] text-slate-400 truncate">{description}</span>
              </span>
            </button>
          );
        })}
      </div>

      {view === 'aquifer' ? (
        <AquiferVisualizer areaInfluenceM2={areaInfluenceM2} />
      ) : (
        <NumericalModelWorkspace />
      )}
    </div>
  );
}
