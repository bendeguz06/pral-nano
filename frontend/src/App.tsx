import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, searchLive } from "./api";
import Tree from "./Tree";
import Inspector from "./Inspector";
import Outcome from "./Outcome";
import { FIXTURES, type SourceId } from "./sources";
import { eventByNode, expandedIds, layoutTrace, proofHighlight, type Trace } from "./trace";

type Loaded = { trace: Trace; goal: string | null; policy: string | null; fixture: boolean };
type Live =
  | { kind: "idle" }
  | { kind: "loading"; goal: string }
  | { kind: "error"; goal: string; message: string }
  | { kind: "ok"; goal: string; trace: Trace; policy: string | null; run: number };

const LIVE_GOAL = "P -> P";

export default function App() {
  const [source, setSource] = useState<SourceId>("solved");
  const [live, setLive] = useState<Live>({ kind: "idle" });
  const abort = useRef<AbortController>();
  const runs = useRef(0);

  const runLive = useCallback(async (goal: string) => {
    abort.current?.abort();
    const ctl = (abort.current = new AbortController());
    setLive({ kind: "loading", goal });
    try {
      const r = await searchLive(goal, 7, 256, ctl.signal);
      setLive({ kind: "ok", goal, ...r, run: ++runs.current });
    } catch (e) {
      if (ctl.signal.aborted) return;
      setLive({ kind: "error", goal, message: e instanceof ApiError ? e.message : String(e) });
    }
  }, []);

  useEffect(() => {
    if (source === "live" && live.kind === "idle") runLive(LIVE_GOAL);
  }, [source, live.kind, runLive]);

  const loaded: Loaded | null =
    source !== "live" ? { ...FIXTURES[source], fixture: true } :
    live.kind === "ok" ? { trace: live.trace, goal: live.goal, policy: live.policy, fixture: false } :
    null;

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">pral-nano</span>
        <select value={source} onChange={(e) => setSource(e.target.value as SourceId)}>
          {Object.entries(FIXTURES).map(([id, f]) => (
            <option key={id} value={id}>{f.label}</option>
          ))}
          <option value="live">Live API (localhost:8000)</option>
        </select>
        {source === "live" && (
          <button onClick={() => runLive(LIVE_GOAL)} disabled={live.kind === "loading"}>
            {live.kind === "loading" ? "Searching…" : "Run search"}
          </button>
        )}
        {loaded?.fixture && <span className="badge fixture">FIXTURE</span>}
        {source === "live" && <span className="badge live">LIVE</span>}
        {source === "live" && live.kind !== "idle" ? (
          <Field label="Goal"><code>{live.goal}</code></Field>
        ) : (
          loaded && <Field label="Goal">{loaded.goal ? <code>{loaded.goal}</code> : "none (hand-written sample)"}</Field>
        )}
        {loaded && (
          <>
            <Field label="Status">
              <span className={`status ${loaded.trace.status}`}>{loaded.trace.status}</span>
            </Field>
            <Field label="Expansions">{loaded.trace.events.length}</Field>
            <Field label="Policy">
              {loaded.policy ?? (
                <span className="warn" title="The API must list X-Policy in CORS expose_headers">
                  unknown (X-Policy header not readable)
                </span>
              )}
            </Field>
          </>
        )}
      </header>
      <main className="canvas">
        {loaded ? (
          <Viewer key={source === "live" && live.kind === "ok" ? `live-${live.run}` : source} trace={loaded.trace} />
        ) : live.kind === "error" ? (
          <div className="empty error">
            <h2>Live search failed</h2>
            <p>{live.message}</p>
            <p className="muted">Goal: <code>{live.goal}</code>. No fixture data is shown in its place.</p>
          </div>
        ) : (
          <div className="empty">Searching for <code>{LIVE_GOAL}</code> at localhost:8000…</div>
        )}
      </main>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <span className="field">
      <span className="label">{label}</span> {children}
    </span>
  );
}

function Viewer({ trace }: { trace: Trace }) {
  const layout = useMemo(() => layoutTrace(trace), [trace]);
  const expanded = useMemo(() => expandedIds(trace), [trace]);
  const events = useMemo(() => eventByNode(trace), [trace]);
  const proof = useMemo(() => proofHighlight(trace), [trace]);
  const [selected, setSelected] = useState<number | null>(null);
  const onSelect = useCallback((id: number) => setSelected(id), []);
  return (
    <>
      <div className="stage">
        <Tree
          trace={trace}
          layout={layout}
          expanded={expanded}
          selected={selected}
          proof={proof}
          proofOk={trace.proof?.verified ?? false}
          onSelect={onSelect}
        />
        <Outcome trace={trace} />
      </div>
      {selected !== null && (
        <Inspector
          trace={trace}
          id={selected}
          event={expanded.has(selected) ? events.get(selected) : undefined}
          isProofEnd={trace.proof?.node_ids.at(-1) === selected}
          onClose={() => setSelected(null)}
        />
      )}
    </>
  );
}
