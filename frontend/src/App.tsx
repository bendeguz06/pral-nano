import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, searchLive } from "./api";
import Tree from "./Tree";
import Inspector from "./Inspector";
import Outcome from "./Outcome";
import { FIXTURES, UNIFORM_BASELINE, type SourceId } from "./sources";
import { eventByNode, expandedIds, layoutTrace, proofHighlight, uniformBaseline, visibleIds, type Trace } from "./trace";

type Loaded = { trace: Trace; goal: string | null; policy: string | null; fixture: boolean };
type Live =
  | { kind: "idle" }
  | { kind: "loading"; goal: string }
  | { kind: "error"; goal: string; message: string }
  | { kind: "ok"; goal: string; trace: Trace; policy: string | null; run: number };

const DEFAULT_GOAL = "P -> P";

/** Uniform-policy result for the same goal: from a real fixture, a live uniform run, or nothing. */
type Baseline =
  | { kind: "none" }
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ok"; status: Trace["status"]; expansions: number; from: "fixture" | "live" };

export default function App() {
  const [source, setSource] = useState<SourceId>("solved");
  const [live, setLive] = useState<Live>({ kind: "idle" });
  const [goalInput, setGoalInput] = useState(DEFAULT_GOAL);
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

  // Live uniform run for goals without a uniform fixture (AGENTS.md: "policy": "uniform").
  const [liveBaseline, setLiveBaseline] = useState<Baseline>({ kind: "none" });
  const liveRun = live.kind === "ok" ? live.run : null;
  const liveGoal = live.kind === "ok" ? live.goal : null;
  useEffect(() => {
    if (liveRun === null || liveGoal === null || uniformBaseline(liveGoal, UNIFORM_BASELINE) !== null) {
      setLiveBaseline({ kind: "none" });
      return;
    }
    const ctl = new AbortController();
    setLiveBaseline({ kind: "loading" });
    searchLive(liveGoal, 7, 256, ctl.signal, "uniform").then(
      (r) => setLiveBaseline({ kind: "ok", status: r.trace.status, expansions: r.trace.events.length, from: "live" }),
      (e) => !ctl.signal.aborted && setLiveBaseline({ kind: "error", message: String(e?.message ?? e) }),
    );
    return () => ctl.abort();
  }, [liveRun, liveGoal]);

  useEffect(() => {
    if (source === "live" && live.kind === "idle") runLive(DEFAULT_GOAL);
  }, [source, live.kind, runLive]);

  const baseline = (goal: string | null): Baseline => {
    const n = uniformBaseline(goal, UNIFORM_BASELINE);
    if (n !== null) return { kind: "ok", status: "solved", expansions: n, from: "fixture" };
    return source === "live" ? liveBaseline : { kind: "none" };
  };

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
          <form
            className="goalform"
            onSubmit={(e) => {
              e.preventDefault();
              if (goalInput.trim()) runLive(goalInput.trim());
            }}
          >
            <input
              value={goalInput}
              onChange={(e) => setGoalInput(e.target.value)}
              placeholder="Goal, e.g. P -> (Q -> Q)"
              aria-label="Goal"
              spellCheck={false}
            />
            <button type="submit" disabled={live.kind === "loading" || !goalInput.trim()}>
              {live.kind === "loading" ? "Searching…" : "Search"}
            </button>
          </form>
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
            <Field label="Expansions">
              {loaded.trace.events.length}
              <BaselineText b={baseline(loaded.goal)} />
            </Field>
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
          <div className="empty">
            Searching for <code>{live.kind === "loading" ? live.goal : DEFAULT_GOAL}</code> at localhost:8000…
          </div>
        )}
      </main>
    </div>
  );
}

function BaselineText({ b }: { b: Baseline }) {
  if (b.kind === "none") return null;
  if (b.kind === "loading") return <span className="cmp">· uniform: running…</span>;
  if (b.kind === "error") return <span className="cmp" title={b.message}>· uniform: unavailable</span>;
  const n = b.expansions;
  const src = b.from === "fixture" ? "fixture" : "live";
  if (b.status === "solved")
    return <span className="cmp" title={`uniform policy, ${src}`}>· uniform policy: <b>{n}</b></span>;
  return (
    <span className="cmp" title={`uniform policy, ${src}`}>
      · uniform policy: {b.status === "cutoff" ? `no proof within ${n}` : `exhausted after ${n}, no proof`}
    </span>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <span className="field">
      <span className="label">{label}</span> {children}
    </span>
  );
}

const SPEEDS = [1, 2, 5, 10, 25, 60]; // events per second

function Viewer({ trace }: { trace: Trace }) {
  const N = trace.events.length;
  const layout = useMemo(() => layoutTrace(trace), [trace]);
  const events = useMemo(() => eventByNode(trace), [trace]);
  const fullProof = useMemo(() => proofHighlight(trace), [trace]);

  // Replay: null shows the whole trace; k shows the state after the first k events.
  const [step, setStep] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(10);
  const upTo = step ?? N;
  const done = upTo === N;
  const expanded = useMemo(() => expandedIds(trace, upTo), [trace, upTo]);
  const visible = useMemo(() => visibleIds(trace, upTo), [trace, upTo]);
  const proof = done ? fullProof : EMPTY;
  const current = step !== null && upTo > 0 ? trace.events[upTo - 1].expand : null;

  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => {
      setStep((s) => {
        const next = Math.min((s ?? 0) + 1, N);
        if (next === N) setPlaying(false);
        return next;
      });
    }, 1000 / speed);
    return () => clearInterval(t);
  }, [playing, speed, N]);

  const play = () => {
    if (step === null || step === N) setStep(0);
    setPlaying(true);
  };
  const stepOnce = () => {
    setPlaying(false);
    setStep((s) => (s === null || s === N ? 1 : s + 1));
  };
  const reset = () => {
    setPlaying(false);
    setStep(0);
  };

  const [selected, setSelected] = useState<number | null>(null);
  const onSelect = useCallback((id: number) => setSelected(id), []);
  const shown = selected !== null && visible.has(selected) ? selected : null;

  return (
    <>
      <div className="stage">
        <Tree
          trace={trace}
          layout={layout}
          expanded={expanded}
          visible={visible}
          current={current}
          selected={shown}
          proof={proof}
          proofOk={trace.proof?.verified ?? false}
          onSelect={onSelect}
        />
        {done && <Outcome trace={trace} />}
        <div className="replay">
          <button onClick={reset} title="Reset to the root">⏮ Reset</button>
          {playing ? (
            <button onClick={() => setPlaying(false)}>⏸ Pause</button>
          ) : (
            <button onClick={play}>▶ Play</button>
          )}
          <button onClick={stepOnce}>Step ▸</button>
          <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} title="Events per second">
            {SPEEDS.map((v) => (
              <option key={v} value={v}>{v}/s</option>
            ))}
          </select>
          <span className="counter">
            event {upTo} / {N}
          </span>
          {step !== null && (
            <button onClick={() => { setPlaying(false); setStep(null); }}>Show all</button>
          )}
        </div>
      </div>
      {shown !== null && (
        <Inspector
          trace={trace}
          id={shown}
          event={expanded.has(shown) ? events.get(shown) : undefined}
          isProofEnd={done && trace.proof?.node_ids.at(-1) === shown}
          onClose={() => setSelected(null)}
        />
      )}
    </>
  );
}

const EMPTY = new Set<number>();
