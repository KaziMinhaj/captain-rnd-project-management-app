"use client";

import dynamic from "next/dynamic";
import type { DiagramStage } from "./flow-diagram";

const FlowDiagram = dynamic(() => import("./flow-diagram").then((m) => m.FlowDiagram), {
  ssr: false,
  loading: () => <div className="h-[34rem] animate-pulse rounded-lg border bg-muted/30" />,
});

export function FlowDiagramLoader({ stages }: { stages: DiagramStage[] }) {
  return <FlowDiagram stages={stages} />;
}
