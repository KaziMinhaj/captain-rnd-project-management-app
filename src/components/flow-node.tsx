"use client";

import { Handle, Position, useConnectionStore, type Node, type NodeProps } from "@xyflow/react";
import { BookOpenCheck, Check, Minus, Repeat, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import type { StepState } from "@/components/stage-stepper";

export type BoxData = {
  name: string;
  track: string;
  stdDays: number;
  isGate: boolean;
  gateRoles: string[];
  isAcceptance: boolean;
  skippable: boolean;
  repeatable: boolean;
  maxRounds: number | null;
  /** Set on the project diagram only. */
  state?: StepState;
  /** Project diagram: nodes are not connectable. */
  readonly?: boolean;
  detail?: string;
  /** Editor: this box breaks a flow rule (shown with a red outline). */
  problem?: boolean;
} & Record<string, unknown>;
export type BoxNode = Node<BoxData, "box">;

export const TRACK_LABEL: Record<string, string> = { common: "Shared", text: "Text track", design: "Design track" };
const STRIPE: Record<string, string> = { common: "bg-slate-400", text: "bg-blue-500", design: "bg-violet-500" };

const STATE_CLASS: Record<StepState, string> = {
  done: "border-primary bg-primary text-primary-foreground",
  current: "border-primary bg-card ring-4 ring-primary/20",
  blocked: "border-destructive bg-card ring-4 ring-destructive/20",
  skipped: "border-dashed bg-muted text-muted-foreground",
  upcoming: "bg-card text-card-foreground",
};

export function FlowBox({ id, data, selected }: NodeProps<BoxNode>) {
  const st = data.state;
  const conn = useConnectionStore((s) => s.connection);
  const connecting = !data.readonly && conn.inProgress;
  const isTarget = connecting && conn.toNode?.id === id && conn.fromNode?.id !== id;
  return (
    <div
      className={cn(
        "group relative w-56 rounded-lg border shadow-sm transition-shadow",
        st ? STATE_CLASS[st] : "bg-card text-card-foreground",
        selected && !st && "ring-2 ring-primary",
        data.isAcceptance && !st && "border-primary/60",
        data.problem && !st && "border-destructive ring-2 ring-destructive/40",
        isTarget && (conn.isValid === false ? "ring-4 ring-destructive/40" : "ring-4 ring-primary/40"),
      )}
    >
      {!st && <span className={cn("absolute inset-y-0 left-0 w-1.5 rounded-l-lg", STRIPE[data.track] ?? STRIPE.common)} />}
      <div className="space-y-1 py-2.5 pr-3 pl-4">
        <div className="flex items-start gap-1.5">
          <span className="flex-1 text-sm leading-tight font-medium">{data.name || "Untitled"}</span>
          {st === "done" && <Check className="mt-0.5 size-4 shrink-0" />}
          {st === "skipped" && <Minus className="mt-0.5 size-4 shrink-0" />}
          {!st && data.isGate && <ShieldCheck className="mt-0.5 size-4 shrink-0 text-amber-600" />}
          {!st && data.isAcceptance && <BookOpenCheck className="mt-0.5 size-4 shrink-0 text-primary" />}
        </div>
        <div className={cn("flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs", st === "done" ? "text-primary-foreground/80" : "text-muted-foreground")}>
          <span>{data.stdDays}d</span>
          <span>{TRACK_LABEL[data.track] ?? data.track}</span>
          {data.isGate && <span>Sign-off</span>}
          {data.isAcceptance && <span>Handover</span>}
          {data.skippable && <span>Skippable</span>}
          {data.repeatable && (
            <span className="inline-flex items-center gap-0.5">
              <Repeat className="size-3" />
              {data.maxRounds ? `max ${data.maxRounds}` : "rounds"}
            </span>
          )}
        </div>
        {data.detail && <div className="truncate text-xs opacity-80">{data.detail}</div>}
      </div>
      {data.readonly ? (
        <>
          <Handle type="target" position={Position.Top} isConnectable={false} className="!opacity-0" />
          {!data.isAcceptance && <Handle type="source" position={Position.Bottom} isConnectable={false} className="!opacity-0" />}
        </>
      ) : (
        <>
          {/* The whole box accepts a dropped arrow; it only catches the mouse while an arrow is being drawn. */}
          <Handle
            type="target"
            position={Position.Top}
            isConnectableStart={false}
            className="!absolute !inset-0 !h-full !w-full !translate-x-0 !translate-y-0 !transform-none !rounded-lg !border-0 !bg-transparent !opacity-0"
            style={{ pointerEvents: connecting ? "all" : "none" }}
          />
          {!data.isAcceptance && (
            <Handle
              type="source"
              position={Position.Bottom}
              title="Drag onto the next step to connect"
              className="!size-4 !border-2 !border-primary !bg-background transition-transform group-hover:!scale-125 hover:!bg-primary"
            />
          )}
        </>
      )}
    </div>
  );
}

export const nodeTypes = { box: FlowBox };
