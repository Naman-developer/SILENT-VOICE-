
import argparse
import json
from pathlib import Path
from random import sample

import numpy as np

SEQUENCE_LENGTH = 30
LANDMARKS_PER_HAND = 21
COORDS_PER_POINT = 3
FEATURES_PER_FRAME = 2 * LANDMARKS_PER_HAND * COORDS_PER_POINT


def resample_sequence(sequence, target_length=SEQUENCE_LENGTH):
    if len(sequence) == 0:
        raise ValueError("Cannot resample an empty sequence")

    if len(sequence) == 1:
        return np.repeat(sequence, target_length, axis=0)

    old_positions = np.linspace(0.0, 1.0, len(sequence))
    new_positions = np.linspace(0.0, 1.0, target_length)

    result = np.empty(
        (target_length, sequence.shape[1]), dtype=np.float32
    )
    for i in range(sequence.shape[1]):
        result[:, i] = np.interp(
            new_positions, old_positions, sequence[:, i]
        )
    return result


def normalize_hand(hand):
    if len(hand) != LANDMARKS_PER_HAND:
        raise ValueError("Each hand must have exactly 21 landmarks")

    points = []
    for point in hand:
        xyz = [point.get(axis) for axis in ("x", "y", "z")]
        if any(
            not isinstance(v, (int, float)) or not np.isfinite(v)
            for v in xyz
        ):
            raise ValueError("Landmarks must have finite x, y, z values")
        points.append(xyz)

    points = np.asarray(points, dtype=np.float32)

    # Make wrist (landmark 0) the origin.
    points -= points[0].copy()

    # Scale by the largest wrist-relative distance.
    # If the hand is degenerate, keep zeros rather than divide by zero.
    scale = float(np.linalg.norm(points, axis=1).max())
    if scale > 1e-6:
        points /= scale

    return points


def frame_to_features(frame):
    hands = frame.get("hands", [])
    if len(hands) > 2:
        raise ValueError("Expected at most two hands per frame")

    slots = np.zeros((2, LANDMARKS_PER_HAND, COORDS_PER_POINT),
                     dtype=np.float32)
    presence = np.zeros(2, dtype=np.float32)

    for hand_index, hand in enumerate(hands):
        slots[hand_index] = normalize_hand(hand)
        presence[hand_index] = 1.0

    return slots.reshape(-1), presence


def process_sample(sample):
    frames = sample.get("frames", [])
    if len(frames) < 2:
        raise ValueError(
            f"Sample {sample.get('id')} has fewer than 2 frames"
            )

    features, masks = [], []
    for frame in frames:
        row, mask = frame_to_features(frame)
        features.append(row)
        masks.append(mask)

    features =  resample_sequence(np.asarray(features, dtype=np.float32))
    masks = resample_sequence(np.asarray(masks, dtype=np.float32))
    masks = (masks >= 0.5).astype(np.float32)

    return {
        "id": sample.get("id"),
        "label": sample.get("label", "UNLABELED"),
        "features": features.tolist(),
        "handPresence": masks.tolist(),
        "originalFrameCount": len(frames),
        "sequenceLength": SEQUENCE_LENGTH,
        "featureCount": int(features.shape[1]),
        "coordinateNormalization": "wrist-relative, scaled by hand extent",
        "isVerifiedISL": sample.get("validation", {}).get(
            "isVerifiedISL", False
        ),
    }


def main():
    parser = argparse.ArgumentParser(
        description="Normalize and resample Silent Voice hand landmarks"
    )
    parser.add_argument("input", help="Exported dataset JSON path")
    parser.add_argument(
        "--output",
        default="training/processed_landmarks.json",
        help="Processed output JSON path",
    )
    args = parser.parse_args()

    with Path(args.input).open("r", encoding="utf-8") as file:
        dataset = json.load(file)

    processed, rejected = [], []
    for sample in dataset.get("samples", []):
        try:
            processed.append(process_sample(sample))
        except (ValueError, TypeError, KeyError) as error:
            rejected.append({
                "id": sample.get("id"),
                "label": sample.get("label", "UNLABELED"),
                "reason": str(error),
            })

    output = {
        "format": "silent-voice-processed-landmarks-v2",
        "sequenceLength": SEQUENCE_LENGTH,
        "featuresPerFrame": FEATURES_PER_FRAME,
        "coordinateNormalization": (
            "Each hand is wrist-relative and scaled independently. "
            "Hand slots retain detection order; left/right identity "
            "is not guaranteed."
        ),
        "sampleCount": len(processed),
        "rejectedCount": len(rejected),
        "note": (
            "Preprocessing output only, not a trained model. "
            "Independent hand scaling removes absolute hand size and "
            "position cues that may be useful for some signs."
        ),
        "samples": processed,
        "rejectedSamples": rejected,
    }

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("w", encoding="utf-8") as file:
        json.dump(output, file, indent=2)

    print(f"Processed samples: {len(processed)}")
    print(f"Rejected samples: {len(rejected)}")
    print(f"Features per frame: {FEATURES_PER_FRAME}")
    print(f"Sequence length: {SEQUENCE_LENGTH}")
    print(f"Output: {output_path.resolve()}")


if __name__ == "__main__":
    main()
