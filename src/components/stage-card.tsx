import { CalendarClock, ChevronsRight, Hand, NotebookPen, UserPlus } from "lucide-react";
import {
  addRoundAction,
  approveGateAction,
  assignStageAction,
  blockStageAction,
  completeStageAction,
  setStageDeadlineAction,
  setStageNoteAction,
  skipStageAction,
  startStageAction,
  unblockStageAction,
  unskipStageAction,
} from "@/app/actions";
import { canApproveGate, canAssign, canChangeDeadline, canSkipStage, canUpdateStage, type Actor, type ProjectCtx, type Role } from "@/lib/permissions";
import { roundsExceeded } from "@/lib/workflow";
import { ageInDays, type getProjectDetail } from "@/server/queries";
import { ActionDialog } from "./action-dialog";
import { FormSelect } from "./form-select";
import { StatusPill, Tag, fmtDate } from "./status";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

type Detail = NonNullable<Awaited<ReturnType<typeof getProjectDetail>>>;
type StageRow = Detail["stages"][number];

function Ids({ stageId, back }: { stageId: number; back: string }) {
  return (
    <>
      <input type="hidden" name="stageId" value={stageId} />
      <input type="hidden" name="back" value={back} />
    </>
  );
}

function QuickAction({ action, stageId, back, children, variant = "default" }: { action: (f: FormData) => void | Promise<void>; stageId: number; back: string; children: React.ReactNode; variant?: "default" | "outline" }) {
  return (
    <form action={action}>
      <Ids stageId={stageId} back={back} />
      <Button type="submit" size="sm" variant={variant}>
        {children}
      </Button>
    </form>
  );
}

export function StageCard({
  row,
  ready,
  actor,
  project,
  team,
  stuckDays,
  back,
  today,
}: {
  row: StageRow;
  ready: boolean;
  actor: Actor;
  project: ProjectCtx & { id: number; sectionId: number };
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
  const complete = s.status === "done" || s.status === "approved";
  const overdue = !!s.deadline && s.deadline < today && !["done", "approved", "skipped"].includes(s.status);
  const since = s.startedAt ?? s.enteredStageAt;
  const age = since ? ageInDays(since) : 0;
  const working = s.status === "in_progress" || s.status === "blocked";
  const stuck = working && age >= stuckDays;
  const assignable = team.filter((t) => t.role !== "production_manager" && (t.role === "admin" || t.role === "rnd_incharge" || t.sectionId === project.sectionId));
  const dim = s.status === "skipped" || (s.status === "not_started" && !ready);

  return (
    <Card id={`stage-${s.id}`} size="sm" className={cn("scroll-mt-20", dim && "bg-muted/40", s.status === "in_progress" && "ring-2 ring-sky-300", s.status === "blocked" && "ring-2 ring-red-300")}>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn("font-medium", s.status === "skipped" && "text-muted-foreground line-through")}>{s.name}</span>
          <StatusPill status={s.status} />
          {s.isGate && <Tag tone="violet">Sign-off</Tag>}
          {s.round > 1 && (
            <Tag tone={overRounds ? "orange" : "grey"}>
              Round {s.round}
              {s.maxRounds ? ` of ${s.maxRounds}` : ""}
              {overRounds ? " · over limit" : ""}
            </Tag>
          )}
          {s.status === "not_started" && ready && <Tag tone="blue">Ready to start</Tag>}
          <span className={cn("ml-auto text-xs", overdue ? "font-medium text-destructive" : "text-muted-foreground")}>
            {overdue ? "Overdue · " : "Due "}
            {fmtDate(s.deadline)}
          </span>
        </div>

        <p className="text-xs text-muted-foreground">
          {row.assignee ? `Assigned to ${row.assignee}` : "Unassigned"}
          {working && <span className={stuck ? "font-medium text-destructive" : ""}> · {age}d here{stuck ? " (stuck)" : ""}</span>}
          <span> · {s.stdDays}d standard</span>
        </p>

        {s.status === "blocked" && (
          <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
            Waiting on <b>{s.blockedOn}</b>: {s.blockedReason}
          </p>
        )}
        {s.status === "skipped" && <p className="text-sm text-muted-foreground">Skipped: {s.skipReason}</p>}
        {s.note && <p className="whitespace-pre-wrap rounded-md bg-muted px-3 py-2 text-sm">{s.note}</p>}

        <div className="flex flex-wrap items-center gap-1">
          {s.status === "not_started" && ready && canUpdate && (
            <QuickAction action={startStageAction} stageId={s.id} back={back}>
              Start
            </QuickAction>
          )}
          {s.status === "in_progress" && canUpdate && !s.isGate && (
            <QuickAction action={completeStageAction} stageId={s.id} back={back}>
              {s.isAcceptance ? "Hand over to Production" : "Mark done"}
            </QuickAction>
          )}
          {s.status === "in_progress" && s.isGate && canApprove && (
            <QuickAction action={approveGateAction} stageId={s.id} back={back}>
              Approve
            </QuickAction>
          )}
          {s.status === "blocked" && canUpdate && (
            <QuickAction action={unblockStageAction} stageId={s.id} back={back} variant="outline">
              Unblock
            </QuickAction>
          )}
          {complete && s.repeatable && canUpdate && (
            <QuickAction action={addRoundAction} stageId={s.id} back={back} variant="outline">
              Another round
            </QuickAction>
          )}
          {s.status === "skipped" && canSkip && (
            <QuickAction action={unskipStageAction} stageId={s.id} back={back} variant="outline">
              Restore stage
            </QuickAction>
          )}

          {canAssignHere && s.status !== "skipped" && !complete && (
            <ActionDialog trigger={<><UserPlus /> Assign</>} title="Assign this stage" description={`Who is responsible for “${s.name}”?`} action={assignStageAction}>
              <Ids stageId={s.id} back={back} />
              <div className="space-y-2">
                <Label htmlFor={`assignee-${s.id}`}>Person</Label>
                <FormSelect id={`assignee-${s.id}`} name="assigneeId" defaultValue={s.assigneeId ?? ""} placeholder="Unassigned" options={[{ value: "", label: "Unassigned" }, ...assignable.map((t) => ({ value: t.id, label: t.name }))]} />
              </div>
            </ActionDialog>
          )}
          {canDeadline && !complete && s.status !== "skipped" && (
            <ActionDialog trigger={<><CalendarClock /> Deadline</>} title="Change deadline" description="A reason is required and is kept in the project history." action={setStageDeadlineAction}>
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
            <ActionDialog trigger={<><NotebookPen /> {s.note ? "Edit note" : "Add note"}</>} title="Stage note" action={setStageNoteAction} submitLabel="Save note">
              <Ids stageId={s.id} back={back} />
              <Textarea name="note" rows={4} defaultValue={s.note} aria-label="Note" />
            </ActionDialog>
          )}
          {s.status === "in_progress" && canUpdate && (
            <ActionDialog trigger={<><Hand /> Block</>} title="Mark as blocked" description="Say who or what this stage is waiting on." action={blockStageAction} submitLabel="Block stage" submitVariant="destructive">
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
          {canSkip && ["not_started", "in_progress", "blocked"].includes(s.status) && (
            <ActionDialog trigger={<><ChevronsRight /> Skip</>} title="Skip this stage" description="The next stages will unlock as if this one were finished." action={skipStageAction} submitLabel="Skip stage" submitVariant="destructive">
              <Ids stageId={s.id} back={back} />
              <div className="space-y-2">
                <Label htmlFor={`sk-${s.id}`}>Reason</Label>
                <Input id={`sk-${s.id}`} name="reason" required placeholder="Why is it being skipped?" />
              </div>
            </ActionDialog>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
