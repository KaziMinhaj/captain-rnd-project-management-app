import { CalendarClock, ChevronsRight, Hand, NotebookPen, UserPlus } from "lucide-react";
import {
  approveGateAction,
  assignStageAction,
  blockStageAction,
  completeStageAction,
  setStageDeadlineAction,
  setStageNoteAction,
  skipStageAction,
  startStageAction,
  unblockStageAction,
} from "@/app/actions";
import { canApproveGate, canAssign, canChangeDeadline, canSkipStage, canUpdateStage, type Actor, type ProjectCtx, type Role } from "@/lib/permissions";
import { roundsExceeded } from "@/lib/workflow";
import { ageInDays, type getProjectDetail } from "@/server/queries";
import { ActionDialog } from "./action-dialog";
import { FormSelect } from "./form-select";
import { StatusPill, Tag, TrackTag, fmtDate } from "./status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

type Detail = NonNullable<Awaited<ReturnType<typeof getProjectDetail>>>;
export type StageRow = Detail["stages"][number];

export function Ids({ stageId, back }: { stageId: number; back: string }) {
  return (
    <>
      <input type="hidden" name="stageId" value={stageId} />
      <input type="hidden" name="back" value={back} />
    </>
  );
}

export function QuickAction({ action, stageId, back, children, variant = "default" }: { action: (f: FormData) => void | Promise<void>; stageId: number; back: string; children: React.ReactNode; variant?: "default" | "outline" }) {
  return (
    <form action={action}>
      <Ids stageId={stageId} back={back} />
      <Button type="submit" size="sm" variant={variant}>
        {children}
      </Button>
    </form>
  );
}

/** One stage that is being worked on (or ready to be): its details, the move-on button and every stage-level action. */
export function CurrentStage({
  row,
  nextNames,
  nextStart,
  actor,
  project,
  team,
  stuckDays,
  back,
  today,
}: {
  row: StageRow;
  nextNames: string[];
  nextStart: string | null;
  actor: Actor;
  project: ProjectCtx & { id: number };
  team: Detail["team"];
  stuckDays: number;
  back: string;
  today: string;
}) {
  const s = row.s;
  const ctx = { assigneeId: s.assigneeId, skippable: s.skippable, isGate: s.isGate, gateRoles: s.gateRoles as Role[] };
  const canUpdate = canUpdateStage(actor, project, ctx);
  const canApprove = canApproveGate(actor, project, ctx);
  const canSkip = canSkipStage(actor, project, ctx) && !s.isAcceptance;
  const canAssignHere = canAssign(actor, project);
  const canDeadline = canChangeDeadline(actor, project);
  const overRounds = roundsExceeded(s.round, s.maxRounds);
  const overdue = !!s.deadline && s.deadline < today;
  const since = s.startedAt ?? s.enteredStageAt;
  const age = since ? ageInDays(since) : 0;
  const working = s.status === "in_progress" || s.status === "blocked";
  const stuck = working && age >= stuckDays;
  const assignable = team.filter((t) => t.role !== "production_manager" && (t.role === "admin" || t.role === "rnd_incharge" || t.sectionId === project.sectionId));

  const notStarted = s.status === "not_started";
  const mayMove = notStarted ? canUpdate : s.status === "in_progress" ? (s.isGate ? canApprove : canUpdate) : false;
  const moveLabel = notStarted ? "Start this step" : s.isAcceptance ? "Hand over to Production" : s.isGate ? "Approve & move on" : "Move to next step";
  const moveAction = notStarted ? startStageAction : s.isGate ? approveGateAction : completeStageAction;

  return (
    <div className="space-y-4 px-5 py-4" id={`stage-${s.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold tracking-tight">{s.name}</h3>
            <StatusPill status={notStarted ? "ready" : s.status} />
            <TrackTag track={s.track} />
            {s.isGate && <Tag tone="violet">Sign-off</Tag>}
            {s.round > 1 && (
              <Tag tone={overRounds ? "orange" : "grey"}>
                Round {s.round}
                {s.maxRounds ? ` of ${s.maxRounds}` : ""}
                {overRounds ? " · over limit" : ""}
              </Tag>
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            {row.assignee ? `Assigned to ${row.assignee}` : "Not assigned"} · {s.stdDays}d standard
            {working && <span className={stuck ? "font-medium text-destructive" : ""}> · {age}d on this step{stuck ? " (stuck)" : ""}</span>}
          </p>
          <p className={cn("text-sm", overdue ? "font-medium text-destructive" : "text-muted-foreground")}>
            {overdue ? "Overdue, was due " : "Due "}
            {fmtDate(s.deadline)}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {s.status === "blocked" && canUpdate && (
            <form action={unblockStageAction}>
              <Ids stageId={s.id} back={back} />
              <Button type="submit" variant="outline">
                Unblock
              </Button>
            </form>
          )}
          {mayMove && (
            <ActionDialog
              trigger={moveLabel}
              triggerVariant="default"
              triggerSize="default"
              title={notStarted ? `Start “${s.name}”?` : `${moveLabel}?`}
              description={
                notStarted
                  ? "The step will be marked as in progress."
                  : `“${s.name}” will be marked as finished.${nextNames.length ? ` Next: ${nextNames.join(", ")}.` : ""}`
              }
              action={moveAction}
              submitLabel="Confirm"
            >
              <Ids stageId={s.id} back={back} />
            </ActionDialog>
          )}
        </div>
      </div>

      {s.status === "blocked" && (
        <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          Waiting on <b>{s.blockedOn}</b>: {s.blockedReason}
        </p>
      )}
      {s.note && <p className="whitespace-pre-wrap rounded-md bg-muted px-3 py-2 text-sm">{s.note}</p>}

      <div className="flex flex-wrap items-center gap-1 border-t pt-3">
        {canAssignHere && (
          <ActionDialog trigger={<><UserPlus /> Assign</>} title="Assign this step" description={`Who is responsible for “${s.name}”?`} action={assignStageAction}>
            <Ids stageId={s.id} back={back} />
            <div className="space-y-2">
              <Label htmlFor={`assignee-${s.id}`}>Person</Label>
              <FormSelect id={`assignee-${s.id}`} name="assigneeId" defaultValue={s.assigneeId ?? ""} placeholder="Unassigned" options={[{ value: "", label: "Unassigned" }, ...assignable.map((t) => ({ value: t.id, label: t.name }))]} />
            </div>
          </ActionDialog>
        )}
        {canDeadline && (
          <ActionDialog trigger={<><CalendarClock /> Set deadline</>} title="Change deadline" description="A reason is required and is kept in the project history." action={setStageDeadlineAction}>
            <Ids stageId={s.id} back={back} />
            <div className="space-y-2">
              <Label htmlFor={`dl-${s.id}`}>New date</Label>
              <Input id={`dl-${s.id}`} type="date" name="deadline" required defaultValue={s.deadline ?? ""} />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`dlr-${s.id}`}>Reason</Label>
              <Input id={`dlr-${s.id}`} name="reason" required placeholder="Why is it changing?" />
            </div>
          </ActionDialog>
        )}
        {canUpdate && (
          <ActionDialog trigger={<><NotebookPen /> {s.note ? "Edit note" : "Add note"}</>} title="Step note" action={setStageNoteAction} submitLabel="Save note">
            <Ids stageId={s.id} back={back} />
            <Textarea name="note" rows={4} defaultValue={s.note} aria-label="Note" />
          </ActionDialog>
        )}
        {s.status === "in_progress" && canUpdate && (
          <ActionDialog trigger={<><Hand /> Block</>} title="Mark as blocked" description="Say who or what this step is waiting on." action={blockStageAction} submitLabel="Block step" submitVariant="destructive">
            <Ids stageId={s.id} back={back} />
            <div className="space-y-2">
              <Label htmlFor={`bo-${s.id}`}>Waiting on</Label>
              <Input id={`bo-${s.id}`} name="blockedOn" required placeholder="Person or team" />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`br-${s.id}`}>Reason</Label>
              <Input id={`br-${s.id}`} name="reason" required />
            </div>
          </ActionDialog>
        )}
        {canSkip && (
          <ActionDialog trigger={<><ChevronsRight /> Skip</>} title="Skip this step" description="The next steps will unlock as if this one were finished." action={skipStageAction} submitLabel="Skip step" submitVariant="destructive">
            <Ids stageId={s.id} back={back} />
            <div className="space-y-2">
              <Label htmlFor={`sk-${s.id}`}>Reason</Label>
              <Input id={`sk-${s.id}`} name="reason" required placeholder="Why is it being skipped?" />
            </div>
          </ActionDialog>
        )}
      </div>

      {nextNames.length > 0 && (
        <p className="rounded-md bg-muted/60 px-3 py-2 text-sm">
          <span className="text-muted-foreground">Next up: </span>
          <b className="font-medium">{nextNames.join(", ")}</b>
          {nextStart && <span className="text-muted-foreground"> · expected to start {fmtDate(nextStart)}</span>}
        </p>
      )}
    </div>
  );
}
