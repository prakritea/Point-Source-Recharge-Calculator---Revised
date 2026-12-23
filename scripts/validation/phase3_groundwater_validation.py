#!/usr/bin/env python3
"""Reproducible Phase 3 groundwater validation (MODFLOW 6 + FloPy).

Runs: budget interpretation checks, analytical benchmarks (1D recharge, Thiem, Theis),
spatial convergence, temporal convergence. Writes JSON results to stdout and optionally file.

Usage:
  MODFLOW6_EXE=/path/to/mf6 .venv/bin/python scripts/validation/phase3_groundwater_validation.py --out scripts/validation/phase3_results.json
"""
from __future__ import annotations
import argparse, json, math, os, shutil, sys, tempfile
import numpy as np
from scipy.special import exp1
import flopy

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
sys.path.insert(0, os.path.join(ROOT, 'scripts'))
import importlib.util
spec = importlib.util.spec_from_file_location('modflow_model', os.path.join(ROOT, 'scripts', 'modflow_model.py'))
mm = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mm)

MODFLOW_EXE = os.environ.get('MODFLOW6_EXE') or shutil.which('mf6') or shutil.which('modflow6')

def run_case(cfg):
    cfg = json.loads(json.dumps(cfg))
    cfg.setdefault('engine', 'modflow6')
    g=cfg['grid']; a=cfg['aquifer']; b=cfg['boundaries']; s=cfg['simulation']; o=cfg.get('observation',{})
    parsed = {
        'name': str(cfg.get('name','case')),
        'nx': int(g['nx']), 'ny': int(g['ny']), 'dx': float(g['dxM']), 'dy': float(g['dyM']),
        'conductivity': float(a['hydraulicConductivityMday']), 'thickness': float(a['thicknessM']),
        'specificYield': float(a['specificYield']), 'specificStorage': float(a['specificStoragePerM']),
        'initialHead': float(cfg.get('initialHeadM',100.0)), 'rechargeMmYear': float(cfg.get('rechargeMmYear',0.0)),
        'days': float(s['days']), 'steps': int(s['timeSteps']),
        'boundaries': {k:b.get(k,'fixed') for k in ['north','south','east','west']},
        'fixedHead': float(b.get('fixedHeadM', cfg.get('initialHeadM',100.0))),
        'pumpingWells': [{'name':w.get('name','PW'),'xFraction':float(w.get('xFraction',0.5)),'yFraction':float(w.get('yFraction',0.5)),'rateM3Day':float(w.get('rateM3Day',0.0))} for w in cfg.get('pumpingWells',[])],
        'observationX': float(o.get('xFraction',0.5)), 'observationY': float(o.get('yFraction',0.5)),
    }
    return mm._run_modflow6(parsed)

def run_preview(cfg):
    cfg = json.loads(json.dumps(cfg))
    g=cfg['grid']; a=cfg['aquifer']; b=cfg['boundaries']; s=cfg['simulation']; o=cfg.get('observation',{})
    parsed = {
        'name': str(cfg.get('name','case')),
        'nx': int(g['nx']), 'ny': int(g['ny']), 'dx': float(g['dxM']), 'dy': float(g['dyM']),
        'conductivity': float(a['hydraulicConductivityMday']), 'thickness': float(a['thicknessM']),
        'specificYield': float(a['specificYield']), 'specificStorage': float(a['specificStoragePerM']),
        'initialHead': float(cfg.get('initialHeadM',100.0)), 'rechargeMmYear': float(cfg.get('rechargeMmYear',0.0)),
        'days': float(s['days']), 'steps': int(s['timeSteps']),
        'boundaries': {k:b.get(k,'fixed') for k in ['north','south','east','west']},
        'fixedHead': float(b.get('fixedHeadM', cfg.get('initialHeadM',100.0))),
        'pumpingWells': [{'name':w.get('name','PW'),'xFraction':float(w.get('xFraction',0.5)),'yFraction':float(w.get('yFraction',0.5)),'rateM3Day':float(w.get('rateM3Day',0.0))} for w in cfg.get('pumpingWells',[])],
        'observationX': float(o.get('xFraction',0.5)), 'observationY': float(o.get('yFraction',0.5)),
    }
    return mm._run_numpy_preview(parsed)

def max_dd(timeseries):
    p = max(timeseries, key=lambda x: x['drawdown'])
    return {'day': p['day'], 'drawdown': p['drawdown'], 'head': p['head']}

def budget_check(base_cfg):
    """Run base case, read CBC/LST independently, compare to engine summary."""
    parsed = mm._parse(base_cfg)
    workspace = tempfile.mkdtemp(prefix='gw-validate-')
    try:
        # Build model manually to keep files
        nx, ny, dx, dy = parsed["nx"], parsed["ny"], parsed["dx"], parsed["dy"]
        name = "gw_model"
        sim = flopy.mf6.MFSimulation(sim_name=name, version="mf6", exe_name=MODFLOW_EXE, sim_ws=workspace)
        tdis_rc = [(parsed["days"], parsed["steps"], 1.0)]
        flopy.mf6.ModflowTdis(sim, time_units="DAYS", nper=1, perioddata=tdis_rc)
        flopy.mf6.ModflowIms(sim, print_option="SUMMARY", complexity="MODERATE")
        gwf = flopy.mf6.ModflowGwf(sim, modelname=name, save_flows=True, newtonoptions="UNDER_RELAXATION")
        flopy.mf6.ModflowGwfdis(gwf, nlay=1, nrow=ny, ncol=nx, delr=dx, delc=dy, top=parsed["initialHead"], botm=[parsed["initialHead"] - parsed["thickness"]])
        flopy.mf6.ModflowGwfnpf(gwf, icelltype=1, k=parsed["conductivity"])
        flopy.mf6.ModflowGwfic(gwf, strt=parsed["initialHead"])
        ss = parsed["specificStorage"] if parsed["specificStorage"] > 0 else 1e-6
        flopy.mf6.ModflowGwfsto(gwf, iconvert=1, ss=ss, sy=parsed["specificYield"], steady_state={0: False}, transient={0: True})
        flopy.mf6.ModflowGwfrcha(gwf, recharge=(parsed["rechargeMmYear"]/1000.0/365.0))
        chd_data = []
        if parsed["boundaries"]["north"] == "fixed": chd_data += [((0, 0, col), parsed["fixedHead"]) for col in range(nx)]
        if parsed["boundaries"]["south"] == "fixed": chd_data += [((0, ny - 1, col), parsed["fixedHead"]) for col in range(nx)]
        if parsed["boundaries"]["east"] == "fixed": chd_data += [((0, row, nx - 1), parsed["fixedHead"]) for row in range(ny)]
        if parsed["boundaries"]["west"] == "fixed": chd_data += [((0, row, 0), parsed["fixedHead"]) for row in range(ny)]
        if chd_data:
            seen=set(); uniq=[]
            for cell,head in chd_data:
                if cell not in seen: seen.add(cell); uniq.append((cell,head))
            flopy.mf6.ModflowGwfchd(gwf, stress_period_data=uniq)
        wel_data=[]
        for well in parsed["pumpingWells"]:
            if well["rateM3Day"]<=0: continue
            col=min(nx-1,max(0,int(well["xFraction"]*nx))); row=min(ny-1,max(0,int(well["yFraction"]*ny)))
            wel_data.append(((0,row,col), -well["rateM3Day"]))
        if wel_data: flopy.mf6.ModflowGwfwel(gwf, stress_period_data=wel_data)
        flopy.mf6.ModflowGwfoc(gwf, head_filerecord=f"{name}.hds", budget_filerecord=f"{name}.cbc", saverecord=[("HEAD","ALL"),("BUDGET","ALL")], printrecord=[("BUDGET","ALL")])
        sim.write_simulation(silent=True)
        ok,_=sim.run_simulation(silent=True)
        assert ok
        # read CBC
        bud = flopy.utils.CellBudgetFile(os.path.join(workspace, f"{name}.cbc"))
        dt = parsed["days"]/parsed["steps"]
        cbc = {}
        for rec_name in bud.get_unique_record_names():
            n = rec_name.decode().strip() if isinstance(rec_name, bytes) else str(rec_name).strip()
            total=0.0
            for arr in bud.get_data(text=n):
                a=np.asarray(arr)
                if a.dtype.names and 'q' in a.dtype.names: total += float(np.sum(a['q']))*dt
                else: total += float(np.sum(a))*dt
            cbc[n]=total
        # listing
        lst = open(os.path.join(workspace, f"{name}.lst")).read()
        # parse last cumulative percent discrepancy
        import re
        pct_lines = re.findall(r'PERCENT DISCREPANCY\s*=\s*([-+0-9.Ee]+)', lst)
        inout_lines = re.findall(r'IN - OUT\s*=\s*([-+0-9.Ee]+)', lst)
        listing_pct = float(pct_lines[-1]) if pct_lines else None
        listing_inout = float(inout_lines[-1]) if inout_lines else None
        # independent
        global_items = {k:v for k,v in cbc.items() if not k.startswith('FLOW-JA-FACE')}
        total_in = sum(v for v in global_items.values() if v>0)
        total_out = -sum(v for v in global_items.values() if v<0)
        indep_err = total_in-total_out
        indep_pct = abs(indep_err)/max(total_in,total_out,1e-12)*100
        mf6_pct = 100*indep_err/(((total_in+total_out)/2) or 1e-12)
        # engine
        engine = mm._run_modflow6(parsed)
        s = engine['summary']
        # heads raw
        hds = flopy.utils.HeadFile(os.path.join(workspace, f"{name}.hds"))
        final = hds.get_data(kstpkper=hds.get_kstpkper()[-1])[0]
        raw = {'min':float(np.min(final)),'max':float(np.max(final)),'mean':float(np.mean(final)),'center':float(final[ny//2,nx//2])}
        return {
            'cbc_cumulative_m3': cbc,
            'listing_percent_discrepancy': listing_pct,
            'listing_in_minus_out_m3': listing_inout,
            'independent': {'total_in_m3':total_in,'total_out_m3':total_out,'in_minus_out_m3':indep_err,'percent_abs_maxdenom':indep_pct,'percent_mf6_formula':mf6_pct},
            'engine_summary': {k:s.get(k) for k in ['rechargeVolumeM3','pumpingVolumeM3','boundaryInflowM3','boundaryOutflowM3','storageChangeM3','storageSsM3','storageSyM3','storageChangeEstimateM3','massBalanceErrorM3','massBalanceErrorPct','minHeadM','maxHeadM','meanHeadM','finalObservationHeadM','maxObservationDrawdownM']},
            'raw_hds_final': raw,
            'matches': {
                'in_minus_out_vs_listing': abs(indep_err - (listing_inout or 0)) < 1e-3,
                'engine_error_vs_listing': abs((s.get('massBalanceErrorM3') or 0) - (listing_inout or 0)) < 1e-2,
                'engine_heads_vs_raw': abs(s['minHeadM']-raw['min'])<1e-3 and abs(s['maxHeadM']-raw['max'])<1e-3 and abs(s['meanHeadM']-raw['mean'])<1e-3 and abs(s['finalObservationHeadM']-raw['center'])<1e-3,
                'flow_ja_face_excluded_from_global_budget': 'FLOW-JA-FACE' in cbc,
            },
            'interpretation': {
                'flow_ja_face_note':'FLOW-JA-FACE is internal cell-by-cell flow in CBC; its cumulative net sum equals solver mass-balance residual (should be ~0). It is excluded from global IN/OUT totals to avoid double-counting with CHD/RCH/WEL/STO terms.',
                'storage_sign_note':'MF6 STO IN = water released from storage to flow system; STO OUT = water entering storage. Net storage increase = -(STO-SS_net + STO-SY_net).',
            }
        }
    finally:
        shutil.rmtree(workspace, ignore_errors=True)


def analytical_1d():
    # Steady 1D Dupuit-for-unconfined? For small drawdown relative to saturated thickness, linearized approx: T*d2h/dx2 = -R
    # Use confined-like fixed-T with constant recharge between fixed heads.
    L=1000.0; ncol=41; dx=L/(ncol-1); T=100.0; R_mday=220/1000/365.0
    xs=np.linspace(0,L,ncol)
    h_anal = 100.0 + (R_mday*L/(2*T))*xs - (R_mday/(2*T))*xs**2
    cfg={"name":"analytical-1d","engine":"modflow6","grid":{"nx":ncol,"ny":5,"dxM":dx,"dyM":50},"aquifer":{"hydraulicConductivityMday":5,"thicknessM":20,"specificYield":0.15,"specificStoragePerM":0.0001},"initialHeadM":100,"rechargeMmYear":220,"pumpingWells":[],"boundaries":{"north":"noflow","south":"noflow","east":"fixed","west":"fixed","fixedHeadM":100},"simulation":{"days":3650,"timeSteps":200},"observation":{"xFraction":0.5,"yFraction":0.5}}
    rr=run_case(cfg); num=np.array(rr['heads'])[2,:]
    abs_err=np.abs(num-h_anal)
    interior = abs_err[1:-1]
    return {
        'assumptions':'1D steady flow, uniform recharge, fixed heads at x=0/L, no-flow north/south, constant transmissivity T=K*b=100 m2/day (linearized/confined-equivalent). Numerical uses MF6 convertible layer.',
        'config':{'L_m':L,'ncol':ncol,'dx_m':dx,'T_m2day':T,'R_mday':R_mday,'days':3650,'steps':200},
        'analytical_center_m':float(h_anal[ncol//2]),'numerical_center_m':float(num[ncol//2]),
        'max_abs_err_m':float(interior.max()),'rmse_m':float(np.sqrt(np.mean(interior**2))),
        'tolerance_m':0.05,'pass':bool(interior.max()<=0.05)
    }


def analytical_thiem():
    # Steady radial flow to well in confined aquifer with circular constant-head boundary.
    # Numerical approximation: large square fixed-head domain.
    nx=61; dx=50.0; K=5.0; b=20.0; T=K*b; Q=200.0; R_eff=1500.0
    cfg={"name":"thiem","engine":"modflow6","grid":{"nx":nx,"ny":nx,"dxM":dx,"dyM":dx},"aquifer":{"hydraulicConductivityMday":K,"thicknessM":b,"specificYield":0.15,"specificStoragePerM":0.0001},"initialHeadM":100,"rechargeMmYear":0,"pumpingWells":[{"name":"PW","xFraction":0.5,"yFraction":0.5,"rateM3Day":Q}],"boundaries":{"north":"fixed","south":"fixed","east":"fixed","west":"fixed","fixedHeadM":100},"simulation":{"days":3650,"timeSteps":200},"observation":{"xFraction":0.5+4/nx,"yFraction":0.5}}
    rr=run_case(cfg); heads=np.array(rr['heads']); c=nx//2
    rows=[]
    for dist_cells,dist_m in [(4,200),(8,400),(12,600)]:
        num_dd=100.0-float(heads[c,c+dist_cells])
        anal_dd=Q/(2*math.pi*T)*math.log(R_eff/dist_m)
        rows.append({'r_m':dist_m,'analytical_dd_m':anal_dd,'numerical_dd_m':num_dd,'abs_err_m':abs(num_dd-anal_dd),'rel_err':abs(num_dd-anal_dd)/anal_dd})
    return {
        'assumptions':'Steady confined radial flow (Thiem). Numerical uses square fixed-head boundary at 1500m from center (approx of circular R_eff), cell-centered well, no recharge, convertible MF6 layer.',
        'config':{'nx':nx,'dx_m':dx,'T_m2day':T,'Q_m3day':Q,'R_eff_m':R_eff,'days':3650,'steps':200},
        'rows':rows,'max_abs_err_m':max(r['abs_err_m'] for r in rows),'max_rel_err':max(r['rel_err'] for r in rows),
        'tolerance_rel':0.15,'pass':all(r['rel_err']<=0.15 for r in rows)
    }


def analytical_theis():
    # Transient confined pumping (Theis). Numerical approximation: MF6 convertible with very small Sy.
    nx=61; dx=50.0; K=5.0; b=20.0; T=K*b; Ss=0.0001; S=Ss*b; Q=200.0; r=200.0
    cfg={"name":"theis","engine":"modflow6","grid":{"nx":nx,"ny":nx,"dxM":dx,"dyM":dx},"aquifer":{"hydraulicConductivityMday":K,"thicknessM":b,"specificYield":1e-5,"specificStoragePerM":Ss},"initialHeadM":100,"rechargeMmYear":0,"pumpingWells":[{"name":"PW","xFraction":0.5,"yFraction":0.5,"rateM3Day":Q}],"boundaries":{"north":"fixed","south":"fixed","east":"fixed","west":"fixed","fixedHeadM":100},"simulation":{"days":30,"timeSteps":120},"observation":{"xFraction":0.5+4/nx,"yFraction":0.5}}
    rr=run_case(cfg); ts=rr['timeseries']
    rows=[]
    for day in [1.0,5.0,10.0,20.0,30.0]:
        pt=min(ts,key=lambda p:abs(p['day']-day))
        u=(r*r*S)/(4*T*pt['day'])
        anal_dd=Q/(4*math.pi*T)*float(exp1(u))
        num_dd=float(pt['drawdown'])
        rows.append({'day':pt['day'],'u':u,'analytical_dd_m':anal_dd,'numerical_dd_m':num_dd,'abs_err_m':abs(num_dd-anal_dd),'rel_err':abs(num_dd-anal_dd)/max(anal_dd,1e-12)})
    return {
        'assumptions':'Theis transient confined infinite aquifer. Numerical uses MF6 convertible layer (icelltype=1) with very small Sy=1e-5, fixed square boundary at 1500m (boundary effects possible at late time), obs 200m east of pumping cell.',
        'config':{'nx':nx,'dx_m':dx,'T_m2day':T,'S':S,'Q_m3day':Q,'r_m':r,'days':30,'steps':120},
        'rows':rows,'max_abs_err_m':max(r['abs_err_m'] for r in rows),'max_rel_err':max(r['rel_err'] for r in rows),
        'tolerance_rel':0.2,'pass':all(r['rel_err']<=0.2 for r in rows)
    }


def spatial_convergence(base):
    out={}
    for nx,dx in [(30,50.0),(60,25.0),(120,12.5)]:
        cfg=json.loads(json.dumps(base)); cfg['grid']={'nx':nx,'ny':nx,'dxM':dx,'dyM':dx}; cfg['name']=f'grid-{nx}'
        rr=run_case(cfg); s=rr['summary']; heads=np.array(rr['heads']); c=nx//2; off=int(round(250.0/dx))
        out[str(nx)]={'dx_m':dx,'finalObsHead_m':s['finalObservationHeadM'],'maxObsDD_m':s['maxObservationDrawdownM'],'maxDDDay':max_dd(rr['timeseries'])['day'],'centerHead_m':float(heads[c,c]),'east250mHead_m':float(heads[c,min(nx-1,c+off)]),'meanHeadChange_m':s['meanHeadChangeM'],'boundaryOutflow_m3':s.get('boundaryOutflowM3'),'storageChange_m3':s.get('storageChangeM3'),'massBalPct':s.get('massBalanceErrorPct')}
    # deltas vs 120
    if '120' in out and '60' in out and '30' in out:
        ref=out['120']
        for k in ['30','60']:
            out[k]['delta_vs_120_center_m']=out[k]['centerHead_m']-ref['centerHead_m']
            out[k]['delta_vs_120_east250m_m']=out[k]['east250mHead_m']-ref['east250mHead_m']
    return out


def temporal_convergence(base):
    out={}
    for steps in [24,96,240,730]:
        cfg=json.loads(json.dumps(base)); cfg['simulation']['timeSteps']=steps; cfg['name']=f'temporal-{steps}'
        rr=run_case(cfg); s=rr['summary']; mdd=max_dd(rr['timeseries'])
        out[str(steps)]={'finalObsHead_m':s['finalObservationHeadM'],'maxObsDD_m':s['maxObservationDrawdownM'],'maxDDDay':mdd['day'],'meanHeadChange_m':s['meanHeadChangeM'],'recharge_m3':s['rechargeVolumeM3'],'boundaryOutflow_m3':s.get('boundaryOutflowM3'),'storageChange_m3':s.get('storageChangeM3'),'massBalPct':s.get('massBalanceErrorPct')}
    if '730' in out:
        ref=out['730']
        for k in ['24','96','240']:
            out[k]['delta_finalHead_vs_730_m']=out[k]['finalObsHead_m']-ref['finalObsHead_m']
            out[k]['delta_maxDD_vs_730_m']=out[k]['maxObsDD_m']-ref['maxObsDD_m']
    return out


def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--out')
    ap.add_argument('--skip-120', action='store_true')
    args=ap.parse_args()
    if not MODFLOW_EXE or not os.path.exists(MODFLOW_EXE):
        print(json.dumps({'status':'error','message':f'MODFLOW6_EXE not found: {MODFLOW_EXE}'}))
        return 2
    base = {"name":"sample","engine":"modflow6","grid":{"nx":30,"ny":30,"dxM":50,"dyM":50},"aquifer":{"hydraulicConductivityMday":5,"thicknessM":20,"specificYield":0.15,"specificStoragePerM":0.0001},"initialHeadM":100,"rechargeMmYear":220,"pumpingWells":[{"name":"PW1","xFraction":0.5,"yFraction":0.5,"rateM3Day":200}],"boundaries":{"north":"fixed","south":"fixed","east":"fixed","west":"fixed","fixedHeadM":100},"simulation":{"days":730,"timeSteps":24},"observation":{"xFraction":0.5,"yFraction":0.5}}
    results={'modflow_exe':MODFLOW_EXE}
    results['budget_check']=budget_check(base)
    results['analytical_1d_recharge']=analytical_1d()
    results['analytical_thiem']=analytical_thiem()
    results['analytical_theis']=analytical_theis()
    results['spatial_convergence']=spatial_convergence(base)
    results['temporal_convergence']=temporal_convergence(base)
    # solver comparison
    mf6 = run_case(base)
    preview = run_preview(base)
    results['solver_comparison']={'mf6':{k:mf6['summary'].get(k) for k in ['finalObservationHeadM','maxObservationDrawdownM','meanHeadChangeM','storageChangeM3','massBalanceErrorPct']},'numpy_preview':{k:preview['summary'].get(k) for k in ['finalObservationHeadM','maxObservationDrawdownM','meanHeadChangeM','storageChangeM3','massBalanceErrorPct']},'note':'Different formulations (MF6 convertible NPF+STO SS/SY vs preview linearized constant-T Sy-only explicit FD). Not expected to match exactly; preview is screening-only.'}
    txt=json.dumps(results, indent=2)
    if args.out:
        os.makedirs(os.path.dirname(args.out), exist_ok=True)
        open(args.out,'w').write(txt+'\n')
    print(txt)
    return 0

if __name__=='__main__':
    raise SystemExit(main())
