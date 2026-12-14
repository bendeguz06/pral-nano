import { useCallback, useMemo, useState } from "react";
import Tree from "./Tree";
import Inspector from "./Inspector";
import solvedFixture from "../../fixtures/uniform_solved_p_implies_p.json";
import { eventByNode, expandedIds, layoutTrace, validateTrace } from "./trace";

const trace = validateTrace(solvedFixture);

export default function App() {
  const layout = useMemo(() => layoutTrace(trace), []);
  const expanded = useMemo(() => expandedIds(trace), []);
  const events = useMemo(() => eventByNode(trace), []);
  const [selected, setSelected] = useState<number | null>(null);
  const onSelect = useCallback((id: number) => setSelected(id), []);
  return (
    <div className="app">
      <main className="canvas">
        <Tree trace={trace} layout={layout} expanded={expanded} selected={selected} onSelect={onSelect} />
        {selected !== null && (
          <Inspector
            trace={trace}
            id={selected}
            event={expanded.has(selected) ? events.get(selected) : undefined}
            isProofEnd={trace.proof?.node_ids.at(-1) === selected}
            onClose={() => setSelected(null)}
          />
        )}
      </main>
    </div>
  );
}
