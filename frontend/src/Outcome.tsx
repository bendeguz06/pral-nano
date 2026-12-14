import { IN_BROWSER } from "./api";
import { ACTION_INFO } from "./actions";
import { displayStack, type Trace } from "./trace";

export type Baseline =
  | { kind: "none" }
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ok"; status: Trace["status"]; expansions: number };

type Props = { trace: Trace; policy: string | null; baseline: Baseline; onSelect: (id: number) => void; selected: number | null };

/** The result in the side panel: verdict, effort against the uniform policy, and the proof step by step. */
export default function Outcome({ trace, policy, baseline, onSelect, selected }: Props) {
  const n = trace.events.length;
  const proof = trace.proof;
  return (
    <section className="result" aria-label="Result">
      {trace.status === "solved" && proof ? (
        <p className={`verdict ${proof.verified ? "good" : "bad"}`}>
          <span className="dot" />
          {proof.verified ? `Proved in ${proof.actions.length} steps` : "Proof failed the replay check"}
        </p>
      ) : trace.status === "cutoff" ? (
        <p className="verdict bad"><span className="dot" />No proof within {n} expansions</p>
      ) : (
        <p className="verdict bad"><span className="dot" />Nothing left to try, no proof</p>
      )}
      {proof?.verified && <p className="muted small">Replayed from an empty stack by {IN_BROWSER ? "the in-browser checker (a TypeScript port of the Python one)" : "the Python checker"}.</p>}

      <div className="stats">
        <div>
          <span className="stat">{n}</span>
          <span className="label">expansions{policy ? `, ${policy === "checkpoint" ? "trained model" : `${policy} policy`}` : ""}</span>
        </div>
        {baseline.kind !== "none" && (
          <div>
            <span className="stat">
              {baseline.kind === "ok" ? (baseline.status === "solved" ? baseline.expansions : `${baseline.expansions}+`) : "…"}
            </span>
            <span className="label">
              {baseline.kind === "ok"
                ? baseline.status === "solved" ? "expansions, uniform guessing" : "uniform guessing, gave up"
                : baseline.kind === "loading" ? "uniform guessing, running" : "uniform guessing, unavailable"}
            </span>
          </div>
        )}
      </div>

      {proof && (
        <ol className="steps">
          {proof.node_ids.slice(1).map((id, i) => {
            const node = trace.nodes[id];
            const a = node.action!;
            return (
              <li key={id}>
                <button className={id === selected ? "on" : ""} onClick={() => onSelect(id)}>
                  <span className="num">{i + 1}</span>
                  <span className={`chip act-${a}`}>{a}</span>
                  <span className="what">
                    <span className="name">{ACTION_INFO[a].name}</span>
                    <code>{displayStack(node.stack).at(-1)}</code>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
