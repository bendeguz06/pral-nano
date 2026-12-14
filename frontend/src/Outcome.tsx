import type { Trace } from "./trace";

/** Search result card. Shows only what the trace contains. */
export default function Outcome({ trace }: { trace: Trace }) {
  const n = trace.events.length;
  if (trace.status === "cutoff")
    return (
      <div className="outcome cutoff">
        No proof found within this budget ({n} expansions)
      </div>
    );
  if (trace.status === "exhausted")
    return <div className="outcome exhausted">Search space exhausted, no proof</div>;
  const proof = trace.proof!;
  return (
    <div className={`outcome solved ${proof.verified ? "ok" : "bad"}`}>
      <div className="headline">
        {proof.verified ? (
          <span className="verified">✓ verified</span>
        ) : (
          <span className="failed">✗ proof failed verification</span>
        )}
        <span>
          {proof.actions.length}-step proof · {n} expansions
        </span>
      </div>
      <ol className="steps">
        {proof.actions.map((a, i) => (
          <li key={i}>{a}</li>
        ))}
      </ol>
    </div>
  );
}
