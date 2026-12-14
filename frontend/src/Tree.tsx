import { memo, useEffect, useRef } from "react";
import { select } from "d3-selection";
import { zoom, zoomIdentity, zoomTransform, type ZoomBehavior, type ZoomTransform } from "d3-zoom";
import { CARD_H, CARD_W, COL_W, pct, pretty, truncate, type Layout, type Trace } from "./trace";

type Props = {
  trace: Trace;
  layout: Layout;
  expanded: Set<number>;
  visible: Set<number>; // replay: nodes created so far
  current: number | null; // replay: node expanded by the latest event
  selected: number | null;
  proof: Set<number>; // empty: no highlight
  proofOk: boolean;
  onSelect: (id: number) => void;
  /** Where the camera should glide: follow a node, fit the whole tree, or stay put. */
  camera: { kind: "follow"; id: number } | { kind: "fit"; ids?: number[] } | null;
  /** Bumped on Play/Replay: hands the camera back after the user panned or zoomed. */
  cameraEpoch: number;
};

const FOLLOW_SCALE = 0.9;

const PAD = 40;

function Tree({ trace, layout, expanded, visible, current, selected, proof, proofOk, onSelect, camera, cameraEpoch }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const gRef = useRef<SVGGElement>(null);
  const zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown>>();

  const target = useRef<ZoomTransform | null>(null);
  const raf = useRef(0);
  const userMoved = useRef(false);

  /** Fit the given nodes (default: the whole tree) into the view. */
  const fit = (ids?: number[]): ZoomTransform => {
    const { width: W, height: H } = svgRef.current!.getBoundingClientRect();
    let x0 = 0, x1 = layout.width, y0 = layout.minY - CARD_H / 2, y1 = y0 + layout.height;
    if (ids?.length) {
      const xs = ids.map((i) => layout.x[i]), ys = ids.map((i) => layout.y[i]);
      x0 = Math.min(...xs); x1 = Math.max(...xs) + CARD_W;
      y0 = Math.min(...ys) - CARD_H / 2; y1 = Math.max(...ys) + CARD_H / 2;
    }
    const k = Math.min((W - 2 * PAD) / (x1 - x0), (H - 2 * PAD) / (y1 - y0), 1);
    return zoomIdentity.translate(W / 2 - ((x0 + x1) / 2) * k, H / 2 - ((y0 + y1) / 2) * k).scale(k);
  };

  const follow = (id: number): ZoomTransform => {
    const { width: W, height: H } = svgRef.current!.getBoundingClientRect();
    const cx = layout.x[id] + COL_W / 2; // the node and the column of children it just created
    const cy = layout.y[id];
    return zoomIdentity.translate(W / 2 - cx * FOLLOW_SCALE, H / 2 - cy * FOLLOW_SCALE).scale(FOLLOW_SCALE);
  };

  // Smoothly move the camera toward `target` (exponential easing, one step per frame).
  const animate = () => {
    const svg = svgRef.current;
    const t = target.current;
    raf.current = 0;
    if (!svg || !t || !zoomRef.current) return;
    const c = zoomTransform(svg);
    const a = 0.12;
    const k = c.k + (t.k - c.k) * a, x = c.x + (t.x - c.x) * a, y = c.y + (t.y - c.y) * a;
    select(svg).call(zoomRef.current.transform, zoomIdentity.translate(x, y).scale(k));
    if (Math.abs(t.k - k) > 1e-3 || Math.abs(t.x - x) > 0.5 || Math.abs(t.y - y) > 0.5)
      raf.current = requestAnimationFrame(animate);
  };
  const glideTo = (t: ZoomTransform) => {
    target.current = t;
    if (!raf.current) raf.current = requestAnimationFrame(animate);
  };

  // Pan/zoom writes the transform straight to the DOM: no React re-render per frame.
  useEffect(() => {
    const svg = svgRef.current!;
    const z = zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.02, 4])
      .on("zoom", (ev) => {
        gRef.current!.setAttribute("transform", ev.transform.toString());
        svg.classList.toggle("lod-low", ev.transform.k < 0.45);
        if (ev.sourceEvent) {
          // The user took the camera.
          userMoved.current = true;
          target.current = null;
        }
      });
    zoomRef.current = z;
    const sel = select(svg).call(z).on("dblclick.zoom", null);
    sel.call(z.transform, fit());
    return () => {
      sel.on(".zoom", null);
      cancelAnimationFrame(raf.current);
      raf.current = 0;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout]);

  useEffect(() => {
    userMoved.current = false;
  }, [cameraEpoch]);

  const cameraKey = camera ? (camera.kind === "fit" ? `fit${camera.ids?.join() ?? ""}` : `f${camera.id}`) : "none";
  useEffect(() => {
    if (!camera || userMoved.current) return;
    glideTo(camera.kind === "fit" ? fit(camera.ids) : follow(camera.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraKey, cameraEpoch]);

  const { x, y } = layout;
  return (
    <svg ref={svgRef} className="tree">
      <g ref={gRef} className={proof.size ? `has-proof ${proofOk ? "" : "proof-bad"}` : ""}>
        <g className="edges">
          {trace.nodes.map((n) => {
            if (n.parent === null || !visible.has(n.id)) return null;
            const x0 = x[n.parent] + CARD_W, y0 = y[n.parent], x1 = x[n.id] - 6, y1 = y[n.id];
            return (
              <g key={n.id} className={proof.has(n.id) && proof.has(n.parent) ? "edge proof" : "edge"}>
                <path
                  d={`M${x0},${y0} C${x0 + 40},${y0} ${x1 - 80},${y1} ${x1 - 62},${y1} L${x1},${y1}`}
                  strokeWidth={0.5 + 3 * n.p}
                />
                <text x={x1 - 5} y={y1 - 4}>
                  {n.action} {pct(n.p)}
                </text>
              </g>
            );
          })}
        </g>
        <g className="nodes">
          {trace.nodes.map((n) => {
            if (!visible.has(n.id)) return null;
            const top = n.stack.at(-1);
            const cls = ["node", expanded.has(n.id) ? "expanded" : "frontier"];
            if (n.id === selected) cls.push("selected");
            if (proof.has(n.id)) cls.push("proof");
            if (n.id === current) cls.push("current");
            return (
              <g
                key={n.id}
                className={cls.join(" ")}
                transform={`translate(${x[n.id]},${y[n.id] - CARD_H / 2})`}
                onClick={() => onSelect(n.id)}
              >
                <title>{top ? pretty(top) : "empty stack"}</title>
                <rect className="hit" x={-6} y={0} width={CARD_W + 6} height={CARD_H} />
                <circle className="dot" cx={0} cy={CARD_H / 2} r={4} />
                <text className="depth" x={9} y={CARD_H / 2}>{n.stack.length}</text>
                <text className="formula" x={21} y={CARD_H / 2}>
                  {top === undefined ? "∅" : truncate(pretty(top), 24)}
                </text>
              </g>
            );
          })}
        </g>
      </g>
    </svg>
  );
}

export default memo(Tree);
