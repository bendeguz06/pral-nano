import type { ReactNode } from "react";
import type { Trace } from "./trace";

/** One-line search result. Shows only what the trace contains. */
export default function Outcome({ trace, baseline }: { trace: Trace; baseline: ReactNode }) {
  const n = trace.events.length;
  if (trace.status === "cutoff")
    return (
      <span>
        No proof found within this budget ({n} expansions) <Sep /> {baseline}
      </span>
    );
  if (trace.status === "exhausted") return <span>Search space exhausted, no proof</span>;
  const proof = trace.proof!;
  return (
    <span className="outcome">
      {proof.verified ? (
        <span className="verified">Proved, verified</span>
      ) : (
        <span className="failed">Proof failed verification</span>
      )}
      <Sep />
      <span>
        {proof.actions.length} steps, {n} expansions
      </span>
      <Sep />
      {baseline}
      <span className="steps">
        {proof.actions.map((a, i) => (
          <span key={i}>{a}</span>
        ))}
      </span>
    </span>
  );
}

const Sep = () => <span className="sep"> · </span>;
