"use client";

import "@xyflow/react/dist/style.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { Background, Controls, MarkerType, ReactFlow, ReactFlowProvider, useNodesInitialized, useReactFlow, type Edge } from "@xyflow/react";
import { autoLayout } from "@/lib/flow-layout";
import { nodeTypes, type BoxNode } from "./flow-node";
import type { StepState } from "./stage-stepper";

export interface DiagramStage {
  key: string;
  name: string;
  track: string;
  dependsOn: string[];
  stdDays: number;
  isGate: boolean;
  gateRoles: string[];
  isAcceptance: boolean;
  skippable: boolean;
  repeatable: boolean;
  maxRounds: number | null;
  posX: number | null;
  posY: number | null;
  state: StepState;
  detail?: string;
}

/** Read-only picture of the project's flow, coloured by progress. */
export function FlowDiagram({ stages }: { stages: DiagramStage[] }) {
  return (
    <ReactFlowProvider>
      <Diagram stages={stages} />
    </ReactFlowProvider>
  );
}

function Diagram({ stages }: { stages: DiagramStage[] }) {
  const { fitView } = useReactFlow();
  const measured = useNodesInitialized();
  const box = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  // The tab panel can be zero-sized when the diagram mounts; fit once it really has a size.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setVisible(el.clientWidth > 0 && el.clientHeight > 0));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (measured && visible) fitView({ padding: 0.15, maxZoom: 1 });
  }, [measured, visible, fitView]);
  const { nodes, edges } = useMemo(() => {
    const edges: Edge[] = stages.flatMap((s) =>
      s.dependsOn.map((d) => ({ id: `${d}->${s.key}`, source: d, target: s.key, type: "smoothstep", markerEnd: { type: MarkerType.ArrowClosed }, animated: stages.find((x) => x.key === d)?.state === "done" && s.state === "current" })),
    );
    const complete = stages.every((s) => s.posX !== null && s.posY !== null);
    const auto = complete ? {} : autoLayout(stages.map((s) => s.key), edges);
    const nodes: BoxNode[] = stages.map((s) => ({
      id: s.key,
      type: "box",
      position: complete ? { x: s.posX!, y: s.posY! } : auto[s.key],
      draggable: false,
      selectable: false,
      data: { name: s.name, track: s.track, stdDays: s.stdDays, isGate: s.isGate, gateRoles: s.gateRoles, isAcceptance: s.isAcceptance, skippable: s.skippable, repeatable: s.repeatable, maxRounds: s.maxRounds, state: s.state, readonly: true, detail: s.detail },
    }));
    return { nodes, edges };
  }, [stages]);

  return (
    <div ref={box} className="h-[34rem] rounded-lg border bg-muted/20">
      <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} fitView fitViewOptions={{ padding: 0.15, maxZoom: 1 }} nodesDraggable={false} nodesConnectable={false} elementsSelectable={false} proOptions={{ hideAttribution: true }} minZoom={0.2}>
        <Background gap={20} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}
