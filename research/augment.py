"""WANNA augmentation experiment, adapted from the original notebook export.

Only numeric features and supported pose codes are retained. No source filenames
or auxiliary participant columns are copied. Use synthetic or cleared data only.
"""
import argparse
from pathlib import Path

import numpy as np
import pandas as pd

VARIATIONS_PER_ROW = 350
P_ERR_ELBOW_R = P_ERR_ELBOW_L = 0.35
P_ERR_HAND_R = P_ERR_HAND_L = 0.35
P_ERR_JIB_R = P_ERR_JIB_L = 0.30
POSES = ("upwong", "middlewong", "bottomwong", "jibup", "jibdown", "jibside", "jibface", "jibback")
FEATURES = ["angle_elbow_r", "angle_elbow_l"] + [
    f"{side}h_{i}_{axis}" for side in "lr" for i in range(21) for axis in "xyz"
]


def synthetic_example():
    """Two constant fixtures with no connection to people or reference recordings."""
    example = {name: (135.0 if name.startswith("angle") else 0.5) for name in FEATURES}
    return pd.DataFrame([example | {"target_pose": pose} for pose in ("upwong", "jibup")])


def augment(data, *, variations=VARIATIONS_PER_ROW, seed=None):
    if data.empty or not isinstance(variations, int) or variations < 1:
        raise ValueError("Expected rows and a positive variation count.")
    if not set(FEATURES + ["target_pose"]).issubset(data.columns):
        raise ValueError("Missing required features. See research/methodology.md.")
    clean = data[FEATURES].astype(float)
    if not np.isfinite(clean.to_numpy()).all():
        raise ValueError("Missing or non-finite feature.")
    clean["target_pose"] = data["target_pose"].astype(str).str.strip().str.lower()
    if not clean["target_pose"].isin(POSES).all():
        raise ValueError("Unrecognized pose. Resolve the label before augmentation.")
    rows = clean.to_dict("records")
    rng = np.random.default_rng(seed)
    augmented_data = []
    for row in rows:
        pose_name = str(row.get('target_pose', 'unknown')).lower()
        has_jib = 'jib' in pose_name

        for _ in range(variations):
            new_row = row.copy()

            do_err_elbow_r = rng.random() < P_ERR_ELBOW_R
            do_err_elbow_l = rng.random() < P_ERR_ELBOW_L
            do_err_hand_r  = rng.random() < P_ERR_HAND_R
            do_err_hand_l  = rng.random() < P_ERR_HAND_L
            do_err_jib_r   = has_jib and (rng.random() < P_ERR_JIB_R)
            do_err_jib_l   = has_jib and (rng.random() < P_ERR_JIB_L)

            err_elbow_r = rng.uniform(-25, 25) if do_err_elbow_r else 0.0
            err_elbow_l = rng.uniform(-25, 25) if do_err_elbow_l else 0.0

            new_row['angle_elbow_r'] += err_elbow_r
            new_row['angle_elbow_l'] += err_elbow_l

            new_row['fix_elbow_r'] = round(-err_elbow_r, 1)
            new_row['fix_elbow_l'] = round(-err_elbow_l, 1)

            shift_rx = rng.uniform(-0.15, 0.15) if do_err_hand_r else 0.0
            shift_ry = rng.uniform(-0.15, 0.15) if do_err_hand_r else 0.0
            shift_lx = rng.uniform(-0.15, 0.15) if do_err_hand_l else 0.0
            shift_ly = rng.uniform(-0.15, 0.15) if do_err_hand_l else 0.0

            for j in range(21):
                if f'rh_{j}_x' in new_row: new_row[f'rh_{j}_x'] += shift_rx
                if f'rh_{j}_y' in new_row: new_row[f'rh_{j}_y'] += shift_ry
                if f'lh_{j}_x' in new_row: new_row[f'lh_{j}_x'] += shift_lx
                if f'lh_{j}_y' in new_row: new_row[f'lh_{j}_y'] += shift_ly

            new_row['fix_hand_rx'] = round(-shift_rx * 100, 1)
            new_row['fix_hand_ry'] = round(-shift_ry * 100, 1)
            new_row['fix_hand_lx'] = round(-shift_lx * 100, 1)
            new_row['fix_hand_ly'] = round(-shift_ly * 100, 1)

            err_jib_r = rng.uniform(0.02, 0.10) if do_err_jib_r else 0.0
            err_jib_l = rng.uniform(0.02, 0.10) if do_err_jib_l else 0.0

            if err_jib_r:
                if 'rh_4_x' in new_row: new_row['rh_4_x'] += err_jib_r
                if 'rh_8_x' in new_row: new_row['rh_8_x'] -= err_jib_r
            if err_jib_l:
                if 'lh_4_x' in new_row: new_row['lh_4_x'] += err_jib_l
                if 'lh_8_x' in new_row: new_row['lh_8_x'] -= err_jib_l

            new_row['fix_pinch_r'] = round(-err_jib_r * 100, 1)
            new_row['fix_pinch_l'] = round(-err_jib_l * 100, 1)

            new_row['n_errors'] = sum([
                do_err_elbow_r, do_err_elbow_l,
                do_err_hand_r, do_err_hand_l,
                do_err_jib_r, do_err_jib_l
            ])

            augmented_data.append(new_row)
    return pd.DataFrame(augmented_data)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, help="Cleared CSV with standardized pose names")
    parser.add_argument("--output", type=Path, help="New private CSV. Omit for a summary only.")
    parser.add_argument("--variations", type=int, default=VARIATIONS_PER_ROW)
    parser.add_argument("--seed", type=int, default=2026)
    args = parser.parse_args()
    samples = pd.read_csv(args.input) if args.input else synthetic_example()
    result = augment(samples, variations=args.variations, seed=args.seed)
    print(f"{len(samples)} inputs, {len(result)} variations, {result.shape[1]} columns")
    if args.output:
        with args.output.open("x", newline="", encoding="utf-8") as file:
            result.to_csv(file, index=False)
