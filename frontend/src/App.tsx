import { useCallback, useMemo, useState } from "react";
import Tree from "./Tree";
import Inspector from "./Inspector";
import Outcome from "./Outcome";
import { FIXTURES, type SourceId } from "./sources";
import { eventByNode, expandedIds, layoutTrace, proofHighlight, type Trace } from "./trace";

type Loaded = { trace: Trace; goal: string | null; policy: string | null; fixture: boolean };

export default function App() {
  const [source, setSource] = useState<SourceId>("solved");
  const loaded: Loaded | null =
    source === "live" ? null : { ...FIXTURES[source], fixture: true };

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
        {loaded && (
          <>
            <span className={loaded.fixture ? "badge fixture" : "badge live"}>
              {loaded.fixture ? "FIXTURE" : "LIVE"}
            </span>
            <Field label="Goal">{loaded.goal ?? "none (hand-written sample)"}</Field>
            <Field label="Status">
              <span className={`status ${loaded.trace.status}`}>{loaded.trace.status}</span>
            </Field>
            <Field label="Expansions">{loaded.trace.events.length}</Field>
            <Field label="Policy">{loaded.policy ?? "unknown"}</Field>
          </>
        )}
      </header>
      <main className="canvas">
        {loaded ? <Viewer key={source} trace={loaded.trace} /> : <div className="empty">Live API: not wired yet.</div>}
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
