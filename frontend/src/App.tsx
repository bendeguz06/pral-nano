import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, checkGoal, searchLive, toAscii } from "./api";
import Composer, { type CheckState } from "./Keyboard";
import Tree from "./Tree";
import Inspector from "./Inspector";
import Outcome, { type Baseline } from "./Outcome";
import Settings, { DEFAULT_SETTINGS, type SettingsValue } from "./Settings";
import { ACTION_INFO } from "./actions";
import { FIXTURES, UNIFORM_BASELINE } from "./sources";
import { ACTIONS, eventByNode, expandedIds, exploredIds, layoutTrace, pretty, proofHighlight, uniformBaseline, type Trace } from "./trace";

type Live =
  | { kind: "idle" }
  | { kind: "loading"; goal: string }
  | { kind: "error"; goal: string; message: string }
  | { kind: "ok"; goal: string; trace: Trace; policy: string | null; run: number };

export default function App() {
  const [settings, setSettings] = useState<SettingsValue>(DEFAULT_SETTINGS);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [goalInput, setGoalInput] = useState("");
  const [live, setLive] = useState<Live>({ kind: "idle" });
  const abort = useRef<AbortController>();
  const runs = useRef(0);
  const isLive = settings.source === "live";

  // Python (core.parse + a truth table) says whether the goal is well formed and provable, as you type.
  const [check, setCheck] = useState<CheckState>({ kind: "empty" });
  useEffect(() => {
    if (!goalInput.trim()) return setCheck({ kind: "empty" });
    const ctl = new AbortController();
    const t = setTimeout(() => {
      setCheck({ kind: "checking" });
      checkGoal(goalInput, ctl.signal).then(
        (c) => setCheck({ kind: "done", check: c }),
        (e) => !ctl.signal.aborted && setCheck({ kind: "error", message: String(e?.message ?? e) }),
      );
    }, 180);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [goalInput]);

  const run = useCallback(async () => {
    const goal = goalInput.trim();
    if (!goal) return;
    abort.current?.abort();
    const ctl = (abort.current = new AbortController());
    try {
      const c = await checkGoal(goal, ctl.signal);
      setCheck({ kind: "done", check: c });
      if (!c.ok) return;
      const ascii = toAscii(goal);
      setLive({ kind: "loading", goal: ascii });
      const r = await searchLive(ascii, settings.horizon, settings.budget, ctl.signal, settings.policy);
      setLive({ kind: "ok", goal: ascii, ...r, run: ++runs.current });
    } catch (e) {
      if (ctl.signal.aborted) return;
      setLive({ kind: "error", goal, message: e instanceof ApiError ? e.message : String(e) });
    }
  }, [goalInput, settings.horizon, settings.budget, settings.policy]);

  // Uniform-guessing count for the same goal: a saved run for P -> P, otherwise a live uniform search.
  const [liveBaseline, setLiveBaseline] = useState<Baseline>({ kind: "none" });
  const okRun = live.kind === "ok" ? live : null;
  useEffect(() => {
    if (!okRun || !settings.compare || okRun.policy === "uniform") return setLiveBaseline({ kind: "none" });
    const known = settings.horizon === 7 && settings.budget === 256 ? uniformBaseline(okRun.goal, UNIFORM_BASELINE) : null;
    if (known !== null) return setLiveBaseline({ kind: "ok", status: "solved", expansions: known });
    const ctl = new AbortController();
    setLiveBaseline({ kind: "loading" });
    searchLive(okRun.goal, settings.horizon, settings.budget, ctl.signal, "uniform").then(
      (r) => setLiveBaseline({ kind: "ok", status: r.trace.status, expansions: r.trace.events.length }),
      (e) => !ctl.signal.aborted && setLiveBaseline({ kind: "error", message: String(e?.message ?? e) }),
    );
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [okRun?.run, settings.compare]);

  const shown = isLive
    ? okRun && { trace: okRun.trace, policy: okRun.policy, key: `live-${okRun.run}`, baseline: liveBaseline }
    : (() => {
        const f = FIXTURES[settings.source as keyof typeof FIXTURES];
        const n = settings.compare ? uniformBaseline(f.goal, UNIFORM_BASELINE) : null;
        return {
          trace: f.trace, policy: f.policy, key: settings.source,
          baseline: (n !== null && f.policy !== "uniform" ? { kind: "ok", status: "solved", expansions: n } : { kind: "none" }) as Baseline,
        };
      })();

  const [selected, setSelected] = useState<number | null>(null);
  useEffect(() => setSelected(null), [shown?.key]);

  return (
    <div className="app">
      <aside className="panel">
        <header className="brand">
          <h1>pral-nano</h1>
          <button className="icon-btn gear" onClick={() => setSettingsOpen(true)} aria-label="Settings">
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"
                d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
            </svg>
          </button>
        </header>
        <p className="tagline">A tiny Transformer learns to prove logic formulas from its own attempts.</p>

        {isLive ? (
          <Composer value={goalInput} onChange={setGoalInput} check={check} onRun={run} running={live.kind === "loading"} />
        ) : (
          <p className="saved">
            Saved run{FIXTURES[settings.source as keyof typeof FIXTURES].goal ? <> for <code>{pretty(FIXTURES[settings.source as keyof typeof FIXTURES].goal!)}</code></> : ""}.
            <button className="text-btn" onClick={() => setSettings({ ...settings, source: "live" })}>Back to live</button>
          </p>
        )}

        {isLive && live.kind === "error" && <p className="alert">{live.message}</p>}
        {shown && <Outcome trace={shown.trace} policy={shown.policy} baseline={shown.baseline} onSelect={setSelected} selected={selected} />}

        <section className="moves" aria-label="Moves">
          <h2>The four moves</h2>
          <p className="muted small">
            The prover keeps a stack of proven formulas. Each move adds an axiom or combines the top two.
            The proof is done when the stack holds just the goal.
          </p>
          <ul>
            {ACTIONS.map((a) => (
              <li key={a}>
                <span className={`chip act-${a}`}>{a}</span>
                <span>
                  <span className="name">{ACTION_INFO[a].name}</span>
                  {ACTION_INFO[a].schema && <code>{ACTION_INFO[a].schema}</code>}
                  <span className="what">{ACTION_INFO[a].what}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      </aside>

      <main className="canvas">
        {shown ? (
          <Viewer key={shown.key} trace={shown.trace} showUnexplored={settings.showUnexplored} selected={selected} onSelect={setSelected} />
        ) : live.kind === "loading" ? (
          <div className="canvas-msg"><span className="spinner dark" /> Searching for <code>{pretty(live.goal)}</code></div>
        ) : null}
      </main>

      {settingsOpen && (
        <Settings value={settings} onChange={setSettings} onClose={() => setSettingsOpen(false)} lastPolicy={okRun?.policy ?? null} />
      )}
    </div>
  );
}

function Viewer({ trace, showUnexplored, selected, onSelect }: {
  trace: Trace; showUnexplored: boolean; selected: number | null; onSelect: (id: number | null) => void;
}) {
  const explored = useMemo(() => exploredIds(trace), [trace]);
  const all = useMemo(() => new Set(trace.nodes.map((n) => n.id)), [trace]);
  const shown = showUnexplored ? all : explored;
  const layout = useMemo(() => layoutTrace(trace, shown), [trace, shown]);
  const expanded = useMemo(() => expandedIds(trace), [trace]);
  const events = useMemo(() => eventByNode(trace), [trace]);
  const proof = useMemo(() => proofHighlight(trace), [trace]);
  const pick = useCallback((id: number) => onSelect(id), [onSelect]);
  const sel = selected !== null && shown.has(selected) ? selected : null;

  return (
    <>
      <Tree trace={trace} layout={layout} shown={shown} expanded={expanded} selected={sel} proof={proof}
        proofOk={trace.proof?.verified ?? false} onSelect={pick} />
      {sel !== null && <Inspector trace={trace} id={sel} event={events.get(sel)} onClose={() => onSelect(null)} />}
    </>
  );
}
