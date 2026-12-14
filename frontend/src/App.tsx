import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, searchLive } from "./api";
import Tree from "./Tree";
import Inspector from "./Inspector";
import Outcome from "./Outcome";
import { pretty } from "./trace";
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
  const [source, setSource] = useState<SourceId>("live");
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
      <header className="masthead">
        <span className="signature">pral-nano</span>
        {source === "live" ? (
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
              placeholder="P -> (Q -> Q)"
              aria-label="Goal"
              spellCheck={false}
            />
            <button type="submit" className="btn" disabled={live.kind === "loading" || !goalInput.trim()}>
              {live.kind === "loading" ? "Running…" : "Run"}
            </button>
          </form>
        ) : (
          <span className="goalform">
            <span className="tag">fixture</span>
            <span className="formula">{loaded?.goal ? pretty(loaded.goal) : "hand-written sample"}</span>
          </span>
        )}
        <select className="source" value={source} onChange={(e) => setSource(e.target.value as SourceId)} aria-label="Source">
          <option value="live">Live search</option>
          {Object.entries(FIXTURES).map(([id, f]) => (
            <option key={id} value={id}>{f.label}</option>
          ))}
        </select>
      </header>
      <main className="canvas">
        {loaded ? (
          <Viewer
            key={source === "live" && live.kind === "ok" ? `live-${live.run}` : source}
            trace={loaded.trace}
            policy={source === "live" ? loaded.policy ?? "unknown" : null}
            baseline={baseline(loaded.goal)}
          />
        ) : live.kind === "error" ? (
          <div className="message error">
            <p>{live.message}</p>
            <p className="muted">Goal <span className="formula">{pretty(live.goal)}</span>. Nothing else is shown in its place.</p>
          </div>
        ) : live.kind === "loading" ? (
          <div className="message">Searching for <span className="formula">{pretty(live.goal)}</span>…</div>
        ) : (
          <div className="message muted">Enter a goal and press Run.</div>
        )}
      </main>
    </div>
  );
}

const SPEEDS = [2, 5, 10, 25, 60]; // events per second

function Viewer({ trace, policy, baseline }: { trace: Trace; policy: string | null; baseline: Baseline }) {
  const N = trace.events.length;
  const layout = useMemo(() => layoutTrace(trace), [trace]);
  const events = useMemo(() => eventByNode(trace), [trace]);
  const fullProof = useMemo(() => proofHighlight(trace), [trace]);
  const proofIds = useMemo(() => (fullProof.size ? [...fullProof] : undefined), [fullProof]);

  // Every new trace replays from the root. step = number of events revealed.
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(N > 0);
  const [speed, setSpeed] = useState(10);
  const [epoch, setEpoch] = useState(0);
  const done = step === N;
  const expanded = useMemo(() => expandedIds(trace, step), [trace, step]);
  const visible = useMemo(() => visibleIds(trace, step), [trace, step]);
  const proof = done ? fullProof : EMPTY;
  const current = !done && step > 0 ? trace.events[step - 1].expand : null;

  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => {
      setStep((s) => {
        const next = Math.min(s + 1, N);
        if (next === N) setPlaying(false);
        return next;
      });
    }, 1000 / speed);
    return () => clearInterval(t);
  }, [playing, speed, N]);

  const [selected, setSelected] = useState<number | null>(null);
  const onSelect = useCallback((id: number) => setSelected(id), []);
  const shown = selected !== null && visible.has(selected) ? selected : null;

  return (
    <div className="viewer">
      <div className="statusline">
        <div className="narration">
          {done ? <Outcome trace={trace} baseline={<BaselineText b={baseline} />} /> : (
            <span className="muted">
              Searching · expansion {step} of {N}
            </span>
          )}
        </div>
        <div className="replay">
          {policy && <span className="muted policy">policy {policy}</span>}
          {playing ? (
            <button className="link" onClick={() => setPlaying(false)}>Pause</button>
          ) : (
            <button className="link" onClick={() => { if (done) setStep(0); setPlaying(true); setEpoch((e) => e + 1); }}>
              {done ? "Replay" : "Play"}
            </button>
          )}
          <button className="link" onClick={() => { setPlaying(false); setStep((s) => Math.min(s + 1, N)); }} disabled={done}>
            Step
          </button>
          <button className="link" onClick={() => { setPlaying(false); setStep(N); }} disabled={done}>
            Skip to end
          </button>
          <select className="speed" value={speed} onChange={(e) => setSpeed(Number(e.target.value))} aria-label="Speed">
            {SPEEDS.map((v) => <option key={v} value={v}>{v}/s</option>)}
          </select>
        </div>
      </div>
      <div className="body">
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
            camera={done ? { kind: "fit", ids: proofIds } : playing ? { kind: "follow", id: current ?? 0 } : null}
            cameraEpoch={epoch}
          />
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
      </div>
    </div>
  );
}

const EMPTY = new Set<number>();

function BaselineText({ b }: { b: Baseline }) {
  if (b.kind === "none") return null;
  if (b.kind === "loading") return <span className="muted">uniform policy: running…</span>;
  if (b.kind === "error") return <span className="muted" title={b.message}>uniform policy: unavailable</span>;
  const n = b.expansions;
  return (
    <span className="muted">
      uniform policy:{" "}
      {b.status === "solved" ? `${n} expansions` : b.status === "cutoff" ? `no proof within ${n}` : `exhausted after ${n}`}
    </span>
  );
}
