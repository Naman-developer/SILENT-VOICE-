import { useEffect, useRef, useState } from "react";
import { saveSample } from "../features/dataset/database";
import {
  DrawingUtils,
  HandLandmarker,
  FilesetResolver,
} from "@mediapipe/tasks-vision";
import {
  frameToFeatures,
  predictSign,
  type HandFrame,
  type SignPrediction,
} from "../core/signInference";

type HandTrackerProps = {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  active: boolean;
};

type LandmarkPoint = { x: number; y: number; z: number };

type CapturedFrame = {
  timestampMs: number;
  hands: LandmarkPoint[][];
};

export default function HandTracker({ videoRef, active }: HandTrackerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState("Preparing hand tracking...");
  const [handCount, setHandCount] = useState(0);
  const [label, setLabel] = useState("HELLO");
  const [recording, setRecording] = useState(false);
  const [frameCount, setFrameCount] = useState(0);
  const [prediction, setPrediction] = useState<SignPrediction | null>(null);
  const [predictionStatus, setPredictionStatus] = useState(
    "Waiting for hand movement",
  );

  const recordingRef = useRef(false);
  const framesRef = useRef<CapturedFrame[]>([]);
  const captureStartRef = useRef(0);
  const lastCaptureRef = useRef(0);

  // The inference buffer is separate from the dataset-capture buffer.
  const inferenceFramesRef = useRef<Float32Array[]>([]);
  const lastInferenceCaptureRef = useRef(0);
  const lastPredictionRef = useRef(0);
  const predictionBusyRef = useRef(false);
  const lastSpokenSignRef = useRef("");
  const lastSpokenTimeRef = useRef(0);

  useEffect(() => {
    if (!active) {
      setStatus("Camera is off");
      setHandCount(0);
      setPrediction(null);
      setPredictionStatus("Turn on the camera to try sign recognition");
      inferenceFramesRef.current = [];
      lastInferenceCaptureRef.current = 0;
      recordingRef.current = false;
      setRecording(false);
      return;
    }

    let cancelled = false;
    let landmarker: HandLandmarker | null = null;
    let animationId = 0;
    let lastVideoTime = -1;

    inferenceFramesRef.current = [];
    lastInferenceCaptureRef.current = 0;
    lastPredictionRef.current = 0;
    setPrediction(null);
    setPredictionStatus("Collecting 30 hand frames…");

    async function initialize() {
      try {
        setStatus("Loading hand tracking model...");

        const vision = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
        const tracker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
            delegate: "GPU",
          },
          runningMode: "VIDEO",
          numHands: 2,
          minHandDetectionConfidence: 0.5,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });

        if (cancelled) {
          tracker.close();
          return;
        }

        landmarker = tracker;
        setStatus("Show your hand to the camera");

        const render = () => {
          if (cancelled) return;

          const video = videoRef.current;
          const canvas = canvasRef.current;
          const context = canvas?.getContext("2d");

          if (
            !video ||
            !canvas ||
            !context ||
            video.readyState < 2 ||
            video.videoWidth === 0
          ) {
            animationId = requestAnimationFrame(render);
            return;
          }

          if (
            canvas.width !== video.videoWidth ||
            canvas.height !== video.videoHeight
          ) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
          }

          context.clearRect(0, 0, canvas.width, canvas.height);

          if (video.currentTime !== lastVideoTime && landmarker) {
            lastVideoTime = video.currentTime;

            const results = landmarker.detectForVideo(video, performance.now());
            const drawing = new DrawingUtils(context);

            for (const landmarks of results.landmarks) {
              drawing.drawConnectors(
                landmarks,
                HandLandmarker.HAND_CONNECTIONS,
                { color: "#63e6be", lineWidth: 4 },
              );
              drawing.drawLandmarks(landmarks, {
                color: "#ffffff",
                fillColor: "#168a70",
                lineWidth: 2,
                radius: 4,
              });
            }

            setHandCount(results.landmarks.length);
            setStatus(
              results.landmarks.length > 0
                ? `${results.landmarks.length} hand${results.landmarks.length > 1 ? "s" : ""} detected`
                : "Show your hand to the camera",
            );

            const now = performance.now();

            // Run the experimental classifier on a rolling sequence of 30 frames.
            // Frames are sampled at about 10 Hz, matching the capture pipeline.
            if (
              results.landmarks.length > 0 &&
              now - lastInferenceCaptureRef.current >= 100
            ) {
              try {
                const hands: HandFrame = results.landmarks.map((hand) =>
                  hand.map((point) => ({
                    x: point.x,
                    y: point.y,
                    z: point.z,
                  })),
                );

                inferenceFramesRef.current.push(frameToFeatures(hands));
                if (inferenceFramesRef.current.length > 30) {
                  inferenceFramesRef.current.shift();
                }
                lastInferenceCaptureRef.current = now;

                if (inferenceFramesRef.current.length < 30) {
                  setPredictionStatus(
                    `Collecting hand frames… ${inferenceFramesRef.current.length}/30`,
                  );
                } else if (
                  !predictionBusyRef.current &&
                  now - lastPredictionRef.current >= 700
                ) {
                  predictionBusyRef.current = true;
                  lastPredictionRef.current = now;
                  setPredictionStatus("Running experimental model…");

                  void predictSign([...inferenceFramesRef.current])
                    .then((result) => {
                      if (cancelled) return;

                      setPrediction(result);
                      setPredictionStatus("Experimental model prediction");

                      const spokenText = {
                        HELLO: "Hello",
                        THANK_YOU: "Thank you",
                      }[result.label];

                      const speechNow = Date.now();
                      if (
                        spokenText &&
                        "speechSynthesis" in window &&
                        (result.label !== lastSpokenSignRef.current ||
                          speechNow - lastSpokenTimeRef.current > 3000)
                      ) {
                        const utterance = new SpeechSynthesisUtterance(spokenText);
                        utterance.lang = "en-IN";
                        utterance.rate = 0.9;

                        window.speechSynthesis.speak(utterance);
                        lastSpokenSignRef.current = result.label;
                        lastSpokenTimeRef.current = speechNow;
                      }
                    })
                    .catch((error) => {
                      if (cancelled) return;
                      console.error("Sign prediction failed:", error);
                      setPredictionStatus(
                        "Could not run the sign model. Check the browser console.",
                      );
                    })
                    .finally(() => {
                      predictionBusyRef.current = false;
                    });
                }
              } catch (error) {
                console.error(
                  "Could not prepare landmarks for prediction:",
                  error,
                );
                setPredictionStatus("Could not prepare hand landmarks");
              }
            }

            // Preserve the original dataset recording behavior.
            if (
              recordingRef.current &&
              results.landmarks.length > 0 &&
              now - lastCaptureRef.current >= 100
            ) {
              framesRef.current.push({
                timestampMs: Math.round(now - captureStartRef.current),
                hands: results.landmarks.map((hand) =>
                  hand.map((point) => ({
                    x: point.x,
                    y: point.y,
                    z: point.z,
                  })),
                ),
              });
              lastCaptureRef.current = now;
              setFrameCount(framesRef.current.length);
            }
          }

          animationId = requestAnimationFrame(render);
        };

        animationId = requestAnimationFrame(render);
      } catch (error) {
        if (cancelled) return;
        console.error("MediaPipe initialization failed:", error);
        setStatus(
          "Could not load hand tracking. Check your internet connection and reload.",
        );
      }
    }

    void initialize();

    return () => {
      cancelled = true;
      recordingRef.current = false;
      cancelAnimationFrame(animationId);
      landmarker?.close();
    };
  }, [active, videoRef]);

  function startCapture() {
    if (!active) return;
    framesRef.current = [];
    setFrameCount(0);
    captureStartRef.current = performance.now();
    lastCaptureRef.current = 0;
    recordingRef.current = true;
    setRecording(true);
  }

  async function stopCapture() {
    recordingRef.current = false;
    setRecording(false);

    const frames = framesRef.current;
    const safeLabel =
      label.trim().toUpperCase().replace(/[^A-Z0-9_-]+/g, "_") ||
      "UNLABELED";

    if (frames.length < 15) {
      setStatus(
        `Capture rejected: only ${frames.length} frames. Record at least 15 frames and try again.`,
      );
      return;
    }

    const invalidFrames = frames.filter(
      (frame) =>
        !Array.isArray(frame.hands) ||
        frame.hands.length === 0 ||
        frame.hands.some(
          (hand) =>
            !Array.isArray(hand) ||
            hand.length !== 21 ||
            hand.some(
              (point) =>
                !Number.isFinite(point.x) ||
                !Number.isFinite(point.y) ||
                !Number.isFinite(point.z),
            ),
        ),
    );

    if (invalidFrames.length > 0) {
      setStatus(
        `Capture rejected: ${invalidFrames.length} frames have invalid landmarks. Please record again.`,
      );
      return;
    }

    if (frames.length < 30) {
      setStatus(
        `Warning: ${frames.length} frames captured. Recommended minimum is 30. Saving for review.`,
      );
    }

    try {
      await saveSample({
        label: safeLabel,
        capturedAt: new Date().toISOString(),
        frameCount: frames.length,
        frames: [...frames],
        videoSaved: false,
      });

      setStatus(
        frames.length < 30
          ? `Saved ${frames.length} frames for ${safeLabel}. Needs review: fewer than 30 frames.`
          : `Saved ${frames.length} frames for ${safeLabel}. Basic validation passed.`,
      );
    } catch (error) {
      console.error("Could not save sample:", error);
      setStatus("Local save failed. You can still download the JSON backup.");
    }
  }

  function downloadCapture() {
    if (framesRef.current.length === 0) {
      setStatus("No frames captured yet. Show your hand and record again.");
      return;
    }

    const safeLabel =
      label.trim().toUpperCase().replace(/[^A-Z0-9_-]+/g, "_") || "UNLABELED";

    const payload = {
      format: "silent-voice-landmarks-v1",
      label: safeLabel,
      capturedAt: new Date().toISOString(),
      coordinateSystem: "MediaPipe normalized hand landmarks (x, y, z)",
      videoSaved: false,
      frameCount: framesRef.current.length,
      frames: framesRef.current,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `silent-voice-${safeLabel.toLowerCase()}-${Date.now()}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          pointerEvents: "none",
          transform: "scaleX(-1)",
        }}
      />

      <div role="status" style={{ marginTop: 8, fontSize: 13, color: "#267b69" }}>
        {status}
        {handCount > 0 ? " · Tracking landmarks" : ""}
      </div>

      <section
        aria-live="polite"
        aria-label="Experimental sign recognition"
        style={{
          marginTop: 12,
          padding: 12,
          border: "1px solid #dbeae5",
          borderRadius: 10,
          textAlign: "left",
        }}
      >
        <strong>Experimental sign recognition</strong>
        <p style={{ margin: "8px 0 4px", fontSize: 18, fontWeight: 600 }}>
          {prediction ? prediction.label.replaceAll("_", " ") : "No prediction yet"}
        </p>
        <p style={{ fontSize: 12, color: "#687a76", margin: 0 }}>
          {prediction
            ? `Model score: ${(prediction.confidence * 100).toFixed(1)}%`
            : predictionStatus}
        </p>
        <p style={{ fontSize: 11, color: "#687a76", lineHeight: 1.5, marginBottom: 0 }}>
          Supports HELLO and THANK_YOU only. Scores are experimental, not verified
          translation confidence.
        </p>
      </section>

      <section
        aria-label="Landmark data capture"
        style={{
          marginTop: 16,
          padding: 14,
          border: "1px solid #dbeae5",
          borderRadius: 12,
          textAlign: "left",
        }}
      >
        <strong style={{ display: "block", marginBottom: 8 }}>
          Sign data capture
        </strong>

        <label htmlFor="sign-label" style={{ display: "block", fontSize: 12, marginBottom: 5 }}>
          Sign label
        </label>
        <input
          id="sign-label"
          value={label}
          onChange={(event) => setLabel(event.target.value)}
          disabled={recording}
          placeholder="e.g. HELLO"
          maxLength={40}
          style={{
            boxSizing: "border-box",
            width: "100%",
            padding: "9px 10px",
            border: "1px solid #cbdcd6",
            borderRadius: 8,
            marginBottom: 10,
          }}
        />

        <p style={{ fontSize: 12, color: "#687a76", margin: "0 0 10px" }}>
          {recording
            ? `Recording ${frameCount} frames. Perform one sign clearly.`
            : `${frameCount} frames captured. Record a short example of one sign.`}
        </p>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {!recording ? (
            <button
              type="button"
              onClick={startCapture}
              disabled={!active}
              style={{
                padding: "9px 12px",
                border: 0,
                borderRadius: 8,
                background: active ? "#286e62" : "#9aa8a4",
                color: "white",
                cursor: active ? "pointer" : "not-allowed",
              }}
            >
              Start capture
            </button>
          ) : (
            <button
              type="button"
              onClick={stopCapture}
              style={{
                padding: "9px 12px",
                border: 0,
                borderRadius: 8,
                background: "#a33b3b",
                color: "white",
                cursor: "pointer",
              }}
            >
              Stop capture
            </button>
          )}

          <button
            type="button"
            onClick={downloadCapture}
            disabled={recording || frameCount === 0}
            style={{
              padding: "9px 12px",
              border: "1px solid #cbdcd6",
              borderRadius: 8,
              background: "white",
              color: "#244d44",
              cursor: recording || frameCount === 0 ? "not-allowed" : "pointer",
            }}
          >
            Download JSON
          </button>
        </div>

        <p style={{ fontSize: 11, color: "#687a76", lineHeight: 1.5, margin: "10px 0 0" }}>
          Only detected hand coordinates are included. No camera video is saved.
          Each recording is one example, not a trained sign recognizer.
        </p>
      </section>
    </div>
  );
}
