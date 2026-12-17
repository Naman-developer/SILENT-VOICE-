
import { useEffect, useMemo, useState } from "react";
import { getSamples } from "./database";

const TARGET_PER_SIGN = 15;

// Starter vocabulary — expand this to match your approved ISL list.
const VOCABULARY = [
  "HELLO",
  "THANK_YOU",
  "YES",
  "NO",
  "PLEASE",
  "SORRY",
  "HELP",
  "WATER",
  "FOOD",
  "HOME",
  "FRIEND",
  "FAMILY",
  "MOTHER",
  "FATHER",
  "GOOD",
  "BAD",
  "STOP",
  "GO",
  "COME",
  "WAIT",
  "NAME",
  "I",
  "YOU",
  "WE",
  "WHAT",
  "WHERE",
  "WHEN",
  "WHO",
  "HOW",
  "WHY",
  "TODAY",
  "TOMORROW",
  "YESTERDAY",
  "MORNING",
  "NIGHT",
  "HAPPY",
  "SAD",
  "TIRED",
  "SICK",
  "HUNGRY",
  "THIRSTY",
  "HOT",
  "COLD",
  "MORE",
  "LESS",
  "FINISHED",
  "NEED",
  "WANT",
  "LIKE",
  "UNDERSTAND",
  "LEARN",
  "TEACH",
  "WORK",
  "SCHOOL",
  "DOCTOR",
  "BATHROOM",
  "PHONE",
  "MONEY",
  "TIME",
  "ONE",
  "TWO",
  "THREE",
  "FOUR",
  "FIVE",
  "SIX",
];

export default function VocabularyTracker() {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function refresh() {
    setLoading(true);
    setError("");

    try {
      const samples = await getSamples();
      const next: Record<string, number> = {};

      for (const sample of samples) {
        const label = sample.label.trim().toUpperCase();
        next[label] = (next[label] ?? 0) + 1;
      }

      setCounts(next);
    } catch (err) {
      console.error(err);
      setError("Could not load sample counts.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  const filtered = useMemo(
    () =>
      VOCABULARY.filter((sign) =>
        sign.replaceAll("_", " ").includes(search.trim().toUpperCase()),
      ),
    [search],
  );

  const totalCollected = VOCABULARY.reduce(
    (sum, sign) => sum + Math.min(counts[sign] ?? 0, TARGET_PER_SIGN),
    0,
  );

  const completed = VOCABULARY.filter(
    (sign) => (counts[sign] ?? 0) >= TARGET_PER_SIGN,
  ).length;

  return (
    <section
      style={{
        marginTop: 24,
        padding: 24,
        border: "1px solid #dce9e5",
        borderRadius: 16,
        background: "#fff",
        color: "#19352f",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div>
          <p style={{ margin: 0, color: "#52877b", fontSize: 12 }}>
            SIGN LIBRARY
          </p>
          <h2 style={{ margin: "6px 0" }}>Vocabulary progress</h2>
          <p style={{ margin: 0, color: "#71817d" }}>
            Target: {TARGET_PER_SIGN} recordings per sign
          </p>
        </div>

        <button onClick={() => void refresh()}>Refresh counts</button>
      </div>

      <div
        style={{
          display: "flex",
          gap: 12,
          flexWrap: "wrap",
          margin: "20px 0",
        }}
      >
        <div style={statStyle}>
          <strong>{completed} / {VOCABULARY.length}</strong>
          <span>Signs at target</span>
        </div>
        <div style={statStyle}>
          <strong>{totalCollected} / {VOCABULARY.length * TARGET_PER_SIGN}</strong>
          <span>Target examples collected</span>
        </div>
      </div>

      <div
        style={{
          height: 8,
          background: "#eaf1ee",
          borderRadius: 8,
          overflow: "hidden",
        }}
      >
        <div
          style={{
            height: "100%",
            width: `${(totalCollected / (VOCABULARY.length * TARGET_PER_SIGN)) * 100}%`,
            background: "#287565",
            transition: "width 200ms",
          }}
        />
      </div>

      <input
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder="Search signs…"
        aria-label="Search vocabulary"
        style={{
          width: "100%",
          boxSizing: "border-box",
          padding: 12,
          margin: "20px 0 12px",
          border: "1px solid #dce9e5",
          borderRadius: 10,
          fontSize: 15,
        }}
      />

      {error && <p role="alert">{error}</p>}
      {loading ? (
        <p>Loading vocabulary…</p>
      ) : (
        <div style={{ display: "grid", gap: 10 }}>
          {filtered.map((sign) => {
            const count = counts[sign] ?? 0;
            const progress = Math.min(count / TARGET_PER_SIGN, 1);

            return (
              <div
                key={sign}
                style={{
                  padding: 12,
                  border: "1px solid #e3ece8",
                  borderRadius: 10,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 8,
                    flexWrap: "wrap",
                  }}
                >
                  <strong>{sign.replaceAll("_", " ")}</strong>
                  <span style={{ color: "#71817d", fontSize: 13 }}>
                    {count} / {TARGET_PER_SIGN}
                    {count >= TARGET_PER_SIGN ? " · Target reached" : ""}
                  </span>
                </div>

                <div
                  style={{
                    height: 6,
                    background: "#eaf1ee",
                    borderRadius: 6,
                    overflow: "hidden",
                    marginTop: 9,
                  }}
                >
                  <div
                    style={{
                      height: "100%",
                      width: `${progress * 100}%`,
                      background: count >= TARGET_PER_SIGN ? "#287565" : "#79b6a5",
                    }}
                  />
                </div>
              </div>
            );
          })}

          {filtered.length === 0 && <p>No matching signs found.</p>}
        </div>
      )}

      <p style={{ fontSize: 12, color: "#71817d", marginTop: 16 }}>
        Counts reflect saved recordings, not recognition accuracy. Confirm each
        sign's meaning and execution with a fluent ISL signer before using it
        for training.
      </p>
    </section>
  );
}

const statStyle = {
  display: "grid",
  gap: 4,
  minWidth: 140,
  padding: 16,
  background: "#f0f7f4",
  borderRadius: 12,
};
