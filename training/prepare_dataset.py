
import json
import argparse
import math
from pathlib import Path


MIN_FRAMES = 30


def validate_sample(sample):
    issues = []
    frames = sample.get("frames", [])

    if len(frames) < MIN_FRAMES:
        issues.append(
            f"Only {len(frames)} frames; recommend at least {MIN_FRAMES}"
        )

    for frame_index, frame in enumerate(frames):
        hands = frame.get("hands", [])

        if not hands:
            issues.append(f"Frame {frame_index} has no hands")
            continue

        if len(hands) > 2:
            issues.append(
                f"Frame {frame_index} has more than two hands"
            )

        for hand_index, hand in enumerate(hands):
            if len(hand) != 21:
                issues.append(
                    f"Frame {frame_index}, hand {hand_index}: "
                    f"expected 21 landmarks, got {len(hand)}"
                )
                continue

            for point_index, point in enumerate(hand):
                for axis in ("x", "y", "z"):
                    value = point.get(axis)
                    if (
                        not isinstance(value, (int, float))
                        or isinstance(value, bool)
                        or not math.isfinite(value)
                    ):
                        issues.append(
                            f"Frame {frame_index}, hand {hand_index}, "
                            f"point {point_index}: invalid {axis}"
                        )
                        break

    return issues


def main():
    parser = argparse.ArgumentParser(
        description="Validate Silent Voice landmark dataset JSON"
    )
    parser.add_argument("input", help="Path to exported dataset JSON")
    parser.add_argument(
        "--output",
        default="training/validated_dataset.json",
        help="Output report path",
    )
    args = parser.parse_args()

    input_path = Path(args.input)
    output_path = Path(args.output)

    with input_path.open("r", encoding="utf-8") as file:
        dataset = json.load(file)

    report_samples = []
    valid_count = 0

    for sample in dataset.get("samples", []):
        issues = validate_sample(sample)
        structurally_valid = not any(
            "expected 21 landmarks" in issue
            or "invalid " in issue
            or "has no hands" in issue
            or "more than two hands" in issue
            for issue in issues
        )

        if structurally_valid:
            valid_count += 1

        # Preserve the original sample, including its complete frames.
        # Add validation metadata without replacing the landmark data.
        report_sample = dict(sample)
        report_sample["structurallyValid"] = structurally_valid
        report_sample["needsReview"] = bool(issues)
        report_sample["issues"] = issues
        report_sample["validation"] = {
            **sample.get("validation", {}),
            "isVerifiedISL": (
                sample.get("validation", {}).get("isVerifiedISL")
                is True
            ),
        }
        report_samples.append(report_sample)

    report = {
        "format": "silent-voice-validated-dataset-v2",
        "inputFile": str(input_path),
        "sampleCount": len(report_samples),
        "structurallyValidCount": valid_count,
        "reviewRequiredCount": sum(
            item["needsReview"] for item in report_samples
        ),
        "note": (
            "Structural checks do not verify sign correctness. "
            "Review samples needing attention before model training."
        ),
        "samples": report_samples,
    }

    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("w", encoding="utf-8") as file:
        json.dump(report, file, indent=2)

    print(f"Samples checked: {len(report_samples)}")
    print(f"Structurally valid: {valid_count}")
    print(f"Samples needing review: {report['reviewRequiredCount']}")
    print(f"Report saved to: {output_path.resolve()}")


if __name__ == "__main__":
    main()
