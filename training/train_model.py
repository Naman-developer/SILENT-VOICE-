
import json
import argparse
from pathlib import Path
from collections import Counter


def main():
    parser = argparse.ArgumentParser(
        description="Check whether the Silent Voice dataset is ready for training"
    )
    parser.add_argument(
        "--input",
        default="training/processed_landmarks.json",
        help="Path to preprocessed landmark JSON",
    )
    parser.add_argument(
        "--min-samples-per-label",
        type=int,
        default=15,
        help="Minimum examples per sign before training",
    )
    args = parser.parse_args()

    path = Path(args.input)
    if not path.exists():
        raise SystemExit(
            f"Dataset not found: {path}. Run preprocess_landmarks.py first."
        )

    with path.open("r", encoding="utf-8") as file:
        dataset = json.load(file)

    samples = dataset.get("samples", [])
    counts = Counter(
        sample.get("label", "UNLABELED") for sample in samples
    )

    print("Silent Voice training readiness report")
    print("-" * 40)
    print(f"Processed samples: {len(samples)}")
    print(f"Unique labels: {len(counts)}")
    print(f"Sequence length: {dataset.get('sequenceLength')}")
    print(f"Features per frame: {dataset.get('featuresPerFrame')}")
    print("\nSamples per label:")

    for label, count in sorted(counts.items()):
        print(f"  {label}: {count}")

    problems = []

    if len(samples) == 0:
        problems.append("No processed samples found.")

    if len(counts) < 2:
        problems.append(
            "At least two different labels are needed for classification."
        )

    underfilled = {
        label: count
        for label, count in counts.items()
        if count < args.min_samples_per_label
    }
    if underfilled:
        problems.append(
            f"Labels below the minimum of {args.min_samples_per_label} "
            f"samples: {underfilled}"
        )

    unverified = sum(
        not sample.get("isVerifiedISL", False) for sample in samples
    )
    if unverified:
        problems.append(
            f"{unverified} samples are not marked as ISL-verified."
        )

    print("\nReadiness:")
    if problems:
        print("NOT READY FOR MODEL TRAINING")
        for problem in problems:
            print(f"- {problem}")
    else:
        print(
            "Basic data checks passed. This does not guarantee "
            "generalization or reliable recognition."
        )

    print(
        "\nNo model was trained and no accuracy score was calculated."
    )


if __name__ == "__main__":
    main()
