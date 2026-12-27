"""Recreate the fixed disturbances used to compare coating recipes.

Run python -B tests/generate-trials.py to generate, or append --check to
verify the existing file byte for byte without writing anything.
Tested with Python 3.12.7, NumPy 1.26.4 and Node.js 24.19.0.
Source: simulate_wafer_population in
https://github.com/h3zus-m/thin-film-doe-yield-optimizer/blob/2fa66346fa3be08228e30990442564a544559e98/03_robust_solver_fmea.py

The file contains 20,000 consecutive rows of nine little-endian 32-bit
floating-point numbers, with no header. Each value is already scaled.
Columns 1-5 are changes in power, pressure, gas ratio, spacing and temperature
in coded units (one unit is half a dial's experimental range). Columns 6-9
are additive measurement errors for unevenness, growth rate, stress and
refractive index, in the same units as their predictions. Use the same row
for both recipes, like taking two cars over the same bump.
"""

import argparse
import json
from pathlib import Path
import subprocess

import numpy as np


ROOT = Path(__file__).resolve().parents[1]
TARGET = ROOT / "data" / "recipe-trials.bin"
TRIALS = 20_000
KNOBS = ["power", "pressure", "gas", "spacing", "temperature"]
OUTPUTS = ["nu", "rate", "stress", "index"]


def model_inputs():
    # Read the same public coefficients, unrounded settings and limits as the browser.
    query = """
      import {coefficients} from './data/chamber-evidence.js';
      import {baselineRecipe, goldenRecipe, knobs, responses} from './models.js';
      console.log(JSON.stringify({coefficients, baselineRecipe, goldenRecipe, knobs, responses}));
    """
    model = json.loads(subprocess.check_output(
        ["node", "--input-type=module", "-e", query], cwd=ROOT, encoding="utf-8"
    ))
    if [k["key"] for k in model["knobs"]] != KNOBS or [r["key"] for r in model["responses"]] != OUTPUTS:
        raise ValueError("The model order changed. Review the nine-column file layout.")
    return model


def simulate(model, recipe, changes):
    # Use double precision for all arithmetic, including the browser's widened inputs.
    center = np.array([
        (recipe[k["key"]] - (k["min"] + k["max"]) / 2) / ((k["max"] - k["min"]) / 2)
        for k in model["knobs"]
    ])
    settings = center + changes[:, :5]
    outside = np.abs(settings) > 1
    terms = [np.ones(TRIALS), *settings.T, settings[:, 0] * settings[:, 1]]
    misses = []
    for i, response in enumerate(model["responses"]):
        coefs = model["coefficients"][response["key"]]
        value = sum(c * t for c, t in zip(coefs, terms, strict=True)) + changes[:, i+5]
        lower = -np.inf if response["min"] is None else response["min"]
        upper = np.inf if response["max"] is None else response["max"]
        misses.append((value < lower) | (value > upper))
    return np.column_stack(misses), outside


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Verify without regenerating the file on disk")
    args = parser.parse_args()

    # Match NumPy's original draw order: one matrix, then four separate vectors.
    rng = np.random.default_rng(42)
    jitter = rng.normal(0.0, [0.11, 0.11, 0.04, 0.04, 0.04], size=(TRIALS, 5))
    noise = [rng.normal(0.0, spread, TRIALS) for spread in (0.195, 5.5, 5.0, 0.0009)]
    original = np.column_stack([jitter, *noise])
    packed = original.astype("<f4").tobytes(order="C")
    if args.check and TARGET.read_bytes() != packed:
        raise ValueError("Saved disturbances differ from the source sequence")
    restored = np.frombuffer(packed, dtype="<f4").reshape(TRIALS, 9).astype(np.float64)
    model = model_inputs()
    for key, expected in (
        ("baselineRecipe", (18732, [1266, 0, 0, 3], 0)),
        ("goldenRecipe", (19929, [0, 33, 0, 38], 1801)),
    ):
        misses, outside = simulate(model, model[key], restored)
        full_misses, full_outside = simulate(model, model[key], original)
        np.testing.assert_array_equal(misses, full_misses)
        np.testing.assert_array_equal(outside, full_outside)
        counts = (int((~misses.any(axis=1)).sum()), misses.sum(axis=0).tolist(), int(outside.any(axis=1).sum()))
        if counts != expected:
            raise ValueError(f"{key} expected {expected}, got {counts}")
        print(f"{key} | {counts[0]}/{TRIALS} passed | misses {counts[1]} | "
              f"{counts[2]} outside the design | all 32-bit and 64-bit decisions agree")

    if not args.check:
        TARGET.write_bytes(packed)
    print(f"{'Verified' if args.check else 'Wrote'} {len(packed)} bytes in {TARGET.name}")


if __name__ == "__main__":
    main()
