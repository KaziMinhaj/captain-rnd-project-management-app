"use client";

import { useState } from "react";
import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, useReactFlow, type EdgeProps } from "@xyflow/react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * An arrow that is easy to hit: a wide invisible click area, a highlight on
 * hover or selection, and a delete button at its middle.
 */
export function ArrowEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, markerEnd, selected }: EdgeProps) {
  const [hover, setHover] = useState(false);
  const { deleteElements } = useReactFlow();
  const [path, labelX, labelY] = getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 10 });
  const active = hover || selected;

  return (
    <>
      <g onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
        <BaseEdge
          id={id}
          path={path}
          markerEnd={markerEnd}
          interactionWidth={24}
          style={{ stroke: active ? "var(--primary)" : "var(--muted-foreground)", strokeWidth: active ? 2.5 : 1.5, opacity: active ? 1 : 0.7 }}
        />
      </g>
      <EdgeLabelRenderer>
        <button
          type="button"
          aria-label="Remove this arrow"
          title="Remove this arrow"
          onMouseEnter={() => setHover(true)}
          onMouseLeave={() => setHover(false)}
          onClick={() => deleteElements({ edges: [{ id }] })}
          style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`, pointerEvents: active ? "all" : "none" }}
          className={cn(
            "nodrag nopan absolute flex size-6 items-center justify-center rounded-full border bg-background text-muted-foreground shadow-sm transition hover:border-destructive hover:bg-destructive hover:text-white",
            active ? "opacity-100" : "opacity-0",
          )}
        >
          <X className="size-3.5" />
        </button>
      </EdgeLabelRenderer>
    </>
  );
}

export const edgeTypes = { arrow: ArrowEdge };
