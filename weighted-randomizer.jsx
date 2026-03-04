import { useState, useCallback } from "react";

// ─── WEIGHT ENGINE ────────────────────────────────────────────────────────────

function buildWeightMatrix(objects, forms) {
  const n = objects.length;
  const idx = Object.fromEntries(objects.map((o, i) => [o, i]));
  // base affinity matrix: all 1.0
  const matrix = Array.from({ length: n }, () => new Array(n).fill(1.0));

  const MAX_BOOST = 3.0; // top pick boost multiplier
  const MIN_BOOST = 1.2; // last pick boost multiplier

  for (const [submitter, prefs] of Object.entries(forms)) {
    const si = idx[submitter];
    if (si === undefined) continue;
    const total = prefs.length;
    prefs.forEach((target, rank) => {
      const ti = idx[target];
      if (ti === undefined || ti === si) return;
      // linearly interpolate boost from MAX to MIN based on rank
      const t = total === 1 ? 0 : rank / (total - 1);
      const boost = MAX_BOOST - t * (MAX_BOOST - MIN_BOOST);
      matrix[si][ti] *= boost;
      matrix[ti][si] *= boost; // mutual — preference is reciprocated partially
    });
  }
  return { matrix, idx };
}

function weightedGroupShuffle(objects, numGroups, forms) {
  const n = objects.length;
  const groupSize = Math.floor(n / numGroups);
  const extras = n % numGroups;

  const { matrix, idx } = buildWeightMatrix(objects, forms);

  // Score-based greedy placement with randomized seeding
  // 1. Shuffle seeds for each group
  const shuffled = [...objects].sort(() => Math.random() - 0.5);
  const groups = Array.from({ length: numGroups }, (_, i) => [shuffled[i]]);
  const assigned = new Set(groups.flat());

  const remaining = shuffled.filter((o) => !assigned.has(o));

  // 2. For each unassigned object, pick the group it has highest affinity with
  for (const obj of remaining) {
    const oi = idx[obj];
    let bestGroup = -1;
    let bestScore = -Infinity;

    for (let g = 0; g < numGroups; g++) {
      const targetSize = g < extras ? groupSize + 1 : groupSize;
      if (groups[g].length >= targetSize) continue;

      // affinity = sum of weights to current group members + small noise
      const score =
        groups[g].reduce((sum, member) => {
          const mi = idx[member];
          return sum + (matrix[oi]?.[mi] ?? 1);
        }, 0) +
        Math.random() * 0.5; // tie-break noise

      if (score > bestScore) {
        bestScore = score;
        bestGroup = g;
      }
    }
    if (bestGroup !== -1) groups[bestGroup].push(obj);
  }

  return groups;
}

// ─── COMPONENTS ───────────────────────────────────────────────────────────────

const PALETTE = {
  bg: "#0d0d0f",
  surface: "#141418",
  card: "#1a1a20",
  border: "#2a2a35",
  accent: "#c8f060",
  accent2: "#60c8f0",
  accent3: "#f060c8",
  text: "#e8e8ee",
  muted: "#6b6b80",
  danger: "#f06060",
};

const GROUP_COLORS = [
  "#c8f060", "#60c8f0", "#f060c8", "#f0c860", "#60f0c8",
  "#f09060", "#9060f0", "#60f090", "#f06090", "#90f060",
];

function Tag({ label, onRemove, color }) {
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 6,
      padding: "3px 10px 3px 12px", borderRadius: 99,
      background: color + "22", border: `1px solid ${color}55`,
      color: color, fontSize: 13, fontFamily: "'DM Mono', monospace",
      fontWeight: 500,
    }}>
      {label}
      {onRemove && (
        <button onClick={onRemove} style={{
          background: "none", border: "none", cursor: "pointer",
          color: color, fontSize: 16, lineHeight: 1, padding: 0,
          display: "flex", alignItems: "center", opacity: 0.7,
        }}>×</button>
      )}
    </span>
  );
}

function ObjectManager({ objects, setObjects }) {
  const [input, setInput] = useState("");

  const add = () => {
    const names = input.split(",").map(s => s.trim()).filter(Boolean);
    const unique = names.filter(n => !objects.includes(n));
    if (unique.length) setObjects(prev => [...prev, ...unique]);
    setInput("");
  };

  return (
    <section style={{ marginBottom: 32 }}>
      <Label>Objects</Label>
      <p style={{ color: PALETTE.muted, fontSize: 13, margin: "4px 0 12px" }}>
        Enter items to be sorted. Separate multiple with commas.
      </p>
      <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
        <input
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === "Enter" && add()}
          placeholder="Type in Name"
          style={inputStyle}
        />
        <Btn onClick={add} accent>Add</Btn>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {objects.map((o, i) => (
          <Tag key={o} label={o} color={GROUP_COLORS[i % GROUP_COLORS.length]}
            onRemove={() => setObjects(prev => prev.filter(x => x !== o))} />
        ))}
      </div>
    </section>
  );
}

function FormEditor({ objects, forms, setForms }) {
  const [submitter, setSubmitter] = useState("");
  // prefs is an array of selected strings, always has one trailing "" slot
  const [prefs, setPrefs] = useState([""]);

  const removeForm = (name) => {
    setForms(prev => { const next = { ...prev }; delete next[name]; return next; });
  };

  // When submitter changes, reset prefs
  const handleSubmitter = (val) => {
    setSubmitter(val);
    setPrefs([""]);
  };

  // When a pref slot changes
  const handlePref = (index, val) => {
    const next = [...prefs];
    next[index] = val;
    // Trim trailing empty slots beyond the first
    let trimmed = next;
    while (trimmed.length > 1 && trimmed[trimmed.length - 1] === "") {
      trimmed = trimmed.slice(0, -1);
    }
    // If the changed slot is now filled and it was the last slot, add a new empty one
    if (val !== "" && index === trimmed.length - 1) {
      trimmed = [...trimmed, ""];
    }
    setPrefs(trimmed);
  };

  const save = () => {
    const filled = prefs.filter(p => p !== "");
    if (!submitter || filled.length === 0) return;
    setForms(prev => ({ ...prev, [submitter]: filled }));
    setSubmitter("");
    setPrefs([""]);
  };

  const filledPrefs = prefs.filter(p => p !== "");
  const usedInPrefs = new Set([submitter, ...filledPrefs]);
  // Available options for each slot = not submitter, not already chosen in another slot
  const availableFor = (index) =>
    objects.filter(o => o !== submitter && (!filledPrefs.includes(o) || prefs[index] === o));

  return (
    <section style={{ marginBottom: 32 }}>
      <Label>Request Forms</Label>
      <p style={{ color: PALETTE.muted, fontSize: 13, margin: "4px 0 12px" }}>
        Objects can submit preference lists. #1 = strongest pull.
        Lists can be partial — unlisted objects get baseline weight.
      </p>

      {/* existing forms */}
      {Object.entries(forms).length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 16 }}>
          {Object.entries(forms).map(([name, savedPrefs]) => (
            <div key={name} style={{
              background: PALETTE.card, border: `1px solid ${PALETTE.border}`,
              borderRadius: 10, padding: "10px 14px",
              display: "flex", alignItems: "flex-start", gap: 12,
            }}>
              <div style={{ flex: 1 }}>
                <span style={{ color: PALETTE.accent, fontFamily: "'DM Mono', monospace", fontSize: 13, fontWeight: 600 }}>
                  {name}
                </span>
                <span style={{ color: PALETTE.muted, fontSize: 12, margin: "0 8px" }}>prefers →</span>
                <span style={{ color: PALETTE.text, fontSize: 13 }}>
                  {savedPrefs.map((p, i) => (
                    <span key={p}>
                      <span style={{ color: PALETTE.muted, fontSize: 11 }}>{i + 1}. </span>{p}
                      {i < savedPrefs.length - 1 ? ", " : ""}
                    </span>
                  ))}
                </span>
              </div>
              <button onClick={() => removeForm(name)} style={{
                background: "none", border: "none", color: PALETTE.danger,
                cursor: "pointer", fontSize: 18, lineHeight: 1, padding: 0,
              }}>×</button>
            </div>
          ))}
        </div>
      )}

      {/* form builder */}
      {objects.length >= 2 && (
        <div style={{
          background: PALETTE.card, border: `1px solid ${PALETTE.border}`,
          borderRadius: 12, padding: 16,
        }}>
          {/* Submitter row */}
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
            <select
              value={submitter}
              onChange={e => handleSubmitter(e.target.value)}
              style={{ ...inputStyle, flex: "0 0 auto", minWidth: 150 }}
            >
              <option value="">Select submitter…</option>
              {objects.filter(o => !forms[o]).map(o => <option key={o} value={o}>{o}</option>)}
            </select>
            <span style={{ color: PALETTE.muted, fontSize: 13 }}>prefers:</span>
          </div>

          {/* Cascading priority dropdowns */}
          {submitter && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 14 }}>
              {prefs.map((val, i) => {
                const opts = availableFor(i);
                return (
                  <div key={i} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{
                      fontFamily: "'DM Mono', monospace", fontSize: 12,
                      color: val ? PALETTE.accent : PALETTE.muted,
                      minWidth: 22, textAlign: "right", transition: "color 0.2s",
                    }}>
                      {i + 1}.
                    </span>
                    <select
                      value={val}
                      onChange={e => handlePref(i, e.target.value)}
                      style={{
                        ...inputStyle,
                        width: 200,
                        borderColor: val ? PALETTE.accent + "55" : PALETTE.border,
                        color: val ? PALETTE.text : PALETTE.muted,
                        transition: "border-color 0.2s",
                      }}
                    >
                      <option value="">{i === 0 ? "Select 1st priority…" : `Select ${i + 1}${["st","nd","rd"][i] || "th"} priority…`}</option>
                      {opts.map(o => <option key={o} value={o}>{o}</option>)}
                    </select>
                    {val && (
                      <button onClick={() => handlePref(i, "")} style={{
                        background: "none", border: "none", color: PALETTE.muted,
                        cursor: "pointer", fontSize: 16, padding: 0, lineHeight: 1,
                      }}>×</button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <Btn onClick={save} accent={!!submitter && filledPrefs.length > 0}>Save Form</Btn>
        </div>
      )}
    </section>
  );
}

function ResultGroups({ groups, groupNames }) {
  return (
    <div style={{
      display: "grid",
      gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))",
      gap: 12, marginTop: 20,
    }}>
      {groups.map((group, gi) => {
        const color = GROUP_COLORS[gi % GROUP_COLORS.length];
        return (
          <div key={gi} style={{
            background: PALETTE.card,
            border: `1px solid ${color}44`,
            borderTop: `3px solid ${color}`,
            borderRadius: 12, padding: 16,
            animation: "fadeUp 0.4s ease both",
            animationDelay: `${gi * 60}ms`,
          }}>
            <div style={{
              fontFamily: "'DM Mono', monospace", fontSize: 11,
              color, letterSpacing: "0.1em", textTransform: "uppercase",
              marginBottom: 10, fontWeight: 600,
            }}>
              {groupNames[gi] || `Group ${gi + 1}`}
            </div>
            {group.map((obj, oi) => (
              <div key={obj} style={{
                padding: "6px 10px", borderRadius: 6,
                background: oi % 2 === 0 ? "#ffffff08" : "transparent",
                color: PALETTE.text, fontSize: 14,
                fontFamily: "'DM Mono', monospace",
              }}>
                {obj}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

// ─── MAIN APP ─────────────────────────────────────────────────────────────────

export default function App() {
  const [objects, setObjects] = useState([]);
  const [numGroups, setNumGroups] = useState(3);
  const [forms, setForms] = useState({});
  const [groups, setGroups] = useState(null);
  const [groupNames, setGroupNames] = useState({});
  const [runs, setRuns] = useState(0);
  const [tab, setTab] = useState("setup");

  const handleObjects = useCallback((updater) => {
    setObjects(updater);
    setGroups(null);
  }, []);

  const randomize = () => {
    if (objects.length < numGroups) return;
    const result = weightedGroupShuffle(objects, numGroups, forms);
    setGroups(result);
    setRuns(r => r + 1);
    setTab("results");
  };

  const valid = objects.length >= numGroups && numGroups >= 2;

  return (
    <div style={{
      minHeight: "100vh", background: PALETTE.bg, color: PALETTE.text,
      fontFamily: "'DM Sans', sans-serif",
      padding: "0 0 60px",
    }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500;600&family=DM+Sans:wght@300;400;500;600&family=Syne:wght@700;800&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        ::-webkit-scrollbar { width: 6px; } ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: #333; border-radius: 3px; }
        select option { background: #1a1a20; }
        @keyframes fadeUp {
          from { opacity: 0; transform: translateY(12px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>

      {/* Header */}
      <header style={{
        borderBottom: `1px solid ${PALETTE.border}`,
        padding: "24px 32px 20px",
        display: "flex", alignItems: "flex-end", justifyContent: "space-between",
        flexWrap: "wrap", gap: 12,
      }}>
        <div>
          <div style={{
            fontFamily: "'Syne', sans-serif", fontSize: 28, fontWeight: 800,
            letterSpacing: "-0.02em",
            background: `linear-gradient(135deg, ${PALETTE.accent}, ${PALETTE.accent2})`,
            WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
          }}>
            SORTEX
          </div>
          <div style={{ color: PALETTE.muted, fontSize: 13, marginTop: 2 }}>
            Weighted randomizer engine
          </div>
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          {["setup", "forms", "results"].map(t => (
            <button key={t} onClick={() => setTab(t)} style={{
              background: tab === t ? PALETTE.accent + "18" : "transparent",
              border: `1px solid ${tab === t ? PALETTE.accent + "66" : PALETTE.border}`,
              color: tab === t ? PALETTE.accent : PALETTE.muted,
              padding: "6px 16px", borderRadius: 8, cursor: "pointer",
              fontFamily: "'DM Mono', monospace", fontSize: 12,
              textTransform: "uppercase", letterSpacing: "0.08em",
              transition: "all 0.2s",
            }}>{t}</button>
          ))}
        </div>
      </header>

      <div style={{ maxWidth: 820, margin: "0 auto", padding: "32px 24px 0" }}>

        {/* SETUP TAB */}
        {tab === "setup" && (
          <div style={{ animation: "fadeUp 0.3s ease" }}>
            <ObjectManager objects={objects} setObjects={handleObjects} />

            <section style={{ marginBottom: 32 }}>
              <Label>Group Configuration</Label>
              <div style={{ display: "flex", alignItems: "center", gap: 16, marginTop: 12 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ color: PALETTE.muted, fontSize: 13, marginBottom: 6 }}>
                    Number of groups
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <input
                      type="range" min={2} max={Math.max(2, Math.floor(objects.length / 2))}
                      value={numGroups}
                      onChange={e => setNumGroups(Number(e.target.value))}
                      style={{ flex: 1, accentColor: PALETTE.accent }}
                    />
                    <span style={{
                      fontFamily: "'DM Mono', monospace", fontSize: 20,
                      color: PALETTE.accent, minWidth: 32, textAlign: "center",
                    }}>{numGroups}</span>
                  </div>
                </div>
                <div style={{
                  background: PALETTE.card, border: `1px solid ${PALETTE.border}`,
                  borderRadius: 10, padding: "10px 16px", fontSize: 13, color: PALETTE.muted,
                  lineHeight: 1.6, minWidth: 160,
                }}>
                  <div><span style={{ color: PALETTE.text }}>{objects.length}</span> objects</div>
                  <div><span style={{ color: PALETTE.text }}>{numGroups}</span> groups</div>
                  <div>~<span style={{ color: PALETTE.text }}>{Math.ceil(objects.length / numGroups)}</span> per group</div>
                </div>
              </div>
            </section>

            {/* Group naming */}
            <section style={{ marginBottom: 32 }}>
              <Label>Group Names <span style={{ color: PALETTE.muted, fontWeight: 400, fontSize: 12 }}>(optional)</span></Label>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: 8, marginTop: 10 }}>
                {Array.from({ length: numGroups }, (_, i) => (
                  <input
                    key={i}
                    value={groupNames[i] || ""}
                    onChange={e => setGroupNames(prev => ({ ...prev, [i]: e.target.value }))}
                    placeholder={`Group ${i + 1}`}
                    style={{ ...inputStyle, fontSize: 13 }}
                  />
                ))}
              </div>
            </section>

            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <button
                onClick={randomize}
                disabled={!valid}
                style={{
                  background: valid ? PALETTE.accent : PALETTE.border,
                  color: valid ? "#0d0d0f" : PALETTE.muted,
                  border: "none", borderRadius: 10,
                  padding: "12px 28px", fontSize: 15, fontWeight: 600,
                  cursor: valid ? "pointer" : "not-allowed",
                  fontFamily: "'Syne', sans-serif", letterSpacing: "0.02em",
                  transition: "all 0.2s",
                }}
              >
                ⚡ Randomize
              </button>
              {!valid && objects.length < numGroups && (
                <span style={{ color: PALETTE.danger, fontSize: 13 }}>
                  Need at least {numGroups} objects for {numGroups} groups
                </span>
              )}
            </div>
          </div>
        )}

        {/* FORMS TAB */}
        {tab === "forms" && (
          <div style={{ animation: "fadeUp 0.3s ease" }}>
            {objects.length < 2 ? (
              <EmptyState message="Add at least 2 objects in Setup to create request forms." />
            ) : (
              <>
                <FormEditor objects={objects} forms={forms} setForms={setForms} />
                {Object.keys(forms).length > 0 && (
                  <WeightPreview objects={objects} forms={forms} />
                )}
                <div style={{ marginTop: 24 }}>
                  <Btn onClick={randomize} accent={valid}>⚡ Randomize Now</Btn>
                </div>
              </>
            )}
          </div>
        )}

        {/* RESULTS TAB */}
        {tab === "results" && (
          <div style={{ animation: "fadeUp 0.3s ease" }}>
            {!groups ? (
              <EmptyState message="Run the randomizer from Setup to see results here." />
            ) : (
              <>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
                  <div style={{ color: PALETTE.muted, fontSize: 13 }}>
                    Run #{runs} — {objects.length} objects → {numGroups} groups
                    {Object.keys(forms).length > 0 && (
                      <span style={{ color: PALETTE.accent, marginLeft: 8 }}>
                        ✦ {Object.keys(forms).length} weight form{Object.keys(forms).length > 1 ? "s" : ""} applied
                      </span>
                    )}
                  </div>
                  <Btn onClick={randomize}>↺ Re-roll</Btn>
                </div>
                <ResultGroups groups={groups} groupNames={groupNames} />
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── WEIGHT PREVIEW HEATMAP ───────────────────────────────────────────────────

function WeightPreview({ objects, forms }) {
  const { matrix } = buildWeightMatrix(objects, forms);
  const max = Math.max(...matrix.flat().filter((_, i) => {
    const row = Math.floor(i / objects.length);
    const col = i % objects.length;
    return row !== col;
  }));

  return (
    <section>
      <Label>Affinity Heatmap</Label>
      <p style={{ color: PALETTE.muted, fontSize: 13, margin: "4px 0 12px" }}>
        Brighter = stronger pull to share a group.
      </p>
      <div style={{ overflowX: "auto" }}>
        <table style={{ borderCollapse: "collapse", fontSize: 11, fontFamily: "'DM Mono', monospace" }}>
          <thead>
            <tr>
              <td style={{ padding: "4px 8px" }}></td>
              {objects.map(o => (
                <th key={o} style={{
                  padding: "4px 6px", color: PALETTE.muted, fontWeight: 500,
                  maxWidth: 60, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                }}>
                  {o.length > 6 ? o.slice(0, 5) + "…" : o}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {objects.map((row, ri) => (
              <tr key={row}>
                <td style={{ padding: "4px 8px", color: PALETTE.muted, whiteSpace: "nowrap" }}>
                  {row.length > 8 ? row.slice(0, 7) + "…" : row}
                </td>
                {objects.map((col, ci) => {
                  const val = matrix[ri][ci];
                  const norm = ri === ci ? 0 : (val - 1) / Math.max(max - 1, 0.01);
                  const r = Math.round(200 * norm);
                  const g = Math.round(240 * norm);
                  const b = Math.round(96 * norm);
                  const bg = ri === ci
                    ? "#ffffff08"
                    : `rgba(${r}, ${g}, ${b}, ${0.15 + norm * 0.7})`;
                  return (
                    <td key={col} title={`${row}↔${col}: ${val.toFixed(2)}×`} style={{
                      width: 32, height: 32, textAlign: "center",
                      background: bg, border: "1px solid #ffffff08",
                      color: norm > 0.5 ? "#0d0d0f" : PALETTE.muted,
                      fontSize: 9,
                    }}>
                      {ri !== ci && val > 1.05 ? val.toFixed(1) : ""}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ─── UTILS ────────────────────────────────────────────────────────────────────

function Label({ children }) {
  return (
    <div style={{
      fontFamily: "'DM Mono', monospace", fontSize: 11, fontWeight: 600,
      color: PALETTE.accent2, letterSpacing: "0.1em", textTransform: "uppercase",
    }}>{children}</div>
  );
}

function Btn({ children, onClick, accent }) {
  return (
    <button onClick={onClick} style={{
      background: accent ? PALETTE.accent + "18" : "transparent",
      border: `1px solid ${accent ? PALETTE.accent + "66" : PALETTE.border}`,
      color: accent ? PALETTE.accent : PALETTE.muted,
      padding: "8px 18px", borderRadius: 8, cursor: "pointer",
      fontFamily: "'DM Mono', monospace", fontSize: 13,
      transition: "all 0.15s",
    }}>{children}</button>
  );
}

function EmptyState({ message }) {
  return (
    <div style={{
      textAlign: "center", padding: "60px 20px",
      color: PALETTE.muted, fontSize: 14,
    }}>
      <div style={{ fontSize: 32, marginBottom: 12 }}>◎</div>
      {message}
    </div>
  );
}

const inputStyle = {
  background: PALETTE.surface,
  border: `1px solid ${PALETTE.border}`,
  borderRadius: 8, color: PALETTE.text,
  padding: "9px 12px", fontSize: 14,
  outline: "none", width: "100%",
  fontFamily: "'DM Sans', sans-serif",
  transition: "border-color 0.2s",
};
