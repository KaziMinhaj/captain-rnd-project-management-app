import dagre from "@dagrejs/dagre";

export const BOX_W = 224;
export const BOX_H = 78;

/** Top-to-bottom automatic layout; returns top-left positions keyed by node id. */
export function autoLayout(ids: string[], edges: { source: string; target: string }[]): Record<string, { x: number; y: number }> {
  const g = new dagre.graphlib.Graph();
  g.setGraph({ rankdir: "TB", nodesep: 40, ranksep: 56 });
  g.setDefaultEdgeLabel(() => ({}));
  for (const id of ids) g.setNode(id, { width: BOX_W, height: BOX_H });
  for (const e of edges) g.setEdge(e.source, e.target);
  dagre.layout(g);
  const out: Record<string, { x: number; y: number }> = {};
  for (const id of ids) {
    const n = g.node(id);
    out[id] = { x: Math.round(n.x - BOX_W / 2), y: Math.round(n.y - BOX_H / 2) };
  }
  return out;
}
