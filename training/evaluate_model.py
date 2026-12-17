
import json
from pathlib import Path

import numpy as np
import torch
from torch import nn
from sklearn.metrics import classification_report, confusion_matrix

DATA_PATH = Path("training/processed_landmarks.json")
MODEL_PATH = Path("training/model/silent_voice_classifier.pt")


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
    checkpoint = torch.load(
        MODEL_PATH, map_location="cpu", weights_only=True
    )
    labels = checkpoint["labels"]

    data = json.loads(DATA_PATH.read_text(encoding="utf-8"))
    samples = [
        s for s in data.get("samples", [])
        if s.get("isVerifiedISL") is True
    ]

    X, y = [], []
    for sample in samples:
        features = np.asarray(sample["features"], dtype=np.float32)
        if features.shape != (30, 126):
            continue
        if sample["label"] not in labels:
            continue
        X.append(features)
        y.append(labels.index(sample["label"]))

    if not X:
        raise ValueError("No compatible verified samples found.")

    model = LandmarkClassifier(126, len(labels))
    model.load_state_dict(checkpoint["state_dict"])
    model.eval()

    with torch.no_grad():
        predictions = model(torch.tensor(np.stack(X))).argmax(dim=1).numpy()

    print("WARNING: This evaluates on the training dataset,")
    print("not on unseen samples. It is NOT a generalization score.\n")
    print("Samples evaluated:", len(y))
    print("\nConfusion matrix (rows=actual, columns=predicted):")
    print(confusion_matrix(y, predictions, labels=list(range(len(labels)))))
    print("\nPer-class report:")
    print(classification_report(
        y, predictions,
        labels=list(range(len(labels))),
        target_names=labels,
        zero_division=0,
    ))


if __name__ == "__main__":
    main()
