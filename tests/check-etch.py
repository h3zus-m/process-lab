"""Check one simulated chlorine drift with the original detector methods.

Run python -B tests/check-etch.py PATH_TO_PROJECT/simulator
Tested with Python 3.12.7, SQLite 3.45.3, NumPy 1.26.4, pandas 2.2.2,
SciPy 1.13.1 and scikit-learn 1.5.1. Source and data come from
https://github.com/h3zus-m/semiconductor-fdc-workbench/tree/0c642b9ff7b96be3f0fa43167914dda21986aab2/simulator

An alarm is like a warning light. Counting flags on records does not tell us
how often a real machine stopped. This simulation knows the fault boundaries
and assumes a repair immediately after the last affected wafer.
"""

import argparse
import hashlib
import importlib.util
import json
from pathlib import Path
import sqlite3
import sys
from types import SimpleNamespace

import numpy as np
import pandas as pd


def load_engine(folder):
    # Pin the reviewed implementation before importing any simulator code.
    source = folder / "spc_anomaly_engine.py"
    database = (folder / "fab_telemetry.db").resolve(strict=True)
    digest = hashlib.sha256(source.read_bytes().replace(b"\r\n", b"\n")).hexdigest()
    if digest != "fd4619ddc4d46466dcd700e526bca00299327acbfd7dfb494d2f21414db151c2":
        raise ValueError("Detector source differs from the reviewed revision")
    sys.dont_write_bytecode = True
    spec = importlib.util.spec_from_file_location("etch_study", source)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    # Restrict only this module's connection to the supplied file in read-only mode.
    module.sqlite3 = SimpleNamespace(connect=lambda path: sqlite3.connect(path, uri=True))
    return module.FabSPCEngine(db_path=database.as_uri() + "?mode=ro&immutable=1")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("simulator", type=Path, help="Folder containing the original detector and database")
    engine = load_engine(parser.parse_args().simulator)
    rows = engine.load_wafer_aggregates(tool_id="ETCH-02", chamber_id="CHB")
    bad = rows.is_excursion.to_numpy() == 1
    np.testing.assert_array_equal(np.flatnonzero(bad), np.arange(575, 775))
    np.testing.assert_equal(len(rows), 850)
    start, repair = np.flatnonzero(bad)[[0, -1]] + [0, 1]
    flow = rows.gas_mean
    limits = engine.compute_spc_limits(flow.iloc[:250])
    snapshot = (Path(__file__).resolve().parents[1] / "data/chamber-evidence.js").read_text(encoding="utf8")
    baseline, _ = json.JSONDecoder().raw_decode(snapshot.split("export const baseline = ", 1)[1])
    samples, _ = json.JSONDecoder().raw_decode(snapshot.split("export const flowSamples = ", 1)[1])
    for key in ("mean", "std"):
        np.testing.assert_allclose(limits[key], baseline[key], rtol=0, atol=1e-10)
    replay = rows.iloc[start-16:repair]
    np.testing.assert_array_equal(replay.wafer_id, [s[0] for s in samples])
    np.testing.assert_allclose(replay.gas_mean, [s[1] for s in samples], rtol=0, atol=5.1e-9)
    print("Matched the 250-wafer baseline and every reading in the 216-wafer replay.")

    def verify(label, flags, expected):
        first = int(np.flatnonzero(flags[bad])[0] + 1)
        counts = (first, int(flags[bad].sum()), int(flags[~bad].sum()))
        np.testing.assert_equal(counts, expected, err_msg=label)
        print(f"{label} | first affected wafer flagged {first} | "
              f"{counts[1]}/200 affected flagged | {counts[2]}/650 healthy flagged")
        return first

    high, low, trigger = engine.compute_cusum(flow, baseline_n=250, reset_indices=[repair])
    verify("Cumulative sum with reset", (high > trigger) | (low > trigger), (7, 194, 0))
    individual = (flow > limits["ucl"]) | (flow < limits["lcl"])
    np.testing.assert_equal(np.flatnonzero(individual[bad])[0] + 1, 14)
    features = ["rf_fwd_mean", "rf_ref_max", "press_mean", "press_range", "throttle_mean",
                "gas_mean", "esc_temp_mean", "bias_v_mean", "he_flow_mean"]
    fit = engine.fit_multivariate_pca_fdc(rows, features, baseline_n=250, n_components=4, alpha=0.01)
    joint = (fit["T2"] > fit["T2_limit"]) | (fit["Q"] > fit["Q_limit"])
    verify("Principal component analysis", joint, (16, 174, 15))
    for reset in (False, True):
        state = "with reset" if reset else "without reset"
        z, upper, lower = engine.compute_ewma(flow, lambda_param=0.2, L=3.3, baseline_n=250,
                                              reset_indices=[repair] if reset else None)
        moving = (z > upper) | (z < lower)
        verify(f"Weighted average {state}", moving, (8, 189, 0 if reset else 14))
        hold = verify(f"Either detector {state}", moving | joint, (8, 189, 15 if reset else 29))
        stamps = pd.to_datetime(rows.start_ts)
        seconds = (stamps.iloc[start+hold-1] - stamps.iloc[start]).total_seconds()
        np.testing.assert_equal(seconds, 504)
    print("From the first affected step start to the triggering step start: 8.4 minutes.")
    print("Holding after wafer 8 leaves 192 of 200 protected. Dispatch time and costs are assumptions.")


if __name__ == "__main__":
    main()
