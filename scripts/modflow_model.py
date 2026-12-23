#!/usr/bin/env python3
"""Groundwater flow model runner for the Water Resources Toolkit.

The script has two execution paths:
  1. MODFLOW 6 through FloPy when flopy and a modflow6 executable are available.
  2. A NumPy/SciPy finite-difference preview solver so the UI can still run a
     transient groundwater-head simulation in a lightweight installation.

Input is a JSON object on stdin. Output is a JSON object on stdout.
"""
from __future__ import annotations

import json
import os
import platform
import shutil
import sys
import tempfile
import time
from typing import Any, Dict, List, Tuple


def _try_import(name: str):
    try:
        return __import__(name)
    except Exception:
        return None


def _status() -> None:
    np = _try_import("numpy")
    scipy = _try_import("scipy")
    flopy = _try_import("flopy")
    exe = os.environ.get("MODFLOW6_EXE") or shutil.which("modflow6")
    notes: List[str] = []
    if np is None:
        notes.append("NumPy is not installed; the preview solver is unavailable.")
    if scipy is None:
        notes.append("SciPy is not installed; large preview grids will be disabled.")
    if flopy is None:
        notes.append("FloPy is not installed; MODFLOW 6 model generation is unavailable.")
    if not exe:
        notes.append("A modflow6 executable was not found on PATH or MODFLOW6_EXE.")
    if np is not None and flopy is None:
        notes.append("The built-in NumPy preview solver can still run.")
    print(
        json.dumps(
            {
                "pythonAvailable": True,
                "pythonVersion": platform.python_version(),
                "numpyAvailable": np is not None,
                "scipyAvailable": scipy is not None,
                "flopyAvailable": flopy is not None,
                "modflow6Available": bool(exe),
                "engineNotes": notes,
                "checkedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            }
        )
    )


def _error(message: str, elapsed_ms: int = 0) -> int:
    print(
        json.dumps(
            {
                "status": "error",
                "engine": "numpy-preview",
                "message": message,
                "elapsedMs": elapsed_ms,
                "warnings": [],
            }
        )
    )
    return 0


def _number(value: Any, label: str, minimum: float = None, maximum: float = None) -> float:
    try:
        number = float(value)
    except Exception:
        raise ValueError("%s must be a number." % label)
    if minimum is not None and number < minimum:
        raise ValueError("%s must be at least %s." % (label, minimum))
    if maximum is not None and number > maximum:
        raise ValueError("%s must be no more than %s." % (label, maximum))
    return number


def _parse(payload: Dict[str, Any]) -> Dict[str, Any]:
    grid = payload.get("grid") or {}
    aquifer = payload.get("aquifer") or {}
    boundaries = payload.get("boundaries") or {}
    simulation = payload.get("simulation") or {}
    observation = payload.get("observation") or {}

    nx = int(_number(grid.get("nx"), "grid.nx", 5, 80))
    ny = int(_number(grid.get("ny"), "grid.ny", 5, 80))
    dx = _number(grid.get("dxM"), "grid.dxM", 1, 5000)
    dy = _number(grid.get("dyM"), "grid.dyM", 1, 5000)
    conductivity = _number(aquifer.get("hydraulicConductivityMday"), "aquifer.hydraulicConductivityMday", 1e-9, 1000)
    thickness = _number(aquifer.get("thicknessM"), "aquifer.thicknessM", 0.1, 1000)
    specific_yield = _number(aquifer.get("specificYield"), "aquifer.specificYield", 0.001, 0.8)
    specific_storage = _number(aquifer.get("specificStoragePerM"), "aquifer.specificStoragePerM", 0, 0.05)
    initial_head = _number(payload.get("initialHeadM"), "initialHeadM", -2000, 9000)
    recharge_mm = _number(payload.get("rechargeMmYear"), "rechargeMmYear", 0, 10000)
    days = _number(simulation.get("days"), "simulation.days", 1, 36500)
    steps = int(_number(simulation.get("timeSteps"), "simulation.timeSteps", 1, 240))
    obs_x = _number(observation.get("xFraction"), "observation.xFraction", 0, 1)
    obs_y = _number(observation.get("yFraction"), "observation.yFraction", 0, 1)

    boundary_types = {}
    for side in ("north", "south", "east", "west"):
        value = boundaries.get(side, "fixed")
        boundary_types[side] = value if value in ("fixed", "noflow") else "fixed"

    wells = []
    for index, raw in enumerate(payload.get("pumpingWells") or []):
        wells.append(
            {
                "name": raw.get("name") or "Pumping well %d" % (index + 1),
                "xFraction": _number(raw.get("xFraction"), "well.xFraction", 0, 1),
                "yFraction": _number(raw.get("yFraction"), "well.yFraction", 0, 1),
                "rateM3Day": _number(raw.get("rateM3Day"), "well.rateM3Day", 0, 1e7),
            }
        )

    return {
        "name": str(payload.get("name") or "Groundwater model"),
        "nx": nx,
        "ny": ny,
        "dx": dx,
        "dy": dy,
        "conductivity": conductivity,
        "thickness": thickness,
        "specificYield": specific_yield,
        "specificStorage": specific_storage,
        "initialHead": initial_head,
        "rechargeMmYear": recharge_mm,
        "days": days,
        "steps": steps,
        "observationX": obs_x,
        "observationY": obs_y,
        "boundaries": boundary_types,
        "fixedHead": _number(boundaries.get("fixedHeadM", initial_head), "boundaries.fixedHeadM", -2000, 9000),
        "pumpingWells": wells,
    }


def _boundary_masks(cfg: Dict[str, Any]):
    import numpy as np

    nx, ny = cfg["nx"], cfg["ny"]
    fixed = np.zeros((ny, nx), dtype=bool)
    if cfg["boundaries"]["north"] == "fixed":
        fixed[ny - 1, :] = True
    if cfg["boundaries"]["south"] == "fixed":
        fixed[0, :] = True
    if cfg["boundaries"]["east"] == "fixed":
        fixed[:, nx - 1] = True
    if cfg["boundaries"]["west"] == "fixed":
        fixed[:, 0] = True
    return fixed


def _well_cells(cfg: Dict[str, Any]) -> Dict[Tuple[int, int], float]:
    pumping: Dict[Tuple[int, int], float] = {}
    nx, ny = cfg["nx"], cfg["ny"]
    for well in cfg["pumpingWells"]:
        col = min(nx - 1, max(0, int(well["xFraction"] * nx)))
        row = min(ny - 1, max(0, int(well["yFraction"] * ny)))
        pumping[(row, col)] = pumping.get((row, col), 0.0) + well["rateM3Day"]
    return pumping


def _head_timeseries(heads_by_step: List[Any], cfg: Dict[str, Any]) -> List[Dict[str, float]]:
    nx, ny = cfg["nx"], cfg["ny"]
    obs_col = min(nx - 1, max(0, int(cfg["observationX"] * nx)))
    obs_row = min(ny - 1, max(0, int(cfg["observationY"] * ny)))
    dt = cfg["days"] / cfg["steps"]
    result = []
    for index, head in enumerate(heads_by_step):
        value = float(head[obs_row, obs_col])
        result.append(
            {
                "day": round((index + 1) * dt, 3),
                "head": round(value, 4),
                "drawdown": round(cfg["initialHead"] - value, 4),
            }
        )
    return result


def _summary(final_head: Any, cfg: Dict[str, Any], fixed_count: int, mass_balance: Dict[str, float] = None, timeseries: List[Dict[str, float]] = None) -> Dict[str, Any]:
    import numpy as np

    nx, ny = cfg["nx"], cfg["ny"]
    total_area = nx * cfg["dx"] * ny * cfg["dy"]
    active_area = (nx * ny - fixed_count) * cfg["dx"] * cfg["dy"]
    recharge_m_day = cfg["rechargeMmYear"] / 1000.0 / 365.25
    obs_col = min(nx - 1, max(0, int(cfg["observationX"] * nx)))
    obs_row = min(ny - 1, max(0, int(cfg["observationY"] * ny)))
    pumping_total = sum(well["rateM3Day"] for well in cfg["pumpingWells"])
    mean_head = float(np.mean(final_head))
    obs_final = float(final_head[obs_row, obs_col])
    obs_drawdown_final = cfg["initialHead"] - obs_final
    obs_drawdown_max = max((float(p.get("drawdown", 0.0)) for p in (timeseries or [])), default=obs_drawdown_final)
    out = {
        "initialHeadM": round(cfg["initialHead"], 4),
        "minHeadM": round(float(np.min(final_head)), 4),
        "maxHeadM": round(float(np.max(final_head)), 4),
        "meanHeadM": round(mean_head, 4),
        "finalObservationHeadM": round(obs_final, 4),
        "finalObservationDrawdownM": round(obs_drawdown_final, 4),
        "maxObservationDrawdownM": round(obs_drawdown_max, 4),
        "maxDrawdownM": round(max(0.0, float(cfg["initialHead"] - np.min(final_head))), 4),
        "maxRiseM": round(max(0.0, float(np.max(final_head) - cfg["initialHead"])), 4),
        "meanHeadChangeM": round(mean_head - cfg["initialHead"], 4),
        "rechargeVolumeM3": round(recharge_m_day * cfg["days"] * active_area, 2),
        "pumpingVolumeM3": round(pumping_total * cfg["days"], 2),
        "activeCells": int(cfg["nx"] * cfg["ny"] - fixed_count),
        "fixedCells": int(fixed_count),
    }
    if mass_balance:
        out.update({k: round(float(v), 4) for k, v in mass_balance.items()})
    return out


def _run_preview(cfg: Dict[str, Any]) -> Dict[str, Any]:
    np = _try_import("numpy")
    if np is None:
        raise RuntimeError("NumPy is required for the preview solver. Install numpy and try again.")
    scipy = _try_import("scipy")

    nx, ny = cfg["nx"], cfg["ny"]
    dx, dy = cfg["dx"], cfg["dy"]
    transmissivity = cfg["conductivity"] * cfg["thickness"]
    recharge_m_day = cfg["rechargeMmYear"] / 1000.0 / 365.25
    dt = cfg["days"] / cfg["steps"]
    storage = cfg["specificYield"] * dx * dy / dt

    fixed = _boundary_masks(cfg)
    active = ~fixed
    index = -np.ones((ny, nx), dtype=int)
    rows, cols = np.where(active)
    active_count = len(rows)
    for idx, (row, col) in enumerate(zip(rows, cols)):
        index[row, col] = idx

    pumping = _well_cells(cfg)
    warnings: List[str] = []
    for (row, col), rate in pumping.items():
        if fixed[row, col] and rate > 0:
            warnings.append("A pumping well falls on a fixed-head boundary cell; its abstraction is ignored by the head solution.")
    if cfg["boundaries"]["north"] == "noflow" and cfg["boundaries"]["south"] == "noflow":
        warnings.append("North and south boundaries are no-flow; the preview model is effectively a bounded aquifer strip.")

    neighbors = [
        (-1, 0, dx, dy),
        (1, 0, dx, dy),
        (0, -1, dy, dx),
        (0, 1, dy, dx),
    ]

    diagonal = np.zeros(active_count, dtype=float)
    off_rows: List[int] = []
    off_cols: List[int] = []
    off_data: List[float] = []
    fixed_contribution = np.zeros(active_count, dtype=float)

    for idx, (row, col) in enumerate(zip(rows, cols)):
        diagonal[idx] += storage
        for drow, dcol, distance, width in neighbors:
            nr, nc = row + drow, col + dcol
            if nr < 0 or nr >= ny or nc < 0 or nc >= nx:
                continue
            conductance = transmissivity * width / distance
            if fixed[nr, nc]:
                diagonal[idx] += conductance
                fixed_contribution[idx] += conductance * cfg["fixedHead"]
            else:
                n_idx = index[nr, nc]
                diagonal[idx] += conductance
                off_rows.append(idx)
                off_cols.append(int(n_idx))
                off_data.append(-conductance)

    if scipy is None:
        warnings.append("SciPy was not available; the dense NumPy fallback was selected.")
        dense = np.zeros((active_count, active_count), dtype=float)
        dense[np.arange(active_count), np.arange(active_count)] = diagonal
        for row_idx, col_idx, value in zip(off_rows, off_cols, off_data):
            dense[row_idx, col_idx] += value
        solver = None
    else:
        from scipy.sparse import csr_matrix
        from scipy.sparse.linalg import splu

        matrix = csr_matrix(
            (
                np.concatenate([diagonal, np.asarray(off_data, dtype=float)]),
                (
                    np.concatenate([np.arange(active_count), np.asarray(off_rows, dtype=int)]),
                    np.concatenate([np.arange(active_count), np.asarray(off_cols, dtype=int)]),
                ),
            ),
            shape=(active_count, active_count),
        )
        solver = splu(matrix.tocsc())
        dense = None

    head = np.full((ny, nx), cfg["initialHead"], dtype=float)
    heads_by_step: List[Any] = []
    total_recharge = 0.0
    total_pumping = 0.0
    total_boundary_net = 0.0
    for _step in range(cfg["steps"]):
        previous = head.copy()
        rhs = storage * head[active].copy() + recharge_m_day * dx * dy
        rhs += fixed_contribution
        for (row, col), rate in pumping.items():
            if active[row, col]:
                rhs[index[row, col]] -= rate
        if dense is not None:
            solved = np.linalg.solve(dense, rhs)
        else:
            solved = solver.solve(rhs)
        head[active] = solved
        heads_by_step.append(head.copy())

        total_recharge += recharge_m_day * dx * dy * active_count * dt
        for (row, col), rate in pumping.items():
            if active[row, col]:
                total_pumping += rate * dt
        boundary_flow = 0.0
        for idx_cell, (row, col) in enumerate(zip(rows, cols)):
            for drow, dcol, distance, width in neighbors:
                nr, nc = row + drow, col + dcol
                if nr < 0 or nr >= ny or nc < 0 or nc >= nx or not fixed[nr, nc]:
                    continue
                conductance = transmissivity * width / distance
                boundary_flow += conductance * (cfg["fixedHead"] - head[row, col]) * dt
        total_boundary_net += boundary_flow

    final_head = heads_by_step[-1]
    timeseries = _head_timeseries(heads_by_step, cfg)
    storage_change = float(np.sum((final_head - cfg["initialHead"]) * cfg["specificYield"] * dx * dy * active.astype(float)))
    mass_in = total_recharge + max(total_boundary_net, 0.0)
    mass_out = total_pumping + max(-total_boundary_net, 0.0)
    mass_error = mass_in - mass_out - storage_change
    denom = max(abs(mass_in), abs(mass_out), abs(storage_change))
    err_pct = (abs(mass_error) / denom * 100.0) if denom > 1e-9 else 0.0
    mass_balance = {
        "boundaryInflowM3": max(total_boundary_net, 0.0),
        "boundaryOutflowM3": max(-total_boundary_net, 0.0),
        "storageChangeM3": storage_change,
        "massBalanceErrorM3": mass_error,
        "massBalanceErrorPct": err_pct,
    }
    summary = _summary(final_head, cfg, int(fixed.sum()), mass_balance, timeseries)
    warnings.insert(
        0,
        "Screening solver: transient 2-D finite-difference groundwater flow (linearized transmissivity, Boussinesq-style approximation). Not a calibrated site model.",
    )
    warnings.append("Transmissivity held constant at K x aquifer thickness; unconfined nonlinear head-thickness feedback is approximated.")
    warnings.append("No-flow boundaries are impermeable; fixed-head boundaries hold the specified head for the full simulation.")
    if mass_balance["massBalanceErrorPct"] > 1.0:
        warnings.append("Mass-balance error exceeds 1%%; refine grid/time stepping or review boundary/stress inputs.")
    return {
        "status": "ok",
        "engine": "numpy-preview",
        "message": "Transient groundwater heads computed with the NumPy finite-difference preview solver.",
        "grid": {"nx": nx, "ny": ny, "dxM": dx, "dyM": dy},
        "heads": [[round(float(value), 4) for value in row] for row in final_head.tolist()],
        "timeseries": timeseries,
        "summary": summary,
        "warnings": warnings,
    }


def _run_modflow6(cfg: Dict[str, Any]) -> Dict[str, Any]:
    flopy = _try_import("flopy")
    if flopy is None:
        raise RuntimeError("FloPy is not installed.")
    exe = os.environ.get("MODFLOW6_EXE") or shutil.which("modflow6")
    if not exe:
        raise RuntimeError("A modflow6 executable was not found on PATH or in MODFLOW6_EXE.")

    import numpy as np

    nx, ny = cfg["nx"], cfg["ny"]
    dx, dy = cfg["dx"], cfg["dy"]
    workspace = tempfile.mkdtemp(prefix="gw-modflow-")
    name = "gw_model"
    sim = flopy.mf6.MFSimulation(sim_name=name, version="mf6", exe_name=exe, sim_ws=workspace)
    flopy.mf6.ModflowTdis(
        sim,
        nper=1,
        perioddata=[(cfg["days"], cfg["steps"], 1.0)],
    )
    flopy.mf6.ModflowIms(sim, complexity="SIMPLE")
    gwf = flopy.mf6.ModflowGwf(sim, modelname=name, save_flows=True)
    water_levels = [cfg["initialHead"], cfg["fixedHead"]]
    top = max(water_levels) + cfg["thickness"] / 2.0
    botm = min(water_levels) - cfg["thickness"] / 2.0
    flopy.mf6.ModflowGwfdis(
        gwf,
        nlay=1,
        nrow=ny,
        ncol=nx,
        delr=dx,
        delc=dy,
        top=top,
        botm=botm,
    )
    flopy.mf6.ModflowGwfic(gwf, strt=cfg["initialHead"])
    flopy.mf6.ModflowGwfnpf(gwf, icelltype=1, k=cfg["conductivity"])
    flopy.mf6.ModflowGwfsto(
        gwf,
        iconvert=1,
        ss=cfg["specificStorage"],
        sy=cfg["specificYield"],
        steady_state={0: False},
        transient={0: True},
    )
    recharge = np.full((ny, nx), cfg["rechargeMmYear"] / 1000.0 / 365.25, dtype=float)
    flopy.mf6.ModflowGwfrcha(gwf, recharge=recharge)
    chd_data = []
    if cfg["boundaries"]["north"] == "fixed":
        chd_data += [((0, ny - 1, col), cfg["fixedHead"]) for col in range(nx)]
    if cfg["boundaries"]["south"] == "fixed":
        chd_data += [((0, 0, col), cfg["fixedHead"]) for col in range(nx)]
    if cfg["boundaries"]["east"] == "fixed":
        chd_data += [((0, row, nx - 1), cfg["fixedHead"]) for row in range(ny)]
    if cfg["boundaries"]["west"] == "fixed":
        chd_data += [((0, row, 0), cfg["fixedHead"]) for row in range(ny)]
    if chd_data:
        seen_cells = set()
        unique_chd_data = []
        for cell, head in chd_data:
            if cell not in seen_cells:
                seen_cells.add(cell)
                unique_chd_data.append((cell, head))
        flopy.mf6.ModflowGwfchd(gwf, stress_period_data=unique_chd_data)
    wel_data = []
    for well in cfg["pumpingWells"]:
        if well["rateM3Day"] <= 0:
            continue
        col = min(nx - 1, max(0, int(well["xFraction"] * nx)))
        row = min(ny - 1, max(0, int(well["yFraction"] * ny)))
        wel_data.append(((0, row, col), -well["rateM3Day"]))
    if wel_data:
        flopy.mf6.ModflowGwfwel(gwf, stress_period_data=wel_data)
    flopy.mf6.ModflowGwfoc(
        gwf,
        head_filerecord="%s.hds" % name,
        budget_filerecord="%s.cbc" % name,
        saverecord=[("HEAD", "ALL"), ("BUDGET", "ALL")],
        printrecord=[("BUDGET", "ALL")],
    )
    sim.write_simulation(silent=True)
    success, buff = sim.run_simulation(silent=True)
    if not success:
        details = "\n".join(str(line) for line in (buff or [])).strip()
        if details:
            raise RuntimeError("MODFLOW 6 reported an unsuccessful run: " + details[-2000:])
        raise RuntimeError("MODFLOW 6 reported an unsuccessful run.")

    head_file = gwf.output.head()
    times = head_file.get_times()
    kstpkper = head_file.get_kstpkper()
    if not times or not kstpkper:
        raise RuntimeError("MODFLOW 6 did not write any head output.")
    final_head = np.asarray(head_file.get_data(kstpkper=kstpkper[-1])[0], dtype=float)
    col = min(nx - 1, max(0, int(cfg["observationX"] * nx)))
    row = min(ny - 1, max(0, int(cfg["observationY"] * ny)))
    # Read observation series without loading all head fields at once.
    timeseries = []
    try:
        ts = head_file.get_ts((0, row, col))
        raw = [(float(t), float(h)) for t, h in ts]
    except Exception:
        raw = []
        for totim in times:
            h = float(np.asarray(head_file.get_data(totim=totim)[0], dtype=float)[row, col])
            raw.append((float(totim), h))
    max_points = 240
    if len(raw) <= max_points:
        selected = raw
    else:
        step = max(1, len(raw) // max_points)
        selected = raw[::step]
        if selected[-1][0] != raw[-1][0]:
            selected.append(raw[-1])
        # ensure max-drawdown point retained
        max_dd = max(raw, key=lambda p: cfg["initialHead"] - p[1])
        if all(abs(p[0] - max_dd[0]) > 1e-6 for p in selected):
            selected.append(max_dd)
            selected.sort(key=lambda p: p[0])
    for totim, obs_head in selected:
        timeseries.append(
            {
                "day": round(float(totim), 3),
                "head": round(obs_head, 4),
                "drawdown": round(float(cfg["initialHead"] - obs_head), 4),
            }
        )
    fixed_mask = _boundary_masks(cfg)
    storage_change_est = float(np.sum((final_head - cfg["initialHead"]) * cfg["specificYield"] * dx * dy * (~fixed_mask).astype(float)))

    mass_balance = {"storageChangeM3": storage_change_est, "storageChangeEstimateM3": storage_change_est}
    try:
        bud = gwf.output.budget()
        if bud is not None and bud.file is not None:
            dt = cfg["days"] / cfg["steps"]
            cum = {}
            for name in bud.get_unique_record_names():
                name_s = name.decode().strip() if isinstance(name, bytes) else str(name).strip()
                total = 0.0
                for arr in bud.get_data(text=name_s):
                    if hasattr(arr, "dtype") and arr.dtype is not None and arr.dtype.names and "q" in arr.dtype.names:
                        total += float(np.sum(arr["q"])) * dt
                    else:
                        total += float(np.sum(arr)) * dt
                cum[name_s] = total
            storage_ss = cum.get("STO-SS", 0.0)
            storage_sy = cum.get("STO-SY", 0.0)
            chd = cum.get("CHD", 0.0)
            rcha = cum.get("RCHA", 0.0)
            wel = cum.get("WEL", 0.0)
            global_items = {k: v for k, v in cum.items() if k != "FLOW-JA-FACE"}
            total_in_g = sum(v for v in global_items.values() if v > 0)
            total_out_g = -sum(v for v in global_items.values() if v < 0)
            mass_balance = {
                "boundaryInflowM3": max(chd, 0.0),
                "boundaryOutflowM3": max(-chd, 0.0),
                "rechargeVolumeM3": max(rcha, 0.0),
                "pumpingVolumeM3": max(-wel, 0.0),
                "storageChangeM3": -(storage_ss + storage_sy),
                "storageSsM3": -storage_ss,
                "storageSyM3": -storage_sy,
                "storageChangeEstimateM3": storage_change_est,
                "massBalanceErrorM3": total_in_g - total_out_g,
                # MODFLOW-style percent discrepancy: 100*(IN-OUT)/((IN+OUT)/2)
                "massBalanceErrorPct": 100.0 * (total_in_g - total_out_g) / max((total_in_g + total_out_g) / 2.0, 1e-12),
            }
    except Exception:
        pass
    summary = _summary(final_head, cfg, int(fixed_mask.sum()), mass_balance, timeseries)

    try:
        shutil.rmtree(workspace, ignore_errors=True)
    except Exception:
        pass
    return {
        "status": "ok",
        "engine": "modflow6",
        "message": "Transient groundwater heads computed with MODFLOW 6 through FloPy.",
        "grid": {"nx": nx, "ny": ny, "dxM": dx, "dyM": dy},
        "heads": [[round(float(value), 4) for value in row] for row in final_head.tolist()],
        "timeseries": timeseries,
        "summary": summary,
        "warnings": [
            "MODFLOW 6 model: single-layer transient screening model (not calibrated to site observations).",
            "NPF uses convertible cells (icelltype=1) with constant K and SY; SS applies to confined/storage-term formulation as configured.",
            "Review grid resolution, boundaries, stresses, and parameter ranges before scientific or regulatory interpretation.",
        ],
    }


def main() -> int:
    if "--status" in sys.argv:
        _status()
        return 0
    started = time.time()
    try:
        raw = sys.stdin.read()
        if not raw.strip():
            return _error("No model JSON was received on stdin.")
        payload = json.loads(raw)
        cfg = _parse(payload)
        mode = str(payload.get("engine") or "auto").lower()
        warnings: List[str] = []
        result = None
        if mode in ("auto", "modflow6"):
            flopy = _try_import("flopy")
            exe = os.environ.get("MODFLOW6_EXE") or shutil.which("modflow6")
            if flopy is not None and exe:
                try:
                    result = _run_modflow6(cfg)
                except Exception as exc:
                    warnings.append("MODFLOW 6 path failed (%s); using the NumPy preview solver." % str(exc))
            elif mode == "modflow6":
                warnings.append("MODFLOW 6/FloPy is unavailable; using the NumPy preview solver.")
        if result is None:
            result = _run_preview(cfg)
        result["warnings"] = warnings + list(result.get("warnings") or [])
        result["elapsedMs"] = int((time.time() - started) * 1000)
        print(json.dumps(result))
        return 0
    except Exception as exc:
        return _error(str(exc), int((time.time() - started) * 1000))


if __name__ == "__main__":
    raise SystemExit(main())
