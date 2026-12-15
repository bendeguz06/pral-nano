import { useEffect, useMemo, useRef, useState } from "react";
import { checkGoal, searchLive, toAscii, type LiveResult } from "./api";
import Composer, { SettingsButton } from "./Keyboard";
import Tree from "./Tree";
import Inspector from "./Inspector";
import Settings, { DEFAULT_SETTINGS, type SettingsValue } from "./Settings";
import { FIXTURES } from "./sources";
import { eventByNode, expandedIds, exploredIds, layoutTrace, pretty, proofHighlight, visibleIds, type Trace } from "./trace";

type Run = LiveResult & { goal: string; horizon: number; budget: number };

export default function App() {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [goal, setGoal] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [run, setRun] = useState<Run | null>(null);
  const [lastPolicy, setLastPolicy] = useState<string | null>(null);
  const abort = useRef<AbortController>();

  function cancelRequest() {
    abort.current?.abort();
    setPending(false);
    setProblem(null);
  }

  async function submit() {
    cancelRequest();
    const ctl = (abort.current = new AbortController());
    setPending(true);
    try {
      const check = await checkGoal(goal, ctl.signal);
      if (ctl.signal.aborted) return;
      if (!check.ok) {
        const values = Object.entries(check.countermodel ?? {}).map(([v, b]) => `${v} = ${b ? "true" : "false"}`);
        setProblem(values.length ? `False when ${values.join(", ")}.` : check.error ?? "Check the formula.");
        return;
      }
      const { horizon, budget, policy } = settings;
      const result = await searchLive(toAscii(goal), horizon, budget, ctl.signal, policy);
      if (ctl.signal.aborted) return;
      setLastPolicy(result.policy);
      setRun({ ...result, goal, horizon, budget });
    } catch (e) {
      if (!ctl.signal.aborted) setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      if (!ctl.signal.aborted) setPending(false);
    }
  }

  const fixture = settings.source === "live" ? null : FIXTURES[settings.source];
  const shown = fixture ?? run;
  const openSettings = () => { cancelRequest(); setSettingsOpen(true); };

  return (
    <>
      <Composer value={goal} onChange={(text) => { cancelRequest(); setGoal(text); }}
        problem={problem} onRun={submit} running={pending} onSettings={openSettings} />
      {shown && (
        <Viewer key={settings.source} trace={shown.trace} goal={shown.goal} settings={settings}
          run={fixture ? null : run} onSettings={openSettings}
          onClose={() => { setRun(null); setSettings({ ...settings, source: "live" }); }} />
      )}
      {settingsOpen && (
        <Settings value={settings} onChange={(next) => {
          if (next.source !== settings.source) setSettingsOpen(false);
          setSettings(next);
        }} onClose={() => setSettingsOpen(false)} lastPolicy={lastPolicy} />
      )}
    </>
  );
}

type ViewerProps = {
  trace: Trace;
  goal: string | null;
  settings: SettingsValue;
  run: Run | null;
  onSettings: () => void;
  onClose: () => void;
};

function Viewer({ trace, goal, settings, run, onSettings, onClose }: ViewerProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [narrow, setNarrow] = useState(() => window.matchMedia("(max-width: 43rem)").matches);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 43rem)");
    const update = () => setNarrow(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const [step, setStep] = useState(0);
  const [paused, setPaused] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [baseline, setBaseline] = useState<string | null>(null);
  const count = trace.events.length;
  const done = step >= count;

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    el.focus(); // showModal focuses the back button, which then looks pressed on touch screens
    return () => el.close();
  }, []);

  useEffect(() => {
    if (done || paused) return;
    const t = setInterval(() => setStep((s) => Math.min(s + 1, count)), 1000 / settings.speed);
    return () => clearInterval(t);
  }, [paused, done, count, settings.speed]);

  // Compare like for like, including when the uniform run spends its entire budget.
  useEffect(() => {
    if (!run || run.policy === "uniform" || !settings.compare) return;
    const ctl = new AbortController();
    searchLive(toAscii(run.goal), run.horizon, run.budget, ctl.signal, "uniform").then(
      ({ trace: t }) => {
        if (ctl.signal.aborted) return;
        const suffix = t.status === "solved" ? "" : ` (${t.status})`;
        setBaseline(t.events.length + suffix);
      },
      () => { if (!ctl.signal.aborted) setBaseline("unavailable"); },
    );
    return () => ctl.abort();
  }, [run, settings.compare]);

  const layout = useMemo(
    () => layoutTrace(trace, settings.showUnexplored ? undefined : exploredIds(trace), narrow),
    [trace, settings.showUnexplored, narrow],
  );
  const expanded = useMemo(() => expandedIds(trace, step), [trace, step]);
  const visible = useMemo(() => {
    if (settings.showUnexplored) return visibleIds(trace, step);
    if (done) return exploredIds(trace);
    return step ? expanded : new Set([0]);
  }, [trace, step, done, expanded, settings.showUnexplored]);
  const proof = useMemo(() => done ? proofHighlight(trace) : new Set<number>(), [trace, done]);
  const events = useMemo(() => eventByNode(trace), [trace]);
  const current = !done && step > 0 ? trace.events[step - 1].expand : null;
  const sel = selected !== null && visible.has(selected) ? selected : null;
  const verdict = !goal ? "Sample" : trace.status === "solved" ? (trace.proof?.verified ? "Verified" : "Verification failed")
    : trace.status === "cutoff" ? "Budget reached" : "Search exhausted";

  return (
    <dialog ref={dialog} tabIndex={-1} aria-label="Proof search" className="viewer" onCancel={(e) => {
      if (sel === null) onClose();
      else { e.preventDefault(); setSelected(null); }
    }}>
      <div className="run-bar">
        <button className="icon-btn" onClick={onClose} aria-label="Back to formula" title="Back to formula">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7" /></svg>
        </button>
        <div className="goal">{!run && <small>{goal ? "Saved run " : "Hand-written sample"}</small>}{goal && pretty(goal)}</div>
        <div className="status" role="status">
          {done ? (
            <>
              <strong className={proof.size ? "good" : "bad"}>{verdict}</strong>
              <span>{run?.policy === "uniform" ? "Uniform " : ""}{count} {count === 1 ? "expansion" : "expansions"}</span>
              {settings.compare && baseline && <span>Uniform {baseline}</span>}
            </>
          ) : (
            <>
              <span>{paused ? "Paused" : "Searching"} · {step}</span>
              <button className="icon-btn" aria-label={paused ? "Resume" : "Pause"} onClick={() => setPaused(!paused)}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d={paused ? "M7 5v14l11-7Z" : "M9 5v14M15 5v14"} /></svg>
              </button>
              <button className="icon-btn" aria-label="Show result" title="Show result" onClick={() => setStep(count)}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5v14l10-7ZM18 5v14" /></svg>
              </button>
            </>
          )}
        </div>
        <SettingsButton onClick={onSettings} />
      </div>
      <div className="stage">
        <Tree trace={trace} layout={layout} visible={visible} current={current} selected={sel} proof={proof} onSelect={setSelected} />
        {sel !== null && <Inspector trace={trace} id={sel} event={expanded.has(sel) ? events.get(sel) : undefined} done={done} onClose={() => setSelected(null)} />}
      </div>
    </dialog>
  );
}
