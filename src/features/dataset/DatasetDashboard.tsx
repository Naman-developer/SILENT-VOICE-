
import { useCallback, useEffect, useState } from "react";
import {
  clearSamples,
  deleteSample,
  getSamples,
  updateSampleVerification,
  type SignSample,
} from "./database";

export default function DatasetDashboard() {
  const [samples, setSamples] = useState<SignSample[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reviewer, setReviewer] = useState("");
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setSamples(await getSamples());
    } catch (err) {
      console.error(err);
      setError("Could not read the local dataset.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const labelCounts = samples.reduce<Record<string, number>>(
    (counts, sample) => {
      counts[sample.label] = (counts[sample.label] ?? 0) + 1;
      return counts;
    },
    {},
  );

  const verifiedCount = samples.filter(
    (sample) => sample.isVerifiedISL === true,
  ).length;

  async function removeSample(id: number) {
    if (!window.confirm("Delete this sample permanently?")) return;
    try {
      await deleteSample(id);
      await refresh();
    } catch (err) {
      console.error(err);
      setError("Could not delete this sample.");
    }
  }

  async function removeAll() {
    if (!window.confirm("Delete every saved sample? This cannot be undone.")) {
      return;
    }
    try {
      await clearSamples();
      await refresh();
    } catch (err) {
      console.error(err);
      setError("Could not clear the dataset.");
    }
  }

  async function setVerification(sample: SignSample, verified: boolean) {
    if (sample.id === undefined) return;

    if (verified && !reviewer.trim()) {
      setError("Enter the reviewer's name before verifying a sample.");
      return;
    }

    if (
      verified &&
      !window.confirm(
        `Confirm that a fluent ISL reviewer checked this ${sample.label} sample and confirmed its label?`,
      )
    ) {
      return;
    }

    setBusyId(sample.id);
    setError("");

    try {
      await updateSampleVerification(
        sample.id,
        verified,
        reviewer,
        notes[sample.id] ?? sample.verificationNotes ?? "",
      );
      await refresh();
    } catch (err) {
      console.error(err);
      setError("Could not update verification status.");
    } finally {
      setBusyId(null);
    }
  }

  function exportDataset() {
    const exportedSamples = samples.map((sample) => {
      const frames = sample.frames ?? [];
      const emptyHandFrames = frames.filter(
        (frame) => !frame.hands || frame.hands.length === 0,
      ).length;

      const invalidLandmarkFrames = frames.filter(
        (frame) =>
          !Array.isArray(frame.hands) ||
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
      ).length;

      const landmarkCount = frames.reduce(
        (total, frame) =>
          total +
          (frame.hands ?? []).reduce(
            (handTotal, hand) => handTotal + (hand?.length ?? 0),
            0,
          ),
        0,
      );

      const issues: string[] = [];
      if (frames.length < 15) {
        issues.push("Too short: fewer than 15 frames");
      } else if (frames.length < 30) {
        issues.push("Needs review: fewer than 30 frames");
      }
      if (emptyHandFrames > 0) {
        issues.push(`${emptyHandFrames} frames have no detected hands`);
      }
      if (invalidLandmarkFrames > 0) {
        issues.push(`${invalidLandmarkFrames} frames have invalid landmarks`);
      }
      if (sample.frameCount !== frames.length) {
        issues.push("Frame count does not match stored frames");
      }

      return {
        id: sample.id,
        label: sample.label,
        capturedAt: sample.capturedAt,
        frameCount: frames.length,
        landmarkCount,
        validation: {
          status: issues.length === 0 ? "basic_checks_passed" : "needs_review",
          issues,
          isVerifiedISL: sample.isVerifiedISL === true,
          verifiedBy: sample.isVerifiedISL ? sample.verifiedBy ?? "" : "",
          verificationNotes: sample.verificationNotes ?? "",
        },
        videoSaved: false,
        frames,
      };
    });

    const payload = {
      format: "silent-voice-training-dataset-v2",
      exportedAt: new Date().toISOString(),
      sampleCount: exportedSamples.length,
      totalFrames: exportedSamples.reduce(
        (total, sample) => total + sample.frameCount,
        0,
      ),
      totalLandmarks: exportedSamples.reduce(
        (total, sample) => total + sample.landmarkCount,
        0,
      ),
      note:
        "Basic validation is not proof of correct ISL execution. Only samples actually reviewed by a fluent ISL signer should be marked verified.",
      samples: exportedSamples,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "silent-voice-training-dataset-v2.json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section style={sectionStyle}>
      <div style={headerStyle}>
        <div>
          <p style={{ margin: 0, color: "#52877b", fontSize: 12 }}>
            DATA COLLECTION
          </p>
          <h2 style={{ margin: "6px 0" }}>Dataset dashboard</h2>
          <p style={{ margin: 0, color: "#71817d" }}>
            Manage and review locally saved sign examples.
          </p>
        </div>
        <button onClick={() => void refresh()}>Refresh</button>
      </div>

      {error && <p role="alert" style={{ color: "#b42318" }}>{error}</p>}

      <div style={statsStyle}>
        <div style={statStyle}>
          <strong>{samples.length}</strong>
          <span>Total samples</span>
        </div>
        <div style={statStyle}>
          <strong>{Object.keys(labelCounts).length}</strong>
          <span>Unique labels</span>
        </div>
        <div style={statStyle}>
          <strong>{samples.reduce((total, sample) => total + sample.frameCount, 0)}</strong>
          <span>Total frames</span>
        </div>
        <div style={statStyle}>
          <strong>{verifiedCount}/{samples.length}</strong>
          <span>ISL reviewed</span>
        </div>
      </div>

      <h3>Samples by sign</h3>
      {Object.keys(labelCounts).length === 0 ? (
        <p style={mutedStyle}>No saved samples yet. Record a sign, then refresh.</p>
      ) : (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {Object.entries(labelCounts).sort(([a], [b]) => a.localeCompare(b))
            .map(([label, count]) => (
              <span key={label} style={chipStyle}>{label}: {count}</span>
            ))}
        </div>
      )}

      <h3 style={{ marginTop: 24 }}>ISL review</h3>
      <p style={mutedStyle}>
        Review each recording with a fluent ISL signer before marking it verified.
        Verification confirms the sign label, not just that the landmarks are valid.
      </p>
      <label style={fieldStyle}>
        Reviewer name
        <input
          value={reviewer}
          onChange={(event) => setReviewer(event.target.value)}
          placeholder="Name of the fluent ISL reviewer"
          style={inputStyle}
        />
      </label>

      <h3 style={{ marginTop: 24 }}>Saved recordings</h3>
      {loading ? (
        <p>Loading local samples…</p>
      ) : samples.length === 0 ? (
        <p>No recordings to display.</p>
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          {samples.map((sample) => (
            <div key={sample.id} style={sampleStyle}>
              <div style={{ flex: "1 1 240px" }}>
                <strong>{sample.label}</strong>
                <div style={mutedStyle}>
                  {sample.frameCount} frames · {new Date(sample.capturedAt).toLocaleString()}
                </div>
                <div style={mutedStyle}>Camera video not saved</div>
                <p style={{ margin: "8px 0", fontSize: 13 }}>
                  {sample.isVerifiedISL
                    ? `Verified by ${sample.verifiedBy || "reviewer"}`
                    : "Not ISL-verified"}
                </p>
                <label style={fieldStyle}>
                  Review notes
                  <textarea
                    value={
                      sample.id === undefined
                        ? ""
                        : notes[sample.id] ?? sample.verificationNotes ?? ""
                    }
                    onChange={(event) => {
                      if (sample.id !== undefined) {
                        setNotes((previous) => ({
                          ...previous,
                          [sample.id!]: event.target.value,
                        }));
                      }
                    }}
                    placeholder="Optional notes about this sample"
                    rows={2}
                    style={inputStyle}
                  />
                </label>
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {sample.id !== undefined && (
                  <>
                    <button
                      disabled={busyId === sample.id}
                      onClick={() => void setVerification(sample, !sample.isVerifiedISL)}
                    >
                      {busyId === sample.id
                        ? "Saving…"
                        : sample.isVerifiedISL
                          ? "Mark unverified"
                          : "Confirm ISL verified"}
                    </button>
                    <button onClick={() => void removeSample(sample.id!)}>
                      Delete
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <div style={actionsStyle}>
        <button onClick={exportDataset} disabled={samples.length === 0}>
          Export dataset JSON
        </button>
        <button onClick={() => void removeAll()} disabled={samples.length === 0}>
          Clear all samples
        </button>
      </div>

      <p style={{ ...mutedStyle, marginTop: 16 }}>
        Samples stay in this browser&apos;s local IndexedDB until deleted or browser
        data is cleared. Export a backup before clearing them.
      </p>
    </section>
  );
}

const sectionStyle = {
  marginTop: 24,
  padding: 24,
  border: "1px solid #dce9e5",
  borderRadius: 16,
  background: "#fff",
  color: "#19352f",
};

const headerStyle = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  flexWrap: "wrap" as const,
  gap: 12,
};

const statsStyle = {
  display: "flex",
  gap: 12,
  flexWrap: "wrap" as const,
  margin: "20px 0",
};

const statStyle = {
  display: "grid",
  gap: 4,
  minWidth: 110,
  padding: 16,
  background: "#f0f7f4",
  borderRadius: 12,
};

const chipStyle = {
  padding: "7px 10px",
  borderRadius: 20,
  background: "#eaf5f0",
  fontSize: 13,
};

const mutedStyle = {
  color: "#71817d",
  fontSize: 13,
};

const fieldStyle = {
  display: "grid",
  gap: 6,
  marginTop: 10,
  fontSize: 13,
};

const inputStyle = {
  boxSizing: "border-box" as const,
  width: "100%",
  padding: 10,
  border: "1px solid #cbd8d3",
  borderRadius: 8,
  font: "inherit",
};

const sampleStyle = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "flex-start",
  gap: 14,
  flexWrap: "wrap" as const,
  padding: 14,
  border: "1px solid #e3ece8",
  borderRadius: 10,
};

const actionsStyle = {
  display: "flex",
  gap: 10,
  flexWrap: "wrap" as const,
  marginTop: 24,
};
