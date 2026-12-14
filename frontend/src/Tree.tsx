import { memo, useEffect, useRef } from "react";
import { select } from "d3-selection";
import { zoom, zoomIdentity, type ZoomBehavior } from "d3-zoom";
import { CARD_H, CARD_W, displayStack, pct, truncate, type Layout, type Trace } from "./trace";

type Props = {
  trace: Trace;
  layout: Layout;
  shown: Set<number>; // nodes to draw
  expanded: Set<number>;
  selected: number | null;
  proof: Set<number>;
  proofOk: boolean;
  onSelect: (id: number) => void;
};

const PAD = 48;
const CHIP_W = 40;

/** The finished search tree. Fitted to the view once; it only moves when the user pans or zooms. */
function Tree({ trace, layout, shown, expanded, selected, proof, proofOk, onSelect }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const gRef = useRef<SVGGElement>(null);
  const zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown>>();

  const fitTransform = () => {
    const { width: W, height: H } = svgRef.current!.getBoundingClientRect();
    const x0 = 0, x1 = layout.width, y0 = layout.minY - CARD_H / 2, y1 = y0 + layout.height;
    const k = Math.min((W - 2 * PAD) / (x1 - x0), (H - 2 * PAD) / (y1 - y0), 1);
    return zoomIdentity.translate(W / 2 - ((x0 + x1) / 2) * k, H / 2 - ((y0 + y1) / 2) * k).scale(k);
  };

  useEffect(() => {
    const svg = svgRef.current!;
    const z = zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.05, 3])
      .on("zoom", (ev) => {
        gRef.current!.setAttribute("transform", ev.transform.toString());
        svg.classList.toggle("far", ev.transform.k < 0.42);
      });
    zoomRef.current = z;
    const sel = select(svg).call(z).on("dblclick.zoom", null);
    sel.call(z.transform, fitTransform());
    return () => void sel.on(".zoom", null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout]);

  const zoomBy = (f: number) => zoomRef.current && select(svgRef.current!).call(zoomRef.current.scaleBy, f);
  const refit = () => zoomRef.current && select(svgRef.current!).call(zoomRef.current.transform, fitTransform());

  const { x, y } = layout;
  return (
    <div className="tree-wrap">
      <svg ref={svgRef} className="tree" role="img" aria-label="Search tree">
        <g ref={gRef} className={proof.size ? `has-proof ${proofOk ? "" : "proof-bad"}` : ""}>
          <g className="edges">
            {trace.nodes.map((n) => {
              if (n.parent === null || !shown.has(n.id)) return null;
              const x0 = x[n.parent] + CARD_W, y0 = y[n.parent], x1 = x[n.id], y1 = y[n.id];
              const mx = (x0 + x1) / 2;
              const onPath = proof.has(n.id) && proof.has(n.parent);
              return (
                <g key={n.id} className={`edge ${onPath ? "proof" : ""}`}>
                  <path d={`M${x0},${y0} C${mx},${y0} ${mx},${y1} ${x1},${y1}`} strokeWidth={0.75 + 2.5 * n.p} />
                  <text x={x1 - 6} y={y1 - 6}>{pct(n.p)}</text>
                </g>
              );
            })}
          </g>
          <g className="nodes">
            {trace.nodes.map((n) => {
              if (!shown.has(n.id)) return null;
              const stack = displayStack(n.stack);
              const top = stack.at(-1);
              const cls = ["node", n.action ? `act-${n.action}` : "act-root", expanded.has(n.id) ? "expanded" : "unexplored"];
              if (n.id === selected) cls.push("selected");
              if (proof.has(n.id)) cls.push("proof");
              return (
                <g
                  key={n.id}
                  className={cls.join(" ")}
                  transform={`translate(${x[n.id]},${y[n.id] - CARD_H / 2})`}
                  onClick={() => onSelect(n.id)}
                >
                  <title>{n.action ? `${n.action}: ${stack.join("   |   ")}` : "Start: empty stack"}</title>
                  <rect className="card" width={CARD_W} height={CARD_H} rx={7} />
                  <rect className="chip" x={4} y={4} width={CHIP_W} height={CARD_H - 8} rx={4} />
                  <text className="chip-text" x={4 + CHIP_W / 2} y={CARD_H / 2}>{n.action ?? "start"}</text>
                  <text className="formula" x={CHIP_W + 12} y={CARD_H / 2}>
                    {top === undefined ? "empty stack" : truncate(top, 21)}
                  </text>
                  {n.stack.length > 1 && (
                    <text className="count" x={CARD_W - 8} y={CARD_H / 2}>{n.stack.length}</text>
                  )}
                </g>
              );
            })}
          </g>
        </g>
      </svg>
      <div className="zoombar" role="group" aria-label="Zoom">
        <button onClick={() => zoomBy(1.3)} aria-label="Zoom in">+</button>
        <button onClick={() => zoomBy(1 / 1.3)} aria-label="Zoom out">−</button>
        <button onClick={refit} aria-label="Fit tree to view" className="fit">
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" fill="none" stroke="currentColor" strokeWidth="1.6" />
          </svg>
        </button>
      </div>
    </div>
  );
}

export default memo(Tree);
