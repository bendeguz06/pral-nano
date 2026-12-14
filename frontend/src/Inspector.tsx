import { ACTIONS, depthOf, pct, pretty, type Trace, type TraceEvent } from "./trace";

type Props = {
  trace: Trace;
  id: number;
  event: TraceEvent | undefined; // undefined: not expanded (yet)
  isProofEnd: boolean;
  onClose: () => void;
};

export default function Inspector({ trace, id, event, isProofEnd, onClose }: Props) {
  const n = trace.nodes[id];
  return (
    <aside className="inspector">
      <header>
        <h2>Node {id}</h2>
        <button className="close" onClick={onClose} aria-label="Close inspector">×</button>
      </header>
      <dl className="meta">
        <dt>Reached by</dt>
        <dd>{n.action ? `${n.action} (${pct(n.p)}) from node ${n.parent}` : "root"}</dd>
        <dt>Search depth</dt>
        <dd>{depthOf(trace, id)}</dd>
        <dt>Stack size</dt>
        <dd>{n.stack.length}</dd>
      </dl>

      <h3>Stack <span className="hint">bottom → top</span></h3>
      {n.stack.length === 0 ? (
        <p className="muted">empty</p>
      ) : (
        <ol className="stack">
          {n.stack.map((f, i) => (
            <li key={i} className={i === n.stack.length - 1 ? "top" : ""}>
              <code>{pretty(f)}</code>
              {i === n.stack.length - 1 && <span className="tag">top</span>}
            </li>
          ))}
        </ol>
      )}

      <h3>Policy</h3>
      {event ? (
        <table className="probs">
          <tbody>
            {ACTIONS.map((a, k) => (
              <tr key={a} className={event.mask[k] ? "" : "masked"}>
                <th>{a}</th>
                {event.mask[k] ? (
                  <>
                    <td className="bar"><span style={{ width: `${event.probs[k] * 100}%` }} /></td>
                    <td className="num">{pct(event.probs[k])}</td>
                  </>
                ) : (
                  <td colSpan={2} className="na">unavailable</td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p className="muted">
          Not expanded{isProofEnd ? " (popped as solved, so the search stopped here)" : ""}.
        </p>
      )}
    </aside>
  );
}
