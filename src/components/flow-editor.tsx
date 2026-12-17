"use client";

import "@xyflow/react/dist/style.css";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  addEdge,
  Background,
  ConnectionLineType,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  reconnectEdge,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type FinalConnectionState,
} from "@xyflow/react";
import { AlertTriangle, MousePointerClick, MoveRight, Plus, Redo2, Save, ShieldCheck, Trash2, Undo2, X } from "lucide-react";
import { saveFlowAction } from "@/app/actions";
import { autoLayout, BOX_H, BOX_W } from "@/lib/flow-layout";
import { ROLE_LABELS } from "@/lib/permissions";
import { flowProblems } from "@/lib/workflow";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormSelect } from "@/components/form-select";
import { nodeTypes, type BoxData, type BoxNode } from "./flow-node";
import { edgeTypes } from "./flow-edge";

export interface EditorStage {
  key: string;
  name: string;
  track: string;
  dependsOn: string[];
  stdDays: number;
  isGate: boolean;
  gateRoles: string[];
  repeatable: boolean;
  maxRounds: number | null;
  skippable: boolean;
  isAcceptance: boolean;
  posX: number | null;
  posY: number | null;
}

type Snap = { nodes: BoxNode[]; edges: Edge[] };

const GATE_ROLES = ["admin", "rnd_incharge", "section_head"] as const;
const TRACKS = [
  { value: "common", label: "Shared" },
  { value: "text", label: "Text track" },
  { value: "design", label: "Design track" },
];
const HISTORY = 50;
/** Flows up to this size are shown whole; bigger ones open readable at the top and scroll. */
const SMALL = 12;
// Only the head of an arrow can be dragged to another box; the tail stays free for drawing new arrows.
const arrow = (source: string, target: string): Edge => ({ id: `${source}->${target}`, source, target, type: "arrow", reconnectable: "target", markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18 } });

/** Places every box automatically, top to bottom. */
function arrange(nodes: BoxNode[], edges: Edge[]): BoxNode[] {
  const pos = autoLayout(nodes.map((n) => n.id), edges);
  return nodes.map((n) => ({ ...n, position: pos[n.id] }));
}

function initial(stages: EditorStage[]): Snap {
  const edges = stages.flatMap((s) => s.dependsOn.map((d) => arrow(d, s.key)));
  const nodes: BoxNode[] = stages.map((s) => ({
    id: s.key,
    type: "box",
    position: { x: 0, y: 0 },
    deletable: !s.isAcceptance,
    data: { name: s.name, track: s.track, stdDays: s.stdDays, isGate: s.isGate, gateRoles: s.gateRoles, isAcceptance: s.isAcceptance, skippable: s.skippable, repeatable: s.repeatable, maxRounds: s.maxRounds },
  }));
  return { nodes: arrange(nodes, edges), edges };
}

function reaches(from: string, to: string, edges: Edge[]): boolean {
  const seen = new Set<string>();
  const stack = [from];
  while (stack.length) {
    const k = stack.pop()!;
    if (k === to) return true;
    if (seen.has(k)) continue;
    seen.add(k);
    for (const e of edges) if (e.source === k) stack.push(e.target);
  }
  return false;
}

/** Why an arrow from `source` to `target` is not allowed, or null when it is. */
function refuse(source: string, target: string, nodes: BoxNode[], edges: Edge[]): string | null {
  if (source === target) return "A step can't lead to itself.";
  if (nodes.find((n) => n.id === source)?.data.isAcceptance) return "Nothing can come after the Production handover.";
  if (edges.some((e) => e.source === source && e.target === target)) return "These two steps are already connected.";
  if (reaches(target, source, edges)) return "That arrow would make a loop. Use \u201cRepeats in rounds\u201d on a step instead.";
  return null;
}

interface LinkItem {
  id: string;
  name: string;
  checked: boolean;
  /** Why it can't be ticked, when it can't. */
  blocked: string | null;
}

/** A tick list of other steps, for linking without drawing. */
function LinkList({ title, help, items, onToggle }: { title: string; help: string; items: LinkItem[]; onToggle: (id: string, on: boolean) => void }) {
  const [q, setQ] = useState("");
  const shown = q ? items.filter((i) => i.name.toLowerCase().includes(q.toLowerCase())) : items;
  const count = items.filter((i) => i.checked).length;
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between">
        <Label>{title}</Label>
        <span className="text-xs text-muted-foreground">{count ? `${count} selected` : "none"}</span>
      </div>
      <p className="text-xs text-muted-foreground">{help}</p>
      {items.length > 8 && <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a step…" className="h-8" aria-label={`Find a step for ${title}`} />}
      <div className="max-h-48 space-y-0.5 overflow-y-auto rounded-md border p-1.5">
        {shown.map((i) => (
          <label key={i.id} title={i.blocked ?? undefined} className={cn("flex items-center gap-2 rounded px-1.5 py-1 text-sm", i.blocked ? "cursor-not-allowed text-muted-foreground/60" : "cursor-pointer hover:bg-muted")}>
            <Checkbox checked={i.checked} disabled={!!i.blocked} onCheckedChange={(v) => onToggle(i.id, v === true)} />
            <span className="truncate">{i.name || "Untitled"}</span>
          </label>
        ))}
        {shown.length === 0 && <p className="px-1.5 py-1 text-xs text-muted-foreground">No matching steps</p>}
      </div>
    </div>
  );
}

let counter = 0;

function Editor({ flowId, stages }: { flowId: number; stages: EditorStage[] }) {
  const start = useMemo(() => initial(stages), [stages]);
  const [nodes, setNodes, onNodesChange] = useNodesState<BoxNode>(start.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(start.edges);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [pending, startSave] = useTransition();
  const [past, setPast] = useState<Snap[]>([]);
  const [future, setFuture] = useState<Snap[]>([]);
  const { fitView, deleteElements, setViewport, setCenter, getZoom } = useReactFlow();
  const canvas = useRef<HTMLDivElement>(null);

  // Latest state for event handlers that React Flow keeps between renders.
  const latest = useRef<Snap>(start);
  useEffect(() => {
    latest.current = { nodes, edges };
  }, [nodes, edges]);
  const lastPatch = useRef<string | null>(null);
  const reconnecting = useRef<{ id: string; done: boolean } | null>(null);

  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  useEffect(() => {
    if (!hint) return;
    const t = setTimeout(() => setHint(null), 4000);
    return () => clearTimeout(t);
  }, [hint]);

  /** Small flows: show everything. Big flows: readable zoom, starting at the top (scroll to see the rest). */
  const frame = useCallback(
    (ns: BoxNode[], duration = 0) => {
      if (ns.length <= SMALL) return void setTimeout(() => fitView({ padding: 0.15, maxZoom: 1, duration }), 30);
      const el = canvas.current;
      if (!el) return;
      const xs = ns.map((n) => n.position.x);
      const minX = Math.min(...xs);
      const width = Math.max(...xs) + BOX_W - minX;
      const minY = Math.min(...ns.map((n) => n.position.y));
      const zoom = Math.min(1, Math.max(0.65, (el.clientWidth - 48) / width));
      setViewport({ x: (el.clientWidth - width * zoom) / 2 - minX * zoom, y: 24 - minY * zoom, zoom }, { duration });
    },
    [fitView, setViewport],
  );
  useEffect(() => {
    frame(start.nodes);
  }, [frame, start]);

  const remember = useCallback(() => {
    setPast((p) => [...p.slice(-(HISTORY - 1)), latest.current]);
    setFuture([]);
  }, []);

  /** Applies a change to boxes or arrows: remembers it for Undo and re-arranges the flow. */
  const commit = useCallback(
    (ns: BoxNode[], es: Edge[], focus?: string) => {
      remember();
      lastPatch.current = null;
      const laid = arrange(ns, es);
      setNodes(laid);
      setEdges(es);
      setDirty(true);
      setError(null);
      const f = focus && laid.find((n) => n.id === focus);
      if (laid.length <= SMALL) frame(laid, 250);
      else if (f) setTimeout(() => setCenter(f.position.x + BOX_W / 2, f.position.y + BOX_H / 2, { zoom: Math.max(getZoom(), 0.8), duration: 250 }), 30);
    },
    [remember, setNodes, setEdges, frame, setCenter, getZoom],
  );

  const restore = (snap: Snap) => {
    setNodes(snap.nodes);
    setEdges(snap.edges);
    setDirty(true);
    lastPatch.current = null;
    if (snap.nodes.length <= SMALL) frame(snap.nodes, 250);
  };
  const undo = () => {
    const prev = past[past.length - 1];
    if (!prev) return;
    setPast(past.slice(0, -1));
    setFuture([latest.current, ...future]);
    restore(prev);
  };
  const redo = () => {
    const next = future[0];
    if (!next) return;
    setFuture(future.slice(1));
    setPast([...past, latest.current]);
    restore(next);
  };
  const undoRef = useRef(undo);
  const redoRef = useRef(redo);
  useEffect(() => {
    undoRef.current = undo;
    redoRef.current = redo;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, [contenteditable=true]")) return;
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) {
        e.preventDefault();
        undoRef.current();
      } else if (k === "y" || (k === "z" && e.shiftKey)) {
        e.preventDefault();
        redoRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const refusal = useCallback((source: string, target: string, ignoreEdge?: string): string | null => {
    const { nodes: ns, edges: all } = latest.current;
    return refuse(source, target, ns, ignoreEdge ? all.filter((e) => e.id !== ignoreEdge) : all);
  }, []);

  const isValidConnection = useCallback(
    (c: Connection | Edge) => !!c.source && !!c.target && refusal(c.source, c.target, reconnecting.current?.id) === null,
    [refusal],
  );

  const onConnect = useCallback(
    (c: Connection) => {
      const { nodes: ns, edges: es } = latest.current;
      commit(ns, addEdge(arrow(c.source, c.target), es));
    },
    [commit],
  );

  const onConnectEnd = useCallback(
    (_: MouseEvent | TouchEvent, state: FinalConnectionState) => {
      if (state.isValid === false && state.fromNode && state.toNode) setHint(refusal(state.fromNode.id, state.toNode.id));
    },
    [refusal],
  );

  const onReconnectStart = useCallback((_: unknown, edge: Edge) => {
    reconnecting.current = { id: edge.id, done: false };
  }, []);
  const onReconnect = useCallback(
    (old: Edge, c: Connection) => {
      if (reconnecting.current) reconnecting.current.done = true;
      const { nodes: ns, edges: es } = latest.current;
      const why = refusal(c.source, c.target, old.id);
      if (why) return setHint(why);
      const moved = reconnectEdge(old, c, es, { shouldReplaceId: false }).map((e) => (e.id === old.id ? arrow(c.source, c.target) : e));
      commit(ns, moved);
    },
    [refusal, commit],
  );
  const onReconnectEnd = useCallback(
    (_: MouseEvent | TouchEvent, edge: Edge, __: unknown, state: FinalConnectionState) => {
      const r = reconnecting.current;
      reconnecting.current = null;
      if (!r || r.done) return;
      if (state.toNode) {
        // dropped on a box that refused it: keep the arrow and explain
        if (state.fromNode) setHint(refusal(state.fromNode.id, state.toNode.id, edge.id) ?? null);
        return;
      }
      // dropped on empty canvas: remove the arrow
      const { nodes: ns, edges: es } = latest.current;
      commit(ns, es.filter((e) => e.id !== edge.id));
      setHint("Arrow removed. Press Ctrl+Z to undo.");
    },
    [refusal, commit],
  );

  /** Every delete (Delete key, × on an arrow, Delete selected) goes through here as one undoable step. */
  const onBeforeDelete = useCallback(
    async ({ nodes: dn, edges: de }: { nodes: BoxNode[]; edges: Edge[] }) => {
      const gone = new Set(dn.filter((n) => !n.data.isAcceptance).map((n) => n.id));
      const goneEdges = new Set(de.map((e) => e.id));
      const { nodes: ns, edges: es } = latest.current;
      if (gone.size === 0 && goneEdges.size === 0) return false;
      commit(
        ns.filter((n) => !gone.has(n.id)),
        es.filter((e) => !goneEdges.has(e.id) && !gone.has(e.source) && !gone.has(e.target)),
      );
      return false; // already applied by commit
    },
    [commit],
  );

  const add = (gate: boolean) => {
    const id = `new_${Date.now()}_${counter++}`;
    const { nodes: ns, edges: es } = latest.current;
    commit(
      [
        ...ns.map((n) => ({ ...n, selected: false })),
        { id, type: "box", position: { x: 0, y: 0 }, selected: true, data: { name: gate ? "New sign-off" : "New step", track: "common", stdDays: 2, isGate: gate, gateRoles: gate ? ["section_head"] : [], isAcceptance: false, skippable: false, repeatable: false, maxRounds: null } },
      ],
      es,
      id,
    );
    setHint("New box added at the top. Drag the dot under a box onto it to connect it.");
  };

  const selectedNode = nodes.find((n) => n.selected) ?? null;
  const selectedEdge = edges.find((e) => e.selected) ?? null;
  const nameOf = (id: string) => nodes.find((n) => n.id === id)?.data.name ?? id;

  const patch = (id: string, d: Partial<BoxData>) => {
    const key = `${id}:${Object.keys(d).join(",")}`;
    if (lastPatch.current !== key) remember(); // typing in one field is one undo step
    lastPatch.current = key;
    setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...d } } : n)));
    setDirty(true);
  };

  const removeSelected = () => {
    if (selectedNode && !selectedNode.data.isAcceptance) deleteElements({ nodes: [{ id: selectedNode.id }] });
    else if (selectedEdge) deleteElements({ edges: [{ id: selectedEdge.id }] });
  };

  // Live rule checks: the same rules the server applies on Save.
  const problems = useMemo(
    () =>
      flowProblems(
        nodes.map((n) => ({ key: n.id, name: n.data.name || "Untitled", isAcceptance: n.data.isAcceptance, dependsOn: edges.filter((e) => e.target === n.id).map((e) => e.source) })),
      ),
    [nodes, edges],
  );
  const badIds = useMemo(() => new Set(problems.flatMap((p) => p.keys)), [problems]);
  const shownNodes = useMemo(() => nodes.map((n) => (badIds.has(n.id) === !!n.data.problem ? n : { ...n, data: { ...n.data, problem: badIds.has(n.id) } })), [nodes, badIds]);

  const save = () => {
    setError(null);
    startSave(async () => {
      const res = await saveFlowAction(flowId, {
        nodes: nodes.map((n) => ({ id: n.id, name: n.data.name, track: n.data.track, stdDays: Number(n.data.stdDays), skippable: n.data.skippable, repeatable: n.data.repeatable, maxRounds: n.data.repeatable ? n.data.maxRounds : null, isGate: n.data.isGate, gateRoles: n.data.gateRoles, isAcceptance: n.data.isAcceptance, x: n.position.x, y: n.position.y })),
        edges: edges.map((e) => ({ source: e.source, target: e.target })),
      });
      if (res.ok) {
        setDirty(false);
        window.location.reload(); // pick up the keys the server gave new boxes
      } else setError(res.error);
    });
  };

  /** Ticking or unticking a step in the side panel adds or removes the arrow. */
  const toggleLink = (from: string, to: string, on: boolean) => {
    const { nodes: ns, edges: es } = latest.current;
    if (!on) return commit(ns, es.filter((e) => !(e.source === from && e.target === to)));
    const why = refusal(from, to);
    if (why) return setHint(why);
    commit(ns, [...es, arrow(from, to)]);
  };
  const ordered = useMemo(() => [...nodes].sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x), [nodes]);
  const linkItems = (dir: "in" | "out"): LinkItem[] =>
    selectedNode
      ? ordered
          .filter((o) => o.id !== selectedNode.id)
          .map((o) => {
            const [from, to] = dir === "in" ? [o.id, selectedNode.id] : [selectedNode.id, o.id];
            const checked = edges.some((e) => e.source === from && e.target === to);
            return { id: o.id, name: o.data.name, checked, blocked: checked ? null : refuse(from, to, nodes, edges) };
          })
      : [];

  const d = selectedNode?.data;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={() => add(false)}>
          <Plus /> Add step
        </Button>
        <Button variant="outline" onClick={() => add(true)}>
          <ShieldCheck /> Add sign-off
        </Button>
        <Button variant="outline" onClick={removeSelected} disabled={(!selectedNode || !!d?.isAcceptance) && !selectedEdge}>
          <Trash2 /> {selectedEdge && !selectedNode ? "Remove arrow" : "Delete box"}
        </Button>
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" onClick={undo} disabled={!past.length} aria-label="Undo" title="Undo (Ctrl+Z)">
            <Undo2 />
          </Button>
          <Button variant="ghost" size="icon" onClick={redo} disabled={!future.length} aria-label="Redo" title="Redo (Ctrl+Y)">
            <Redo2 />
          </Button>
        </div>
        <div className="ml-auto flex items-center gap-3">
          {dirty && <span className="text-sm text-amber-600">Unsaved changes</span>}
          <Button onClick={save} disabled={pending || !dirty}>
            <Save /> {pending ? "Saving…" : "Save flow"}
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 rounded-md bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="inline-block size-3 rounded-full border-2 border-primary bg-background" /> Drag the dot under a box onto another box to connect
        </span>
        <span className="flex items-center gap-1.5">
          <MousePointerClick className="size-3.5" /> Click an arrow, then <X className="size-3" /> to remove it
        </span>
        <span className="flex items-center gap-1.5">
          <MoveRight className="size-3.5" /> Drag an arrow&apos;s head to another box to move it
        </span>
        <span>Scroll to move around · Ctrl+scroll to zoom · Ctrl+Z undoes</span>
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {problems.length > 0 && (
        <Alert>
          <AlertTriangle className="text-amber-600" />
          <AlertDescription>
            <ul className="list-disc space-y-0.5 pl-4">
              {problems.slice(0, 4).map((p) => (
                <li key={p.message}>{p.message}</li>
              ))}
              {problems.length > 4 && <li>…and {problems.length - 4} more</li>}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div ref={canvas} className="relative h-[calc(100vh-15rem)] min-h-[34rem] rounded-lg border bg-muted/20">
          {hint && (
            <div role="status" className="absolute bottom-3 left-1/2 z-10 max-w-md -translate-x-1/2 rounded-md border bg-background px-3 py-1.5 text-center text-sm shadow-md">
              {hint}
            </div>
          )}
          <ReactFlow
            nodes={shownNodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onConnectEnd={onConnectEnd}
            isValidConnection={isValidConnection}
            onReconnectStart={onReconnectStart}
            onReconnect={onReconnect}
            onReconnectEnd={onReconnectEnd}
            onBeforeDelete={onBeforeDelete}
            edgesReconnectable
            reconnectRadius={24}
            connectionRadius={40}
            connectionLineType={ConnectionLineType.SmoothStep}
            connectionLineStyle={{ stroke: "var(--primary)", strokeWidth: 2.5, strokeDasharray: "6 4" }}
            nodesDraggable={false}
            panOnScroll
            zoomActivationKeyCode={["Control", "Meta"]}
            deleteKeyCode={["Backspace", "Delete"]}
            proOptions={{ hideAttribution: true }}
            minZoom={0.2}
          >
            <Background gap={20} />
            <Controls showInteractive={false} />
            <MiniMap pannable zoomable position="top-right" style={{ width: 140, height: 90 }} className="!hidden md:!block" />
          </ReactFlow>
        </div>

        <div className="max-h-[calc(100vh-15rem)] min-h-[34rem] overflow-y-auto rounded-lg border p-4">
          {selectedEdge && !selectedNode ? (
            <div className="space-y-3 text-sm">
              <p className="font-medium">Arrow</p>
              <p className="text-muted-foreground">
                <b className="text-foreground">{nameOf(selectedEdge.target)}</b> starts after <b className="text-foreground">{nameOf(selectedEdge.source)}</b> is done.
              </p>
              <p className="text-muted-foreground">Drag the arrow head onto another box to move it, or drop it on empty space to remove it.</p>
              <Button variant="outline" size="sm" onClick={removeSelected}>
                <Trash2 /> Remove arrow
              </Button>
            </div>
          ) : !selectedNode || !d ? (
            <div className="space-y-3 text-sm text-muted-foreground">
              <p className="font-medium text-foreground">How to build a flow</p>
              <p>
                <b className="text-foreground">Connect:</b> drag the round dot under a box and drop it anywhere on the next box. The second step starts after the first one is done.
              </p>
              <p>
                <b className="text-foreground">Wait for two steps:</b> draw two arrows into the same box.
              </p>
              <p>
                <b className="text-foreground">Change an arrow:</b> click it. Use the × to remove it, or drag its head onto another box.
              </p>
              <p>
                <b className="text-foreground">Edit a step:</b> click a box to change its name, days and options here. You can also tick which steps it comes after and leads to, without drawing.
              </p>
              <p>Boxes arrange themselves automatically. Scroll to move around the flow and hold Ctrl while scrolling to zoom. Every flow ends with the Production handover.</p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="p-name">Name</Label>
                <Input id="p-name" value={d.name} onChange={(e) => patch(selectedNode.id, { name: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="p-days">Standard days</Label>
                  <Input id="p-days" type="number" min={0} max={365} value={d.stdDays} onChange={(e) => patch(selectedNode.id, { stdDays: Number(e.target.value) })} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="p-track">Track</Label>
                  <FormSelect key={selectedNode.id} id="p-track" name="track" defaultValue={d.track} options={TRACKS} onValueChange={(v) => patch(selectedNode.id, { track: v })} />
                </div>
              </div>
              <LinkList key={`in-${selectedNode.id}`} title="Comes after" help="This step starts when all ticked steps are done." items={linkItems("in")} onToggle={(id, on) => toggleLink(id, selectedNode.id, on)} />
              {!d.isAcceptance && (
                <LinkList key={`out-${selectedNode.id}`} title="Leads to" help="Ticked steps wait for this one." items={linkItems("out")} onToggle={(id, on) => toggleLink(selectedNode.id, id, on)} />
              )}
              {d.isAcceptance ? (
                <p className="text-xs text-muted-foreground">This is the handover to Production. Every flow ends here, and the Production Manager accepts it.</p>
              ) : (
                <>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox checked={d.skippable} onCheckedChange={(v) => patch(selectedNode.id, { skippable: v === true })} /> Can be skipped
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox checked={d.repeatable} onCheckedChange={(v) => patch(selectedNode.id, { repeatable: v === true, maxRounds: v === true ? (d.maxRounds ?? 3) : null })} /> Repeats in rounds
                  </label>
                  {d.repeatable && (
                    <div className="space-y-1.5 pl-6">
                      <Label htmlFor="p-rounds">Max rounds</Label>
                      <Input id="p-rounds" type="number" min={1} className="w-24" value={d.maxRounds ?? ""} onChange={(e) => patch(selectedNode.id, { maxRounds: e.target.value ? Number(e.target.value) : null })} />
                    </div>
                  )}
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox checked={d.isGate} onCheckedChange={(v) => patch(selectedNode.id, { isGate: v === true, gateRoles: v === true && d.gateRoles.length === 0 ? ["section_head"] : d.gateRoles })} /> Needs a sign-off
                  </label>
                  {d.isGate && (
                    <div className="space-y-1.5 pl-6">
                      <Label>Who can approve</Label>
                      {GATE_ROLES.map((r) => (
                        <label key={r} className="flex items-center gap-2 text-sm">
                          <Checkbox checked={d.gateRoles.includes(r)} onCheckedChange={(v) => patch(selectedNode.id, { gateRoles: v === true ? [...d.gateRoles, r] : d.gateRoles.filter((x) => x !== r) })} />
                          {ROLE_LABELS[r]}
                        </label>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function FlowEditor(props: { flowId: number; stages: EditorStage[] }) {
  return (
    <ReactFlowProvider>
      <Editor {...props} />
    </ReactFlowProvider>
  );
}
