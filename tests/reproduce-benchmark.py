"""Recreate the factory alarm comparison from local public records, without writes.

Run from this workbench with Python 3.12.7 and the following tested versions:
numpy==1.26.4 pandas==2.2.2 scipy==1.13.1 scikit-learn==1.5.1
    python -B tests/reproduce-benchmark.py PATH_TO_DATA/secom

Data: Michael McCann and Adrian Johnston, SECOM, University of California,
Irvine Machine Learning Repository. The directory must contain secom.data
and secom_labels.data. The optional clean_labels.csv is checked if present.
Method: https://github.com/h3zus-m/semiconductor-fdc-workbench/blob/0c642b9ff7b96be3f0fa43167914dda21986aab2/04_smart_fdc_classifier.py

Each row is a test record. A flag represents a proposed hold, like setting
aside a package for inspection. Only the pass or fail label was observed.
"""

import argparse
import hashlib
import platform
from pathlib import Path

import numpy as np
import pandas as pd
import scipy
import sklearn
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import roc_auc_score
from sklearn.model_selection import StratifiedKFold
from sklearn.preprocessing import RobustScaler


def check(ok, message):
    if not ok:
        raise ValueError(message)


def load(directory):
    # Normalize Windows line endings before verifying the paired file versions.
    for name, fingerprint in {
        "secom.data": "4503bdb42e63687d1c7586bdc1796df9a7cb5ae9cc9c0443d84957a446de3aaf",
        "secom_labels.data": "2fb2e8b5dfe77ba96ecf0960ff00f2ba9311795383a8342d4588a7cb37c816ef",
    }.items():
        data = (directory / name).read_bytes().replace(b"\r\n", b"\n")
        check(hashlib.sha256(data).hexdigest() == fingerprint, f"Unexpected records in {name}")

    readings = pd.read_csv(directory / "secom.data", sep=r"\s+", header=None)
    readings.columns = readings.columns.astype(str)
    labels = pd.read_csv(directory / "secom_labels.data", sep=r"\s+", names=["Quality", "Timestamp"])
    clean = directory / "clean_labels.csv"
    if clean.is_file():
        pd.testing.assert_frame_equal(labels, pd.read_csv(clean))
    check(readings.shape == (1567, 590) and len(labels) == len(readings), "Unexpected dimensions")
    check(labels.Quality.value_counts().to_dict() == {-1: 1463, 1: 104}, "Expected -1 pass and 1 fail")
    times = pd.to_datetime(labels.Timestamp, format="%d/%m/%Y %H:%M:%S")
    check(times.is_monotonic_increasing, "Source rows are out of time order")
    return readings, (labels.Quality.to_numpy() == 1).astype(int), times


def predict(readings, failure, train, test):
    # Choose sensors and fill gaps using training rows alone. Preserve the
    # reference implementation's rounding, ranking and sensor order.
    frame = readings.iloc[train].dropna(axis=1, thresh=int(0.60 * len(train)))
    medians = frame.median()
    frame = frame.fillna(medians)
    frame = frame.loc[:, frame.std() > 0]
    good, bad = frame[failure[train] == 0], frame[failure[train] == 1]
    separation = (bad.mean() - good.mean()).abs() / (good.std() + 1e-9)
    sensors = separation.sort_values(ascending=False).index[:30]
    scaler = RobustScaler()
    training = scaler.fit_transform(frame[sensors])
    held_out = scaler.transform(readings.iloc[test][sensors].fillna(medians))
    model = RandomForestClassifier(n_estimators=300, max_depth=5, class_weight="balanced", random_state=42)
    model.fit(np.clip(training, -6, 6), failure[train])
    return model.predict_proba(np.clip(held_out, -6, 6))[:, 1]


def report(name, failure, scores, expected_rank, expected_counts):
    bad = failure == 1
    good = ~bad
    print(f"\n{name} | {good.sum()} passed, {bad.sum()} failed")
    # A ranking score counts how often a failure outranks a pass. Split ties evenly.
    gaps = scores[bad, None] - scores[good]
    ties = (gaps == 0).sum()
    rank = ((gaps > 0).sum() + 0.5 * ties) / gaps.size
    print(f"Ranking score {rank:.8f} | {ties} tied pass/fail pairs")
    check(abs(rank - roc_auc_score(failure, scores)) < 1e-12, "Ranking calculations disagree")
    check(abs(rank - expected_rank) < 1e-8, "Ranking score changed")
    print("Cutoff | failures flagged | passes flagged | failures missed | passes cleared | at cutoff")
    for cutoff, expected in zip((0.40, 0.45, 0.50), expected_counts, strict=True):
        flagged = scores >= cutoff  # A score exactly at the cutoff triggers a flag.
        counts = (flagged[bad].sum(), flagged[good].sum(), (~flagged[bad]).sum(), (~flagged[good]).sum())
        print(f"{cutoff:.2f}", *counts, (scores == cutoff).sum(), sep=" | ")
        check(counts == expected, f"{name} at {cutoff} expected {expected}, got {counts}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path, help="Local folder containing the two raw data files")
    args = parser.parse_args()
    print(f"Python {platform.python_version()}, NumPy {np.__version__}, pandas {pd.__version__}, "
          f"SciPy {scipy.__version__}, scikit-learn {sklearn.__version__}")
    readings, failure, times = load(args.directory)

    # Split in source order after the 1,000th passing row. Do not reorder tied timestamps.
    cut = np.flatnonzero(failure == 0)[999] + 1
    check(cut == 1078 and times.iloc[cut - 1] < times.iloc[cut], "Incorrect time split")
    print(f"{times.duplicated().sum()} repeated timestamps. Last training record {times.iloc[cut-1]}, "
          f"first later record {times.iloc[cut]}.")
    later = np.arange(cut, len(failure))
    scores = predict(readings, failure, np.arange(cut), later)
    report("Later records", failure[later], scores, 0.64520684,
           [(0, 9, 26, 454), (0, 2, 26, 461), (0, 1, 26, 462)])

    # Five groups with similar failure shares. Each row is scored once by a
    # model trained on the other four groups, which can include later records.
    pooled = np.full(len(failure), np.nan)
    folds = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    for train, test in folds.split(readings, failure):
        check(np.isnan(pooled[test]).all() and not np.intersect1d(train, test).size, "Overlapping rows")
        pooled[test] = predict(readings, failure, train, test)
    check(np.isfinite(pooled).all(), "Missing predictions")
    report("Pooled held-out records", failure, pooled, 0.73364793,
           [(44, 192, 60, 1271), (29, 124, 75, 1339), (21, 79, 83, 1384)])


if __name__ == "__main__":
    main()
