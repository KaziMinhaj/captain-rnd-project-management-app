"use client";

import dynamic from "next/dynamic";
import type { EditorStage } from "./flow-editor";

const FlowEditor = dynamic(() => import("./flow-editor").then((m) => m.FlowEditor), {
  ssr: false,
  loading: () => <div className="h-[36rem] animate-pulse rounded-lg border bg-muted/30" />,
});

export function FlowEditorLoader(props: { flowId: number; stages: EditorStage[] }) {
  return <FlowEditor {...props} />;
}
