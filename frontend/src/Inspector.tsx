import { ACTION_INFO } from "./actions";
import { ACTIONS, depthOf, displayStack, pct, type Trace, type TraceEvent } from "./trace";

type Props = {
  trace: Trace;
  id: number;
  event: TraceEvent | undefined; // undefined: never expanded
  onClose: () => void;
};

/** Floating card for one node: the move that led here, the stack, and what the model suggested next. */
export default function Inspector({ trace, id, event, onClose }: Props) {
  const n = trace.nodes[id];
  const stack = displayStack(n.stack);
  const info = n.action ? ACTION_INFO[n.action] : null;
  const onProof = trace.proof?.node_ids.includes(id) ?? false;
  const nextOnProof = onProof ? trace.nodes[trace.proof!.node_ids[trace.proof!.node_ids.indexOf(id) + 1]]?.action : undefined;

  return (
    <aside className="inspector" aria-label={`Step details for node ${id}`}>
      <header>
        <div>
          <p className="eyebrow">Step {depthOf(trace, id)}{onProof ? " · on the proof" : ""}</p>
          <h2>
            {n.action && <span className={`chip act-${n.action}`}>{n.action}</span>}
            {info ? info.name : "Start"}
          </h2>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close step details">×</button>
      </header>

      <p className="lead">
        {info ? info.what : "The prover starts with an empty stack. Every proof is built from here."}
        {n.action && <> The model gave this move <strong>{pct(n.p)}</strong>.</>}
      </p>

      <h3>Stack <span className="hint">top first</span></h3>
      {stack.length === 0 ? (
        <p className="muted small">Empty</p>
      ) : (
        <ol className="stack">
          {[...stack].reverse().map((f, i) => (
            <li key={i}>
              <code>{f}</code>
              {i === 0 && <span className="pill">top</span>}
            </li>
          ))}
        </ol>
      )}

      <h3>What the model suggested next</h3>
      {event ? (
        <ul className="probs">
          {ACTIONS.map((a, k) => (
            <li key={a} className={event.mask[k] ? "" : "masked"}>
              <span className={`chip act-${a}`}>{a}</span>
              {event.mask[k] ? (
                <>
                  <span className="bar"><span style={{ width: `${event.probs[k] * 100}%` }} /></span>
                  <span className="num">{pct(event.probs[k])}</span>
                </>
              ) : (
                <span className="na">not allowed here</span>
              )}
              {nextOnProof === a && <span className="pill good">taken</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">
          {trace.proof?.node_ids.at(-1) === id
            ? "This stack is the goal, so the search stopped here."
            : "The search never got to this one."}
        </p>
      )}
    </aside>
  );
}
