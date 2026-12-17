import * as ort from "onnxruntime-web";

const MODEL_URL = "/models/silent_voice_classifier.onnx";
const SEQUENCE_LENGTH = 30;
const FEATURES_PER_FRAME = 126;
const LANDMARKS_PER_HAND = 21;

export type LandmarkPoint = { x: number; y: number; z: number };
export type HandFrame = LandmarkPoint[][];

export type SignPrediction = {
  label: string;
  confidence: number;
};

let sessionPromise: Promise<ort.InferenceSession> | null = null;

function getSession(): Promise<ort.InferenceSession> {
  if (!sessionPromise) {
    sessionPromise = ort.InferenceSession.create(MODEL_URL, {
      executionProviders: ["wasm"],
    }).catch((error) => {
      sessionPromise = null;
      throw error;
    });
  }
  return sessionPromise;
}

function normalizeHand(hand: LandmarkPoint[]): number[] {
  if (hand.length !== LANDMARKS_PER_HAND) {
    throw new Error("Each hand must have 21 landmarks.");
  }

  const points = hand.map((point) => [point.x, point.y, point.z]);

  if (points.some((point) => point.some((v) => !Number.isFinite(v)))) {
    throw new Error("Hand landmarks contain invalid coordinates.");
  }

  const wrist = [...points[0]];
  for (const point of points) {
    point[0] -= wrist[0];
    point[1] -= wrist[1];
    point[2] -= wrist[2];
  }

  let scale = 0;
  for (const point of points) {
    scale = Math.max(
      scale,
      Math.hypot(point[0], point[1], point[2]),
    );
  }

  if (scale > 1e-6) {
    for (const point of points) {
      point[0] /= scale;
      point[1] /= scale;
      point[2] /= scale;
    }
  }

  return points.flat();
}

export function frameToFeatures(hands: HandFrame): Float32Array {
  if (hands.length > 2) {
    throw new Error("Expected at most two hands.");
  }

  const features = new Float32Array(FEATURES_PER_FRAME);

  hands.forEach((hand, index) => {
    const normalized = normalizeHand(hand);
    features.set(normalized, index * LANDMARKS_PER_HAND * 3);
  });

  return features;
}

function resampleFrames(frames: Float32Array[]): Float32Array {
  if (frames.length === 0) {
    throw new Error("At least one frame is required.");
  }

  const output = new Float32Array(
    SEQUENCE_LENGTH * FEATURES_PER_FRAME,
  );

  for (let target = 0; target < SEQUENCE_LENGTH; target++) {
    const position = (target * (frames.length - 1)) / (SEQUENCE_LENGTH - 1);

    const left = Math.floor(position);
    const right = Math.min(left + 1, frames.length - 1);
    const fraction = position - left;

    for (let feature = 0; feature < FEATURES_PER_FRAME; feature++) {
      const a = frames[left][feature];
      const b = frames[right][feature];
      output[target * FEATURES_PER_FRAME + feature] =
        a + (b - a) * fraction;
    }
  }

  return output;
}

export async function predictSign(
  frames: Float32Array[],
): Promise<SignPrediction> {
  if (frames.length < 2) {
    throw new Error("Collect at least two frames before predicting.");
  }

  const session = await getSession();
  const inputData = resampleFrames(frames);

  const tensor = new ort.Tensor("float32", inputData, [
    1,
    SEQUENCE_LENGTH,
    FEATURES_PER_FRAME,
  ]);

  const outputs = await session.run({ landmarks: tensor });
  const logits = outputs.logits?.data;

  if (!logits || logits.length !== 2) {
    throw new Error("Unexpected model output. Expected two class scores.");
  }

  const scores = Array.from(logits, Number);
  const maxScore = Math.max(...scores);
  const exponentials = scores.map((score) => Math.exp(score - maxScore));
  const sum = exponentials.reduce((total, value) => total + value, 0);
  const probabilities = exponentials.map((value) => value / sum);

  const labels = ["HELLO", "THANK_YOU"];
  const bestIndex = probabilities[0] >= probabilities[1] ? 0 : 1;

  return {
    label: labels[bestIndex],
    confidence: probabilities[bestIndex],
  };
}


