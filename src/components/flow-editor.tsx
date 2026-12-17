"use client";

import "@xyflow/react/dist/style.css";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import {
  addEdge,
  Background,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
} from "@xyflow/react";
import { LayoutGrid, Plus, Save, ShieldCheck, Trash2 } from "lucide-react";
import { saveFlowAction } from "@/app/actions";
import { autoLayout } from "@/lib/flow-layout";
import { ROLE_LABELS } from "@/lib/permissions";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormSelect } from "@/components/form-select";
import { nodeTypes, type BoxData, type BoxNode } from "./flow-node";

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

const GATE_ROLES = ["admin", "rnd_incharge", "section_head"] as const;
const TRACKS = [
  { value: "common", label: "Shared" },
  { value: "text", label: "Text track" },
  { value: "design", label: "Design track" },
];
const arrow = { type: MarkerType.ArrowClosed } as const;

function toNodes(stages: EditorStage[]): { nodes: BoxNode[]; edges: Edge[] } {
  const edges: Edge[] = stages.flatMap((s) => s.dependsOn.map((d) => ({ id: `${d}->${s.key}`, source: d, target: s.key, markerEnd: arrow })));
  const complete = stages.every((s) => s.posX !== null && s.posY !== null);
  const auto = complete ? {} : autoLayout(stages.map((s) => s.key), edges);
  const nodes: BoxNode[] = stages.map((s) => ({
    id: s.key,
    type: "box",
    position: complete ? { x: s.posX!, y: s.posY! } : auto[s.key],
    deletable: !s.isAcceptance,
    data: { name: s.name, track: s.track, stdDays: s.stdDays, isGate: s.isGate, gateRoles: s.gateRoles, isAcceptance: s.isAcceptance, skippable: s.skippable, repeatable: s.repeatable, maxRounds: s.maxRounds },
  }));
  return { nodes, edges };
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

let counter = 0;

function Editor({ flowId, stages }: { flowId: number; stages: EditorStage[] }) {
  const initial = useMemo(() => toNodes(stages), [stages]);
  const [nodes, setNodes, onNodesChange] = useNodesState<BoxNode>(initial.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(initial.edges);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const { fitView, screenToFlowPosition } = useReactFlow();

  const touch = useCallback(() => {
    setDirty(true);
    setSaved(false);
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const selected = nodes.find((n) => n.selected) ?? null;

  const patch = (id: string, d: Partial<BoxData>) => {
    setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...d } } : n)));
    touch();
  };

  const onConnect = useCallback(
    (c: Connection) => {
      setEdges((es) => addEdge({ ...c, markerEnd: arrow }, es));
      touch();
    },
    [setEdges, touch],
  );
  const isValidConnection = useCallback(
    (c: Connection | Edge) => {
      if (!c.source || !c.target || c.source === c.target) return false;
      if (edges.some((e) => e.source === c.source && e.target === c.target)) return false;
      return !reaches(c.target, c.source, edges); // would close a loop
    },
    [edges],
  );

  const add = (gate: boolean) => {
    const id = `new_${Date.now()}_${counter++}`;
    const c = screenToFlowPosition({ x: window.innerWidth / 2 - 100, y: window.innerHeight / 2 - 100 });
    setNodes((ns) => [
      ...ns.map((n) => ({ ...n, selected: false })),
      { id, type: "box", position: c, selected: true, data: { name: gate ? "New sign-off" : "New step", track: "common", stdDays: 2, isGate: gate, gateRoles: gate ? ["section_head"] : [], isAcceptance: false, skippable: false, repeatable: false, maxRounds: null } },
    ]);
    touch();
  };

  const tidy = () => {
    const pos = autoLayout(nodes.map((n) => n.id), edges);
    setNodes((ns) => ns.map((n) => ({ ...n, position: pos[n.id] })));
    touch();
    setTimeout(() => fitView({ padding: 0.15, duration: 300 }), 50);
  };

  const removeSelected = () => {
    if (!selected || selected.data.isAcceptance) return;
    setNodes((ns) => ns.filter((n) => n.id !== selected.id));
    setEdges((es) => es.filter((e) => e.source !== selected.id && e.target !== selected.id));
    touch();
  };

  const save = () => {
    setError(null);
    start(async () => {
      const res = await saveFlowAction(flowId, {
        nodes: nodes.map((n) => ({ id: n.id, name: n.data.name, track: n.data.track, stdDays: Number(n.data.stdDays), skippable: n.data.skippable, repeatable: n.data.repeatable, maxRounds: n.data.repeatable ? n.data.maxRounds : null, isGate: n.data.isGate, gateRoles: n.data.gateRoles, isAcceptance: n.data.isAcceptance, x: n.position.x, y: n.position.y })),
        edges: edges.map((e) => ({ source: e.source, target: e.target })),
      });
      if (res.ok) {
        setDirty(false);
        setSaved(true);
        // saved boxes keep their ids until the page reloads; reload to pick up generated keys
        window.location.reload();
      } else setError(res.error);
    });
  };

  const d = selected?.data;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" onClick={() => add(false)}>
          <Plus /> Add step
        </Button>
        <Button variant="outline" onClick={() => add(true)}>
          <ShieldCheck /> Add sign-off
        </Button>
        <Button variant="outline" onClick={tidy}>
          <LayoutGrid /> Tidy up
        </Button>
        <Button variant="outline" onClick={removeSelected} disabled={!selected || !!d?.isAcceptance}>
          <Trash2 /> Delete selected
        </Button>
        <div className="ml-auto flex items-center gap-3">
          {dirty && <span className="text-sm text-amber-600">Unsaved changes</span>}
          {saved && <span className="text-sm text-muted-foreground">Saved</span>}
          <Button onClick={save} disabled={pending || !dirty}>
            <Save /> {pending ? "Saving…" : "Save flow"}
          </Button>
        </div>
      </div>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="h-[36rem] rounded-lg border bg-muted/20">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onNodeDragStop={touch}
            onNodesDelete={touch}
            onEdgesDelete={touch}
            onConnect={onConnect}
            isValidConnection={isValidConnection}
            fitView
            fitViewOptions={{ padding: 0.15, maxZoom: 1 }}
            deleteKeyCode={["Backspace", "Delete"]}
            proOptions={{ hideAttribution: true }}
            minZoom={0.2}
          >
            <Background gap={20} />
            <Controls />
            <MiniMap pannable zoomable className="!hidden md:!block" />
          </ReactFlow>
        </div>

        <div className="rounded-lg border p-4">
          {!selected || !d ? (
            <p className="text-sm text-muted-foreground">
              Click a box to edit it. Drag from the dot at the bottom of a box to the dot at the top of another box to draw an arrow: the second step starts after the first is done. Two arrows into one box mean it waits for both.
            </p>
          ) : (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="p-name">Name</Label>
                <Input id="p-name" value={d.name} onChange={(e) => patch(selected.id, { name: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="p-days">Standard days</Label>
                  <Input id="p-days" type="number" min={0} max={365} value={d.stdDays} onChange={(e) => patch(selected.id, { stdDays: Number(e.target.value) })} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="p-track">Track</Label>
                  <FormSelect key={selected.id} id="p-track" name="track" defaultValue={d.track} options={TRACKS} onValueChange={(v) => patch(selected.id, { track: v })} />
                </div>
              </div>
              {d.isAcceptance ? (
                <p className="text-xs text-muted-foreground">This is the handover to Production. Every flow ends here, and the Production Manager accepts it.</p>
              ) : (
                <>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox checked={d.skippable} onCheckedChange={(v) => patch(selected.id, { skippable: v === true })} /> Can be skipped
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox checked={d.repeatable} onCheckedChange={(v) => patch(selected.id, { repeatable: v === true, maxRounds: v === true ? (d.maxRounds ?? 3) : null })} /> Repeats in rounds
                  </label>
                  {d.repeatable && (
                    <div className="space-y-1.5 pl-6">
                      <Label htmlFor="p-rounds">Max rounds</Label>
                      <Input id="p-rounds" type="number" min={1} className="w-24" value={d.maxRounds ?? ""} onChange={(e) => patch(selected.id, { maxRounds: e.target.value ? Number(e.target.value) : null })} />
                    </div>
                  )}
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox checked={d.isGate} onCheckedChange={(v) => patch(selected.id, { isGate: v === true, gateRoles: v === true && d.gateRoles.length === 0 ? ["section_head"] : d.gateRoles })} /> Needs a sign-off
                  </label>
                  {d.isGate && (
                    <div className="space-y-1.5 pl-6">
                      <Label>Who can approve</Label>
                      {GATE_ROLES.map((r) => (
                        <label key={r} className="flex items-center gap-2 text-sm">
                          <Checkbox checked={d.gateRoles.includes(r)} onCheckedChange={(v) => patch(selected.id, { gateRoles: v === true ? [...d.gateRoles, r] : d.gateRoles.filter((x) => x !== r) })} />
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
