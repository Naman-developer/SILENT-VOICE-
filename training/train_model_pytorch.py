import json
import random
from pathlib import Path

import numpy as np
import torch
from torch import nn
from torch.utils.data import DataLoader, TensorDataset

DATA_PATH = Path("training/processed_landmarks.json")
OUTPUT_DIR = Path("training/model")
SEED = 42
EPOCHS = 60
BATCH_SIZE = 4
LEARNING_RATE = 0.001


class LandmarkClassifier(nn.Module):
    def __init__(self, input_size, num_classes):
        super().__init__()
        self.network = nn.Sequential(
            nn.Linear(input_size, 128),
            nn.ReLU(),
            nn.Dropout(0.25),
            nn.Linear(128, 64),
            nn.ReLU(),
            nn.Dropout(0.15),
            nn.Linear(64, num_classes),
        )

    def forward(self, x):
        return self.network(x.mean(dim=1))


def main():
    random.seed(SEED)
    np.random.seed(SEED)
    torch.manual_seed(SEED)

    if not DATA_PATH.exists():
        raise FileNotFoundError(f"Dataset not found: {DATA_PATH}")

    data = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    samples = [
        s for s in data.get("samples", [])
        if s.get("isVerifiedISL") is True
    ]

    if not samples:
        raise ValueError("No ISL-verified samples are available.")

    labels = sorted({s["label"] for s in samples})
    if len(labels) < 2:
        raise ValueError("At least two verified labels are required.")

    by_label = {label: [] for label in labels}
    for sample in samples:
        features = np.asarray(sample["features"], dtype=np.float32)
        if features.shape != (30, 126) or not np.isfinite(features).all():
            raise ValueError(
                f"Invalid features in sample {sample.get('id')}"
            )
        by_label[sample["label"]].append(sample)

    # Stratified split: each label contributes test recordings.
    rng = random.Random(SEED)
    train_samples, test_samples = [], []

    for label, group in by_label.items():
        if len(group) < 2:
            raise ValueError(
                f"Label {label} needs at least 2 verified samples."
            )
        rng.shuffle(group)
        n_test = max(1, round(len(group) * 0.2))
        test_samples.extend(group[:n_test])
        train_samples.extend(group[n_test:])

    # Keep the saved split reproducible and inspectable.
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    split_path = OUTPUT_DIR / "evaluation_split.json"
    split_info = {
        "seed": SEED,
        "method": "stratified-recording-level-holdout",
        "warning": (
            "Not signer-independent. Samples may share signer or session; "
            "do not interpret as real-world generalization."
        ),
        "train_ids": [str(s.get("id")) for s in train_samples],
        "test_ids": [str(s.get("id")) for s in test_samples],
    }
    split_path.write_text(
        json.dumps(split_info, indent=2), encoding="utf-8"
    )

    label_to_id = {label: i for i, label in enumerate(labels)}

    def make_arrays(items):
        X = np.stack([
            np.asarray(s["features"], dtype=np.float32) for s in items
        ])
        y = np.asarray(
            [label_to_id[s["label"]] for s in items], dtype=np.int64
        )
        return torch.tensor(X), torch.tensor(y)

    X_train, y_train = make_arrays(train_samples)
    X_test, y_test = make_arrays(test_samples)

    loader = DataLoader(
        TensorDataset(X_train, y_train),
        batch_size=BATCH_SIZE,
        shuffle=True,
    )

    model = LandmarkClassifier(126, len(labels))
    optimizer = torch.optim.Adam(model.parameters(), lr=LEARNING_RATE)
    criterion = nn.CrossEntropyLoss()

    for epoch in range(EPOCHS):
        model.train()
        total_loss = 0.0
        for batch_x, batch_y in loader:
            optimizer.zero_grad()
            loss = criterion(model(batch_x), batch_y)
            loss.backward()
            optimizer.step()
            total_loss += loss.item() * len(batch_y)

        if (epoch + 1) % 10 == 0:
            print(
                f"Epoch {epoch + 1}/{EPOCHS} "
                f"loss={total_loss / len(train_samples):.4f}"
            )

    model.eval()
    with torch.no_grad():
        predictions = model(X_test).argmax(dim=1).numpy()

    actual = y_test.numpy()
    accuracy = float(np.mean(predictions == actual))
    confusion = np.zeros((len(labels), len(labels)), dtype=int)
    for a, p in zip(actual, predictions):
        confusion[a, p] += 1

    results = {
        "seed": SEED,
        "method": "stratified-recording-level-holdout",
        "train_count": len(train_samples),
        "test_count": len(test_samples),
        "labels": labels,
        "accuracy": accuracy,
        "confusion_matrix_rows_actual_columns_predicted": confusion.tolist(),
        "predictions": [
            {
                "id": str(sample.get("id")),
                "actual": sample["label"],
                "predicted": labels[int(pred)],
                "correct": sample["label"] == labels[int(pred)],
            }
            for sample, pred in zip(test_samples, predictions)
        ],
        "warning": (
            "Small dataset; split is not signer-independent and cannot "
            "establish reliable real-world ISL recognition."
        ),
    }

    results_path = OUTPUT_DIR / "holdout_results.json"
    results_path.write_text(
        json.dumps(results, indent=2), encoding="utf-8"
    )

    model_path = OUTPUT_DIR / "silent_voice_classifier.pt"
    torch.save(
        {
            "state_dict": model.state_dict(),
            "labels": labels,
            "input_size": 126,
            "sequence_length": 30,
            "architecture": "mean-pool-mlp-v1",
            "seed": SEED,
            "train_ids": split_info["train_ids"],
            "test_ids": split_info["test_ids"],
        },
        model_path,
    )

    print("\nTraining recordings:", len(train_samples))
    print("Held-out recordings:", len(test_samples))
    print("Labels:", labels)
    print("Confusion matrix (rows=actual, columns=predicted):")
    print(confusion)
    print(f"Preliminary holdout accuracy: {accuracy:.1%}")
    print("Saved split:", split_path.resolve())
    print("Saved results:", results_path.resolve())
    print("Saved model:", model_path.resolve())
    print(
        "WARNING: This is a small recording-level test, "
        "not evidence of new-signer or real-world accuracy."
    )


if __name__ == "__main__":
    main()
