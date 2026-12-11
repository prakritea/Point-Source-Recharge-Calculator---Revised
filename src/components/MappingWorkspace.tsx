import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CircleDot,
  Compass,
  Database,
  Download,
  Droplets,
  FileUp,
  Hand,
  MapPin,
  Pentagon,
  Plus,
  Ruler,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import MapCanvas from './MapCanvas';
import CrsProvenanceEditor from './CrsProvenanceEditor';
import type {
  GeoPolygon,
  GroundwaterMeasurement,
  LatLng,
  MapTool,
  MeasurementSeason,
  MonitoringWell,
  RechargeSite,
} from '../types';
import {
  buildSiteGeoJson,
  computeSiteNetRise,
  createEmptySite,
  formatArea,
  formatAreaSecondary,
  formatCoord,
  isPointInPolygon,
  isValidLatLng,
  makePolygon,
  newId,
  polygonAreaM2,
  wellRise,
} from '../lib/geo';
import { parseGroundwaterCsv } from '../lib/csv';
import {
  apiConfigured,
  loadLocalSite,
  loadRemoteSite,
  saveLocalSite,
  saveRemoteSite,
} from '../lib/storage';
import { createProject, getMe, listProjects, login, logout, register, type AuthUser, type ProjectSummary } from '../lib/auth';

interface MappingWorkspaceProps {
  areaInfluenceM2: number | null;
  netRiseGwl: number;
  specificYield: number | null;
  apportionment: number;
  onAreaChange: (areaM2: number | null) => void;
  onNetRiseChange: (netRise: number) => void;
  onGenerateAssessment: () => void;
}

const TOOLS: { id: MapTool; label: string; icon: React.ReactNode; hint: string }[] = [
  { id: 'pan', label: 'Pan', icon: <Hand size={14} />, hint: 'Navigate the map' },
  { id: 'project', label: 'Structure', icon: <MapPin size={14} />, hint: 'Place recharge structure' },
  { id: 'polygon', label: 'Influence area', icon: <Pentagon size={14} />, hint: 'Draw area polygon' },
  { id: 'well', label: 'Monitoring well', icon: <Droplets size={14} />, hint: 'Add observation well' },
];

function formatNumber(value: number | null, decimals = 3): string {
  if (value === null || !isFinite(value)) return '—';
  return value.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'recharge-site'
  );
}

export default function MappingWorkspace({
  areaInfluenceM2,
  netRiseGwl,
  specificYield,
  apportionment,
  onAreaChange,
  onNetRiseChange,
  onGenerateAssessment,
}: MappingWorkspaceProps) {
  const [site, setSite] = useState<RechargeSite>(() => loadLocalSite() ?? createEmptySite());
  const [tool, setTool] = useState<MapTool>('pan');
  const [draftPoints, setDraftPoints] = useState<LatLng[]>([]);
  const [selectedWellId, setSelectedWellId] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState('Saved locally');
  const [dataMessage, setDataMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [projectId, setProjectId] = useState<string | null>(() => localStorage.getItem('gw-selected-project-id'));
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authName, setAuthName] = useState('');
  const [newProjectName, setNewProjectName] = useState('');
  const [coordLat, setCoordLat] = useState('');
  const [coordLng, setCoordLng] = useState('');
  const [coordError, setCoordError] = useState<string | null>(null);

  const onAreaChangeRef = useRef(onAreaChange);
  onAreaChangeRef.current = onAreaChange;

  const areaM2 = useMemo(() => polygonAreaM2(site.influencePolygon), [site.influencePolygon]);
  const effectiveArea = areaM2 ?? areaInfluenceM2;
  const netRiseResult = useMemo(() => computeSiteNetRise(site.wells), [site.wells]);
  const wellsInside = useMemo(
    () => site.wells.filter((well) => isPointInPolygon(well.location, site.influencePolygon)).length,
    [site.wells, site.influencePolygon]
  );
  const selectedWell = useMemo(
    () => site.wells.find((well) => well.id === selectedWellId) ?? null,
    [site.wells, selectedWellId]
  );

  useEffect(() => {
    if (areaM2 !== null) onAreaChangeRef.current(areaM2);
  }, [areaM2]);

  useEffect(() => {
    setCoordLat(site.structureLocation ? site.structureLocation.lat.toFixed(6) : '');
    setCoordLng(site.structureLocation ? site.structureLocation.lng.toFixed(6) : '');
  }, [site.structureLocation?.lat, site.structureLocation?.lng]);

  useEffect(() => {
    saveLocalSite(site);
    if (!apiConfigured) { setSyncStatus('Saved locally'); return; }
    if (!user || !projectId) { setSyncStatus(user ? 'Select a project to sync' : 'Sign in to sync'); return; }
    setSyncStatus('Saving…');
    const handle = window.setTimeout(async () => {
      const result = await saveRemoteSite(site, projectId);
      setSyncStatus(result.message);
    }, 800);
    return () => window.clearTimeout(handle);
  }, [site, user, projectId]);

  const updateSite = (updater: (prev: RechargeSite) => RechargeSite) => {
    setSite((prev) => ({ ...updater(prev), updatedAt: new Date().toISOString() }));
  };

  const setProjectLocation = (location: LatLng) => {
    updateSite((prev) => ({ ...prev, structureLocation: location }));
  };

  const handleMapClick = (latlng: LatLng) => {
    if (tool === 'polygon') {
      setDraftPoints((prev) => [...prev, latlng]);
      return;
    }
    if (tool === 'project') {
      setProjectLocation(latlng);
      setTool('pan');
      return;
    }
    if (tool === 'well') {
      const well: MonitoringWell = {
        id: newId(),
        name: `Monitoring Well ${site.wells.length + 1}`,
        location: latlng,
        measurements: [],
      };
      updateSite((prev) => ({ ...prev, wells: [...prev.wells, well] }));
      setSelectedWellId(well.id);
      setTool('pan');
    }
  };

  const finishPolygon = () => {
    if (draftPoints.length < 3) return;
    const polygon = makePolygon(draftPoints);
    if (!polygon) return;
    updateSite((prev) => ({ ...prev, influencePolygon: polygon }));
    setDraftPoints([]);
    setTool('pan');
    setDataMessage({ tone: 'ok', text: 'Influence area polygon saved and area applied to the calculator.' });
  };

  const clearPolygon = () => {
    updateSite((prev) => ({ ...prev, influencePolygon: null }));
    onAreaChangeRef.current(null);
    setDraftPoints([]);
    setDataMessage(null);
  };

  const applyCoordinates = () => {
    const lat = Number(coordLat);
    const lng = Number(coordLng);
    if (!isFinite(lat) || lat < -90 || lat > 90 || !isFinite(lng) || lng < -180 || lng > 180) {
      setCoordError('Enter a valid latitude (-90 to 90) and longitude (-180 to 180).');
      return;
    }
    setCoordError(null);
    setProjectLocation({ lat, lng });
  };

  const updateWell = (wellId: string, patch: Partial<MonitoringWell>) => {
    updateSite((prev) => ({
      ...prev,
      wells: prev.wells.map((well) => (well.id === wellId ? { ...well, ...patch } : well)),
    }));
  };

  const deleteWell = (wellId: string) => {
    updateSite((prev) => ({ ...prev, wells: prev.wells.filter((well) => well.id !== wellId) }));
    setSelectedWellId((current) => (current === wellId ? null : current));
  };

  const addMeasurement = (wellId: string) => {
    const measurement: GroundwaterMeasurement = {
      id: newId(),
      date: today(),
      waterLevel: 0,
      season: 'pre',
    };
    updateSite((prev) => ({
      ...prev,
      wells: prev.wells.map((well) =>
        well.id === wellId ? { ...well, measurements: [...well.measurements, measurement] } : well
      ),
    }));
  };

  const updateMeasurement = (
    wellId: string,
    measurementId: string,
    patch: Partial<GroundwaterMeasurement>
  ) => {
    updateSite((prev) => ({
      ...prev,
      wells: prev.wells.map((well) =>
        well.id === wellId
          ? {
              ...well,
              measurements: well.measurements.map((measurement) =>
                measurement.id === measurementId ? { ...measurement, ...patch } : measurement
              ),
            }
          : well
      ),
    }));
  };

  const deleteMeasurement = (wellId: string, measurementId: string) => {
    updateSite((prev) => ({
      ...prev,
      wells: prev.wells.map((well) =>
        well.id === wellId
          ? { ...well, measurements: well.measurements.filter((m) => m.id !== measurementId) }
          : well
      ),
    }));
  };

  const handleCsvFile = async (file: File) => {
    try {
      const text = await file.text();
      const { rows, errors } = parseGroundwaterCsv(text);
      if (rows.length > 0) {
        updateSite((prev) => {
          const wells = prev.wells.map((well) => ({
            ...well,
            measurements: [...well.measurements],
          }));
          rows.forEach((row) => {
            let well = wells.find((w) => w.name.toLowerCase() === row.wellName.toLowerCase());
            if (!well) {
              well = {
                id: newId(),
                name: row.wellName,
                location: { lat: row.lat, lng: row.lng },
                measurements: [],
              };
              wells.push(well);
            }
            well.measurements.push({
              id: newId(),
              date: row.date,
              waterLevel: row.waterLevel,
              season: row.season,
            });
          });
          return { ...prev, wells };
        });
      }
      const parts = [`Imported ${rows.length} measurement row(s).`];
      if (errors.length > 0) parts.push(`${errors.length} row(s) skipped.`);
      setDataMessage({ tone: rows.length > 0 ? 'ok' : 'error', text: parts.join(' ') });
    } catch {
      setDataMessage({ tone: 'error', text: 'Could not read the CSV file.' });
    }
  };

  const handleGeoJsonFile = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text());
      const features: any[] =
        parsed?.type === 'FeatureCollection'
          ? parsed.features ?? []
          : parsed?.type === 'Feature'
            ? [parsed]
            : [];
      if (features.length === 0) {
        setDataMessage({ tone: 'error', text: 'No GeoJSON features found in the file.' });
        return;
      }

      let polygon: GeoPolygon | null = null;
      let structureLocation: LatLng | null = null;
      const importedWells: MonitoringWell[] = [];

      features.forEach((feature) => {
        const geometry = feature?.geometry;
        const props = feature?.properties ?? {};
        if (geometry?.type === 'Polygon' && !polygon) {
          const candidate = geometry as GeoPolygon;
          if (polygonAreaM2(candidate) !== null) polygon = candidate;
        } else if (geometry?.type === 'Point') {
          const [lng, lat] = geometry.coordinates as [number, number];
          const location = { lat, lng };
          if (!isValidLatLng(location)) return;
          if (props.kind === 'monitoring-well') {
            importedWells.push({
              id: newId(),
              name: props.name ?? `Monitoring Well ${site.wells.length + importedWells.length + 1}`,
              location,
              depth: typeof props.depth === 'number' ? props.depth : undefined,
              measurements: Array.isArray(props.measurements)
                ? props.measurements.map((m: any) => ({
                    id: newId(),
                    date: m.date ?? today(),
                    waterLevel: Number(m.waterLevel),
                    season: (m.season ?? 'other') as MeasurementSeason,
                  }))
                : [],
            });
          } else {
            structureLocation = location;
          }
        }
      });

      updateSite((prev) => ({
        ...prev,
        influencePolygon: polygon ?? prev.influencePolygon,
        structureLocation: structureLocation ?? prev.structureLocation,
        wells: [...prev.wells, ...importedWells],
      }));
      setDataMessage({
        tone: 'ok',
        text: `Imported GeoJSON: ${polygon ? 'polygon ' : ''}${structureLocation ? 'structure ' : ''}${importedWells.length} well(s).`,
      });
    } catch {
      setDataMessage({ tone: 'error', text: 'Could not parse the GeoJSON file.' });
    }
  };

  const handleExportGeoJson = () => {
    const blob = new Blob([JSON.stringify(buildSiteGeoJson(site), null, 2)], {
      type: 'application/geo+json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${slugify(site.name)}.geojson`;
    anchor.click();
    URL.revokeObjectURL(url);
    setDataMessage({ tone: 'ok', text: 'GeoJSON exported.' });
  };

  const handleAuth = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const nextUser = authMode === 'login'
        ? await login(authEmail, authPassword)
        : await register({ email: authEmail, password: authPassword, displayName: authName || authEmail });
      setUser(nextUser);
      const ps = await listProjects();
      setProjects(ps);
      const selected = ps[0]?.id ?? null;
      setProjectId(selected);
      if (selected) localStorage.setItem('gw-selected-project-id', selected);
      else localStorage.removeItem('gw-selected-project-id');
      setAuthPassword('');
      setDataMessage({ tone: 'ok', text: authMode === 'login' ? 'Signed in.' : 'Account created and signed in.' });
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Authentication failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    try { await logout(); } catch { /* ignore */ }
    setUser(null);
    setProjects([]);
    setProjectId(null);
    localStorage.removeItem('gw-selected-project-id');
    setSyncStatus('Signed out — local only');
  };

  const handleCreateProject = async () => {
    if (!newProjectName.trim()) return;
    try {
      const project = await createProject(newProjectName.trim());
      const ps = await listProjects();
      setProjects(ps);
      setProjectId(project.id);
      localStorage.setItem('gw-selected-project-id', project.id);
      setNewProjectName('');
      setDataMessage({ tone: 'ok', text: `Project "${project.name}" created.` });
    } catch (error) {
      setDataMessage({ tone: 'error', text: error instanceof Error ? error.message : 'Could not create project.' });
    }
  };

  const handleLoadRemote = async () => {
    if (!projectId) { setDataMessage({ tone: 'error', text: 'Select a project first.' }); return; }
    const remote = await loadRemoteSite(projectId);
    if (!remote) { setDataMessage({ tone: 'error', text: 'No saved site found for this project, or access is unavailable.' }); return; }
    setSite(remote);
    setDataMessage({ tone: 'ok', text: 'Loaded project site from the server database.' });
  };

  const appliedRise = netRiseGwl || 0;
  const assessmentRise = netRiseResult.netRise ?? appliedRise;
  const apportionedRise = (assessmentRise * apportionment) / 100;
  const previewRecharge =
    specificYield !== null && effectiveArea !== null && specificYield > 0
      ? specificYield * apportionedRise * effectiveArea
      : null;

  const handleGenerateAssessment = () => {
    if (netRiseResult.netRise !== null) {
      onNetRiseChange(Number(netRiseResult.netRise.toFixed(3)));
    }
    if (effectiveArea !== null) onAreaChange(effectiveArea);
    onGenerateAssessment();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="font-display font-bold text-slate-900 text-xl sm:text-2xl flex items-center gap-2">
            <MapPin size={22} className="text-sky-600" />
            Interactive Groundwater Mapping
          </h2>
          <p className="text-sm text-slate-500 max-w-2xl">
            Locate the recharge structure, draw the influence area, and import monitoring well
            readings. The polygon area is computed with Turf.js and applied to the recharge model.
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
          <Database size={13} className={apiConfigured ? 'text-emerald-600' : 'text-slate-400'} />
          <span>{syncStatus}</span>
        </div>
      </div>


      {apiConfigured && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-800">Project access</h3>
              <p className="text-[11px] text-slate-500">Server sync is project-scoped and requires sign-in. Browser local storage is not a backup.</p>
            </div>
            {user && <button onClick={handleLogout} className="text-xs text-slate-500 hover:text-slate-800">Sign out</button>}
          </div>
          {!user ? (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-2 items-end">
              <label className="text-xs text-slate-600">Email<input className="mt-1 w-full border rounded px-2 py-1.5" value={authEmail} onChange={e=>setAuthEmail(e.target.value)} /></label>
              {authMode==='register' && <label className="text-xs text-slate-600">Name<input className="mt-1 w-full border rounded px-2 py-1.5" value={authName} onChange={e=>setAuthName(e.target.value)} /></label>}
              <label className="text-xs text-slate-600">Password<input type="password" className="mt-1 w-full border rounded px-2 py-1.5" value={authPassword} onChange={e=>setAuthPassword(e.target.value)} /></label>
              <div className="flex gap-2">
                <button disabled={authBusy} onClick={handleAuth} className="px-3 py-1.5 rounded bg-sky-700 text-white text-xs font-semibold disabled:opacity-50">{authBusy?'Please wait…':(authMode==='login'?'Sign in':'Create account')}</button>
                <button onClick={()=>setAuthMode(authMode==='login'?'register':'login')} className="px-3 py-1.5 rounded border text-xs">{authMode==='login'?'Register':'Use sign in'}</button>
              </div>
              {authError && <div className="md:col-span-4 text-xs text-red-600">{authError}</div>}
              <div className="md:col-span-4 text-[11px] text-amber-700">First registered account becomes admin when the database has no users.</div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-2 items-end">
              <div className="text-xs text-slate-600">Signed in as <span className="font-semibold text-slate-800">{user.displayName}</span> <span className="text-slate-400">({user.role})</span></div>
              <label className="text-xs text-slate-600">Project<select className="mt-1 w-full border rounded px-2 py-1.5" value={projectId ?? ''} onChange={e=>{const v=e.target.value||null; setProjectId(v); if(v) localStorage.setItem('gw-selected-project-id',v); else localStorage.removeItem('gw-selected-project-id');}}>
                <option value="">Select project…</option>
                {projects.map(p=><option key={p.id} value={p.id}>{p.name} ({p.role})</option>)}
              </select></label>
              <label className="text-xs text-slate-600">New project<input className="mt-1 w-full border rounded px-2 py-1.5" value={newProjectName} onChange={e=>setNewProjectName(e.target.value)} placeholder="Project name" /></label>
              <div className="flex gap-2"><button onClick={handleCreateProject} className="px-3 py-1.5 rounded border text-xs">Create project</button><button onClick={handleLoadRemote} className="px-3 py-1.5 rounded border text-xs">Load server copy</button></div>
            </div>
          )}
        </div>
      )}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* MAP COLUMN */}
        <div className="xl:col-span-8 space-y-3">
          <div className="bg-white border border-slate-200 rounded-2xl p-2.5 shadow-sm space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {TOOLS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  title={item.hint}
                  onClick={() => {
                    setTool(item.id);
                    if (item.id !== 'polygon') setDraftPoints([]);
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer border ${
                    tool === item.id
                      ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-sky-50 hover:text-sky-700'
                  }`}
                >
                  {item.icon}
                  {item.label}
                </button>
              ))}
              <div className="ml-auto flex items-center gap-1.5">
                {tool === 'polygon' || draftPoints.length > 0 ? (
                  <>
                    <span className="text-[10px] font-mono text-slate-400 px-1">
                      {draftPoints.length} pts
                    </span>
                    <button
                      type="button"
                      onClick={() => setDraftPoints((prev) => prev.slice(0, -1))}
                      disabled={draftPoints.length === 0}
                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <Undo2 size={13} /> Undo
                    </button>
                    <button
                      type="button"
                      onClick={finishPolygon}
                      disabled={draftPoints.length < 3}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <Check size={13} /> Finish
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDraftPoints([]);
                        setTool('pan');
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold border border-slate-200 text-slate-500 hover:bg-slate-50 cursor-pointer"
                    >
                      <X size={13} /> Cancel
                    </button>
                  </>
                ) : null}
              </div>
            </div>

            <div className="h-[440px] sm:h-[560px] w-full rounded-2xl overflow-hidden border border-slate-100">
              <MapCanvas
                site={site}
                tool={tool}
                draftPoints={draftPoints}
                selectedWellId={selectedWellId}
                onMapClick={handleMapClick}
                onSelectWell={(id) => {
                  setSelectedWellId(id);
                  setTool('pan');
                }}
                onProjectMove={(latlng) => setProjectLocation(latlng)}
              />
            </div>
          </div>

          {dataMessage && (
            <div
              className={`flex items-start justify-between gap-3 rounded-xl border px-3 py-2 text-xs font-medium ${
                dataMessage.tone === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              <span className="flex items-start gap-1.5">
                {dataMessage.tone === 'ok' ? (
                  <CheckCircle2 size={14} className="mt-0.5 shrink-0" />
                ) : (
                  <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                )}
                {dataMessage.text}
              </span>
              <button
                type="button"
                onClick={() => setDataMessage(null)}
                className="opacity-60 hover:opacity-100 cursor-pointer"
                aria-label="Dismiss message"
              >
                <X size={14} />
              </button>
            </div>
          )}
        </div>

        {/* SIDE PANELS */}
        <div className="xl:col-span-4 space-y-4">
          {/* Site + area */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="site-name" className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                Site / Project name
              </label>
              <input
                id="site-name"
                type="text"
                value={site.name}
                onChange={(e) => updateSite((prev) => ({ ...prev, name: e.target.value }))}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100"
              />
            </div>

            <div className="rounded-xl bg-sky-50/60 border border-sky-100 p-3 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-widest text-sky-700 flex items-center gap-1">
                  <Ruler size={11} /> Influence area
                </span>
                <span className="text-[9px] font-bold uppercase tracking-wider bg-sky-100 text-sky-700 px-1.5 py-0.5 rounded">
                  {areaM2 !== null ? 'Auto from map' : 'Manual input'}
                </span>
              </div>
              <div className="font-mono text-2xl font-bold text-sky-900">{formatArea(areaM2)}</div>
              <div className="font-mono text-[11px] text-sky-700/80">{formatAreaSecondary(areaM2)}</div>
              {site.wells.length > 0 && (
                <div className="text-[10px] font-medium text-slate-500">
                  {wellsInside} of {site.wells.length} well(s) inside the influence area
                </div>
              )}
              <p className="text-[10px] text-slate-500 leading-relaxed pt-0.5">
                Turf.js geodesic area is applied to the calculator automatically when a polygon is
                finished.
              </p>
              {site.influencePolygon && (
                <button
                  type="button"
                  onClick={clearPolygon}
                  className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-red-600 hover:text-red-700 cursor-pointer"
                >
                  <Trash2 size={11} /> Clear polygon
                </button>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Structure coordinates
                </span>
                <button
                  type="button"
                  onClick={() => setTool('project')}
                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-sky-600 hover:text-sky-700 cursor-pointer"
                >
                  <MapPin size={11} /> Pick on map
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="coord-lat" className="block text-[10px] text-slate-400 mb-0.5">
                    Latitude
                  </label>
                  <input
                    id="coord-lat"
                    type="number"
                    step="any"
                    value={coordLat}
                    onChange={(e) => setCoordLat(e.target.value)}
                    placeholder="e.g. 23.2599"
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-sky-500"
                  />
                </div>
                <div>
                  <label htmlFor="coord-lng" className="block text-[10px] text-slate-400 mb-0.5">
                    Longitude
                  </label>
                  <input
                    id="coord-lng"
                    type="number"
                    step="any"
                    value={coordLng}
                    onChange={(e) => setCoordLng(e.target.value)}
                    placeholder="e.g. 77.4126"
                    className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-sky-500"
                  />
                </div>
              </div>
              {coordError && (
                <p className="text-[10px] text-red-500 flex items-center gap-1">
                  <AlertTriangle size={11} /> {coordError}
                </p>
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono text-slate-400">
                  {site.structureLocation
                    ? `${formatCoord(site.structureLocation.lat, 5)}, ${formatCoord(site.structureLocation.lng, 5)}`
                    : 'No location selected'}
                </span>
                <button
                  type="button"
                  onClick={applyCoordinates}
                  className="px-2.5 py-1 text-[10px] font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer"
                >
                  Apply
                </button>
              </div>
            </div>
          </div>

          {/* Assessment preview */}
          <div className="bg-brand-navy text-white rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-widest text-sky-300">
                Location assessment
              </span>
              {netRiseResult.netRise !== null && (
                <span className="text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full font-semibold">
                  Measured GWL rise
                </span>
              )}
            </div>
            <div className="space-y-1.5 text-xs">
              <div className="flex items-center justify-between text-slate-300">
                <span>Area of influence</span>
                <span className="font-mono text-slate-100">{formatArea(effectiveArea)}</span>
              </div>
              <div className="flex items-center justify-between text-slate-300">
                <span>Net GWL rise (calculator)</span>
                <span className="font-mono text-slate-100">{formatNumber(appliedRise, 2)} m</span>
              </div>
              <div className="flex items-center justify-between text-slate-300">
                <span>Measured water-level change</span>
                <span className="font-mono text-emerald-300">
                  {netRiseResult.netRise !== null
                    ? `${netRiseResult.netRise > 0 ? '+' : ''}${formatNumber(netRiseResult.netRise, 2)} m`
                    : 'No paired readings'}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-300">
                <span>Specific yield</span>
                <span className="font-mono text-slate-100">{formatNumber(specificYield, 4)}</span>
              </div>
              <div className="h-px bg-white/10 my-1" />
              <div className="flex items-end justify-between">
                <span className="text-slate-300">Indicative storage change (Q)</span>
                <span className="font-mono text-emerald-400 font-bold text-lg">
                  {formatNumber(previewRecharge, 2)} m³
                </span>
              </div>
              <p className="text-[10px] text-amber-200/90">Indicative only. Not measured recharge / not structure attribution.</p>
            </div>
            <button
              type="button"
              onClick={handleGenerateAssessment}
              className="w-full inline-flex items-center justify-center gap-1.5 bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-bold py-2 rounded-xl transition-colors cursor-pointer"
            >
              <CheckCircle2 size={14} />
              Generate storage-change assessment
            </button>
            <p className="text-[10px] text-slate-400 leading-relaxed">
              {netRiseResult.netRise !== null
                ? 'Uses average rise from paired pre/post readings (screening only; attribution/confounders not assessed).'
                : 'Add pre- and post-monsoon readings to a well to derive a water-level change. No attribution is inferred.'}
            </p>
          </div>

          {/* Wells */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <Droplets size={14} className="text-sky-600" /> Monitoring wells
                <span className="text-[10px] font-mono text-slate-400">({site.wells.length})</span>
              </h3>
              <button
                type="button"
                onClick={() => setTool('well')}
                className="inline-flex items-center gap-1 text-[10px] font-semibold text-sky-600 hover:text-sky-700 cursor-pointer"
              >
                <Plus size={12} /> Add on map
              </button>
            </div>

            {site.wells.length === 0 && (
              <p className="text-[11px] text-slate-400 leading-relaxed">
                No wells yet. Choose “Monitoring well”, then click the map to place observation
                points.
              </p>
            )}

            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
              {site.wells.map((well) => {
                const rise = wellRise(well);
                const isActive = well.id === selectedWellId;
                const inside = isPointInPolygon(well.location, site.influencePolygon);
                return (
                  <button
                    key={well.id}
                    type="button"
                    onClick={() => setSelectedWellId(well.id)}
                    className={`w-full text-left rounded-lg border px-2.5 py-2 transition-colors cursor-pointer ${
                      isActive
                        ? 'border-sky-300 bg-sky-50'
                        : 'border-slate-100 hover:border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700 truncate flex items-center gap-1.5">
                        <CircleDot
                          size={11}
                          className={
                            rise === null ? 'text-slate-400' : rise > 0 ? 'text-emerald-500' : 'text-red-500'
                          }
                        />
                        {well.name}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500 shrink-0">
                        {rise === null ? '—' : `${rise > 0 ? '+' : ''}${rise.toFixed(2)} m`}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400 font-mono mt-0.5 flex items-center gap-1.5">
                      <span>
                        {well.measurements.length} reading(s) · {formatCoord(well.location.lat, 4)},{' '}
                        {formatCoord(well.location.lng, 4)}
                      </span>
                      {inside && (
                        <span className="font-sans font-semibold text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded-full">
                          In area
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {selectedWell && (
              <div className="border-t border-slate-100 pt-3 space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <div className="col-span-2">
                    <label className="block text-[10px] text-slate-400 mb-0.5">Well name</label>
                    <input
                      type="text"
                      value={selectedWell.name}
                      onChange={(e) => updateWell(selectedWell.id, { name: e.target.value })}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-sky-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-0.5">Depth (m bgl)</label>
                    <input
                      type="number"
                      step="any"
                      value={selectedWell.depth ?? ''}
                      onChange={(e) =>
                        updateWell(selectedWell.id, {
                          depth: e.target.value === '' ? undefined : Number(e.target.value),
                        })
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-sky-500"
                    />
                  </div>
                  <div className="flex items-end">
                    <button
                      type="button"
                      onClick={() => deleteWell(selectedWell.id)}
                      className="inline-flex items-center gap-1 px-2 py-1.5 text-[10px] font-semibold text-red-600 hover:text-red-700 border border-red-200 rounded-lg hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 size={11} /> Delete well
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                      Groundwater measurements (m bgl)
                    </span>
                    <button
                      type="button"
                      onClick={() => addMeasurement(selectedWell.id)}
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-sky-600 hover:text-sky-700 cursor-pointer"
                    >
                      <Plus size={11} /> Add reading
                    </button>
                  </div>
                  {selectedWell.measurements.length === 0 && (
                    <p className="text-[10px] text-slate-400">
                      Add a pre-monsoon and post-monsoon reading to compute net rise.
                    </p>
                  )}
                  {selectedWell.measurements.map((measurement) => (
                    <div key={measurement.id} className="grid grid-cols-12 gap-1 items-center">
                      <input
                        type="date"
                        value={measurement.date}
                        onChange={(e) =>
                          updateMeasurement(selectedWell.id, measurement.id, { date: e.target.value })
                        }
                        className="col-span-4 px-1.5 py-1 text-[10px] border border-slate-200 rounded-md focus:outline-none focus:border-sky-500"
                      />
                      <select
                        value={measurement.season}
                        onChange={(e) =>
                          updateMeasurement(selectedWell.id, measurement.id, {
                            season: e.target.value as MeasurementSeason,
                          })
                        }
                        className="col-span-3 px-1 py-1 text-[10px] border border-slate-200 rounded-md bg-white focus:outline-none focus:border-sky-500"
                      >
                        <option value="pre">Pre</option>
                        <option value="post">Post</option>
                        <option value="other">Other</option>
                      </select>
                      <input
                        type="number"
                        step="any"
                        value={measurement.waterLevel}
                        onChange={(e) =>
                          updateMeasurement(selectedWell.id, measurement.id, {
                            waterLevel: Number(e.target.value),
                          })
                        }
                        className="col-span-3 px-1.5 py-1 text-[10px] font-mono border border-slate-200 rounded-md focus:outline-none focus:border-sky-500"
                      />
                      <button
                        type="button"
                        onClick={() => deleteMeasurement(selectedWell.id, measurement.id)}
                        className="col-span-2 flex justify-center text-slate-400 hover:text-red-500 cursor-pointer"
                        aria-label="Delete reading"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Coordinate reference provenance */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
              <Compass size={14} className="text-sky-600" /> Coordinate reference system
            </h3>
            <CrsProvenanceEditor
              value={site.crsProvenance}
              onChange={(crsProvenance) => updateSite((prev) => ({ ...prev, crsProvenance }))}
            />
          </div>

          {/* Data import / export */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
              <FileUp size={14} className="text-sky-600" /> Data exchange
            </h3>
            <p className="text-[10px] text-slate-400 leading-relaxed">
              CSV columns: <code className="font-mono">well_name, latitude, longitude, date, water_level, season</code>.
              Season defaults from the date when omitted.
            </p>
            <div className="flex flex-wrap gap-1.5">
              <label className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[10px] font-semibold rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer">
                <Upload size={12} /> Import CSV
                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleCsvFile(file);
                    e.target.value = '';
                  }}
                />
              </label>
              <label className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[10px] font-semibold rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer">
                <Upload size={12} /> Import GeoJSON
                <input
                  type="file"
                  accept=".geojson,.json,application/geo+json,application/json"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleGeoJsonFile(file);
                    e.target.value = '';
                  }}
                />
              </label>
              <button
                type="button"
                onClick={handleExportGeoJson}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[10px] font-semibold rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                <Download size={12} /> Export GeoJSON
              </button>
              {apiConfigured && (
                <button
                  type="button"
                  onClick={() => void handleLoadRemote()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[10px] font-semibold rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  <Database size={12} /> Load from PostGIS
                </button>
              )}
            </div>
            <p className="text-[10px] text-slate-400">
              Site data is cached in this browser and optionally synced to PostGIS when{' '}
              <code className="font-mono">VITE_API_URL</code> is configured.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
