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
import { StatusPill, fmtDate } from "./ui";

type Detail = NonNullable<Awaited<ReturnType<typeof getProjectDetail>>>;
type StageRow = Detail["stages"][number];

function Hidden({ stageId, back }: { stageId: number; back: string }) {
  return (
    <>
      <input type="hidden" name="stageId" value={stageId} />
      <input type="hidden" name="back" value={back} />
    </>
  );
}

function Fold({ label, children, danger }: { label: string; children: React.ReactNode; danger?: boolean }) {
  return (
    <details className="group">
      <summary className={`cursor-pointer list-none text-xs font-medium underline-offset-2 hover:underline ${danger ? "text-red-700" : "text-accent"}`}>{label}</summary>
      <div className="mt-2 rounded-lg bg-stone-50 p-3">{children}</div>
    </details>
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
  const stuck = (s.status === "in_progress" || s.status === "blocked") && age >= stuckDays;
  const assignable = team.filter((t) => t.role !== "production_manager" && (t.role === "admin" || t.role === "rnd_incharge" || t.sectionId === project.sectionId));
  const dim = s.status === "skipped" || (s.status === "not_started" && !ready);

  return (
    <li id={`stage-${s.id}`} className={`card p-3 ${dim ? "bg-stone-50/70" : ""} ${s.status === "in_progress" ? "border-sky-300" : ""} ${s.status === "blocked" ? "border-red-300" : ""}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`font-medium ${s.status === "skipped" ? "text-stone-500 line-through" : ""}`}>{s.name}</span>
        <StatusPill status={s.status} />
        {s.isGate && <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs text-indigo-800 ring-1 ring-inset ring-indigo-200">Sign-off</span>}
        {s.round > 1 && (
          <span className={`rounded-full px-2 py-0.5 text-xs ring-1 ring-inset ${overRounds ? "bg-orange-50 text-orange-800 ring-orange-200" : "bg-stone-100 text-stone-600 ring-stone-200"}`}>
            Round {s.round}{s.maxRounds ? ` of ${s.maxRounds}` : ""}{overRounds ? " · over limit" : ""}
          </span>
        )}
        {s.status === "not_started" && ready && <span className="text-xs font-medium text-accent">Ready to start</span>}
        <span className={`ml-auto text-xs ${overdue ? "font-medium text-red-700" : "text-muted"}`}>{overdue ? "Overdue · " : "Due "}{fmtDate(s.deadline)}</span>
      </div>

      <div className="mt-1 text-xs text-muted">
        {row.assignee ? `Assigned to ${row.assignee}` : "Unassigned"}
        {(s.status === "in_progress" || s.status === "blocked") && <span className={stuck ? "font-medium text-red-700" : ""}> · {age}d here{stuck ? " (stuck)" : ""}</span>}
        <span> · {s.stdDays}d standard</span>
      </div>
      {s.status === "blocked" && <p className="mt-1 rounded bg-red-50 px-2 py-1 text-xs text-red-800">Waiting on <b>{s.blockedOn}</b>: {s.blockedReason}</p>}
      {s.status === "skipped" && <p className="mt-1 text-xs text-stone-500">Skipped: {s.skipReason}</p>}
      {s.note && <p className="mt-1 whitespace-pre-wrap text-sm">{s.note}</p>}

      <div className="mt-2 flex flex-wrap items-center gap-2">
        {s.status === "not_started" && ready && canUpdate && (
          <form action={startStageAction}><Hidden stageId={s.id} back={back} /><button className="btn">Start</button></form>
        )}
        {s.status === "in_progress" && canUpdate && !s.isGate && (
          <form action={completeStageAction}><Hidden stageId={s.id} back={back} /><button className="btn">{s.isAcceptance ? "Hand over to Production" : "Mark done"}</button></form>
        )}
        {s.status === "in_progress" && s.isGate && canApprove && (
          <form action={approveGateAction}><Hidden stageId={s.id} back={back} /><button className="btn">Approve</button></form>
        )}
        {s.status === "blocked" && canUpdate && (
          <form action={unblockStageAction}><Hidden stageId={s.id} back={back} /><button className="btn-ghost">Unblock</button></form>
        )}
        {complete && s.repeatable && canUpdate && (
          <form action={addRoundAction}><Hidden stageId={s.id} back={back} /><button className="btn-ghost">Another round</button></form>
        )}
        {s.status === "skipped" && canSkip && (
          <form action={unskipStageAction}><Hidden stageId={s.id} back={back} /><button className="btn-ghost">Restore stage</button></form>
        )}
      </div>

      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
        {s.status === "in_progress" && canUpdate && (
          <Fold label="Mark blocked">
            <form action={blockStageAction} className="grid gap-2 sm:grid-cols-2">
              <Hidden stageId={s.id} back={back} />
              <input name="blockedOn" required placeholder="Waiting on (person / team)" className="input" />
              <input name="reason" required placeholder="Reason" className="input" />
              <button className="btn-danger sm:w-fit">Block stage</button>
            </form>
          </Fold>
        )}
        {canSkip && ["not_started", "in_progress", "blocked"].includes(s.status) && (
          <Fold label="Skip this stage">
            <form action={skipStageAction} className="flex flex-wrap gap-2">
              <Hidden stageId={s.id} back={back} />
              <input name="reason" required placeholder="Why is it being skipped?" className="input min-w-64 flex-1" />
              <button className="btn-danger">Skip</button>
            </form>
          </Fold>
        )}
        {canAssignHere && s.status !== "skipped" && !complete && (
          <Fold label="Assign">
            <form action={assignStageAction} className="flex flex-wrap gap-2">
              <Hidden stageId={s.id} back={back} />
              <select name="assigneeId" defaultValue={s.assigneeId ?? ""} className="input w-64">
                <option value="">Unassigned</option>
                {assignable.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
              <button className="btn">Save</button>
            </form>
          </Fold>
        )}
        {canDeadline && !complete && s.status !== "skipped" && (
          <Fold label="Change deadline">
            <form action={setStageDeadlineAction} className="flex flex-wrap gap-2">
              <Hidden stageId={s.id} back={back} />
              <input type="date" name="deadline" required defaultValue={s.deadline ?? ""} className="input w-44" />
              <input name="reason" required placeholder="Reason for the change" className="input min-w-56 flex-1" />
              <button className="btn">Save</button>
            </form>
          </Fold>
        )}
        {canUpdate && (
          <Fold label={s.note ? "Edit note" : "Add note"}>
            <form action={setStageNoteAction} className="space-y-2">
              <Hidden stageId={s.id} back={back} />
              <textarea name="note" rows={2} defaultValue={s.note} className="input" />
              <button className="btn">Save note</button>
            </form>
          </Fold>
        )}
      </div>
    </li>
  );
}
