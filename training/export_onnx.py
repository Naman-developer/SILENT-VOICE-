from pathlib import Path

import numpy as np
import torch
from torch import nn
import onnx
import onnxruntime as ort


MODEL_PATH = Path("training/model/silent_voice_classifier.pt")
OUTPUT_PATH = Path("public/models/silent_voice_classifier.onnx")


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
    if not MODEL_PATH.exists():
        raise FileNotFoundError(f"Checkpoint not found: {MODEL_PATH}")

    checkpoint = torch.load(
        MODEL_PATH, map_location="cpu", weights_only=True
    )
    labels = checkpoint["labels"]

    model = LandmarkClassifier(
        checkpoint["input_size"], len(labels)
    )
    model.load_state_dict(checkpoint["state_dict"])
    model.eval()

    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)

    dummy = torch.zeros(
        1, checkpoint["sequence_length"], checkpoint["input_size"],
        dtype=torch.float32,
    )

    torch.onnx.export(
        model,
        dummy,
        str(OUTPUT_PATH),
        input_names=["landmarks"],
        output_names=["logits"],
        dynamic_axes={
            "landmarks": {0: "batch_size"},
            "logits": {0: "batch_size"},
        },
        opset_version=17,
        dynamo=False,
    )

    onnx_model = onnx.load(str(OUTPUT_PATH))
    onnx.checker.check_model(onnx_model)

    session = ort.InferenceSession(
        str(OUTPUT_PATH), providers=["CPUExecutionProvider"]
    )

    # Compare PyTorch and ONNX on the same deterministic inputs.
    rng = np.random.default_rng(42)
    test_input = rng.normal(size=(3, 30, 126)).astype(np.float32)

    with torch.no_grad():
        torch_output = model(torch.from_numpy(test_input)).numpy()

    onnx_output = session.run(
        ["logits"], {"landmarks": test_input}
    )[0]

    max_error = float(np.max(np.abs(torch_output - onnx_output)))
    same_predictions = bool(
        np.array_equal(torch_output.argmax(axis=1), onnx_output.argmax(axis=1))
    )

    print("ONNX export:", OUTPUT_PATH.resolve())
    print("Labels:", labels)
    print("Input shape: [batch, 30, 126]")
    print("Output shape:", onnx_output.shape)
    print(f"Maximum absolute logit difference: {max_error:.8f}")
    print("Predictions match:", same_predictions)

    if not same_predictions or max_error > 1e-4:
        raise RuntimeError("ONNX parity check failed.")

    print("ONNX validation passed.")


if __name__ == "__main__":
    main()
