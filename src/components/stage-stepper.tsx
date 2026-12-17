import { Check, Minus } from "lucide-react";
import { addRoundAction, unskipStageAction } from "@/app/actions";
import { fmtDate } from "./status";
import { QuickAction, type StageRow } from "./stage-card";
import { cn } from "@/lib/utils";

const TRACK: Record<string, string> = { common: "Shared", text: "Text", design: "Design" };

export type StepState = "done" | "skipped" | "current" | "blocked" | "upcoming";

export function stepState(row: StageRow, ready: boolean): StepState {
  const st = row.s.status;
  if (st === "done" || st === "approved") return "done";
  if (st === "skipped") return "skipped";
  if (st === "blocked") return "blocked";
  if (st === "in_progress" || ready) return "current";
  return "upcoming";
}

function Node({ state }: { state: StepState }) {
  const base = "relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full";
  if (state === "done")
    return (
      <span className={cn(base, "bg-primary text-primary-foreground")}>
        <Check className="size-4" />
      </span>
    );
  if (state === "skipped")
    return (
      <span className={cn(base, "bg-muted text-muted-foreground")}>
        <Minus className="size-4" />
      </span>
    );
  if (state === "current" || state === "blocked")
    return (
      <span className={cn(base, "border-2 bg-background ring-4", state === "blocked" ? "border-destructive ring-destructive/20" : "border-primary ring-primary/15")}>
        <span className={cn("size-2.5 rounded-full", state === "blocked" ? "bg-destructive" : "bg-primary")} />
      </span>
    );
  return (
    <span className={cn(base, "bg-muted")}>
      <span className="size-2.5 rounded-full bg-muted-foreground/30" />
    </span>
  );
}

export function StageStepper({ rows, ready, canRestructure, back, today }: { rows: StageRow[]; ready: Set<string>; canRestructure: boolean; back: string; today: string }) {
  return (
    <ol>
      {rows.map((r, i) => {
        const s = r.s;
        const state = stepState(r, ready.has(s.stageKey));
        const last = i === rows.length - 1;
        const overdue = !!s.deadline && s.deadline < today && (state === "current" || state === "blocked" || state === "upcoming");
        return (
          <li key={s.id} id={`step-${s.id}`} className={cn("relative flex gap-4", !last && "pb-6")}>
            {!last && <span aria-hidden className={cn("absolute left-[15px] top-8 bottom-0 w-0.5", state === "done" || state === "skipped" ? "bg-primary" : "bg-border")} />}
            <Node state={state} />
            <div className="min-w-0 flex-1 pt-0.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className={cn("font-medium leading-6", state === "upcoming" && "text-muted-foreground", state === "skipped" && "text-muted-foreground line-through")}>{s.name}</span>
                {s.round > 1 && <span className="text-xs text-muted-foreground">Round {s.round}</span>}
                <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">{TRACK[s.track] ?? s.track}</span>
                {state === "current" && <span className="text-xs font-medium text-primary">Current</span>}
                {state === "blocked" && <span className="text-xs font-medium text-destructive">Blocked</span>}
              </div>
              <p className="text-sm text-muted-foreground">
                {state === "skipped" ? `Skipped: ${s.skipReason}` : r.assignee ? `${r.assignee} · ` : ""}
                {state !== "skipped" && (
                  <span className={overdue ? "font-medium text-destructive" : ""}>
                    {state === "done" ? "Completed" : overdue ? "Overdue, due" : "Due"} {fmtDate(state === "done" && s.completedAt ? s.completedAt.toISOString().slice(0, 10) : s.deadline)}
                  </span>
                )}
              </p>
              {canRestructure && (state === "skipped" || (state === "done" && s.repeatable)) && (
                <div className="mt-1.5">
                  {state === "skipped" ? (
                    <QuickAction action={unskipStageAction} stageId={s.id} back={back} variant="outline">
                      Restore step
                    </QuickAction>
                  ) : (
                    <QuickAction action={addRoundAction} stageId={s.id} back={back} variant="outline">
                      Another round
                    </QuickAction>
                  )}
                </div>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
