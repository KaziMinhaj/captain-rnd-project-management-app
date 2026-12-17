import { notFound } from "next/navigation";
import { requireUser } from "@/server/session";
import { getProjectDetail, todayIso } from "@/server/queries";
import { canAssign, canChangeDeadline, canDecideHandover, type ProjectStatus } from "@/lib/permissions";
import { diffDays, isComplete, readyStageKeys, remainingCriticalDays, riskLevel, type StageStatus } from "@/lib/workflow";
import {
  acceptHandoverAction,
  addCommentAction,
  rejectHandoverAction,
  setOwnerAction,
  setProjectDeadlineAction,
} from "@/app/actions";
import { Banner, ProgressBar, RiskBadge, StatusPill, fmtDate, fmtDateTime } from "@/components/ui";
import { StageCard } from "@/components/stage-card";

const TRACKS: [string, string, string][] = [
  ["common", "Planning, review and handover", "Shared stages that start the project and bring both tracks together"],
  ["text", "Text track", "Research, writing, editing and proofreading"],
  ["design", "Dummy & graphic design track", "Dummy, design, observations and final proof"],
];

const actionLabel: Record<string, string> = {
  project_created: "created the project",
  stage_started: "started",
  stage_completed: "completed",
  gate_approved: "approved",
  stage_blocked: "blocked",
  stage_unblocked: "unblocked",
  stage_skipped: "skipped",
  stage_unskipped: "restored",
  round_added: "opened another round of",
  stage_assigned: "assigned",
  stage_deadline_changed: "changed deadline of",
  project_deadline_changed: "changed the project deadline",
  owner_changed: "changed the responsible person",
  stage_note: "updated note on",
  handed_over: "handed over",
  handover_accepted: "accepted the handover",
  handover_rejected: "rejected the handover",
};

export default async function ProjectPage({ params, searchParams }: PageProps<"/projects/[id]">) {
  const u = await requireUser();
  const { id } = await params;
  const q = await searchParams;
  const d = await getProjectDetail(u, Number(id));
  if (!d) notFound();

  const { p, stages } = d;
  const back = `/projects/${p.id}`;
  const today = todayIso();
  const ctx = { id: p.id, sectionId: p.sectionId, status: p.status as ProjectStatus };
  const w = stages.map((x) => ({ key: x.s.stageKey, dependsOn: x.s.dependsOn, status: x.s.status as StageStatus, stdDays: x.s.stdDays }));
  const readyKeys = new Set(readyStageKeys(w));
  const risk = riskLevel({ today, deadline: p.deadline, remainingDays: remainingCriticalDays(w), completed: p.status !== "active" });
  const done = stages.filter((x) => isComplete(x.s.status as StageStatus)).length;
  const progress = Math.round((done / stages.length) * 100);
  const owners = d.team.filter((t) => t.role !== "production_manager");
  const earlier = stages.filter((x) => !x.s.isAcceptance && isComplete(x.s.status as StageStatus) && x.s.status !== "skipped");

  return (
    <>
      <Banner error={typeof q.error === "string" ? q.error : undefined} warn={typeof q.warn === "string" ? q.warn : undefined} />

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold">{p.title}</h1>
          <p className="mt-1 text-sm text-muted">
            {d.section} · {p.type} · {p.priority === "high" ? "High priority" : p.priority === "low" ? "Low priority" : "Normal priority"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusPill status={p.status} />
          {p.status === "active" && <RiskBadge risk={risk} />}
        </div>
      </header>
      {p.description && <p className="mt-3 max-w-3xl whitespace-pre-wrap text-sm">{p.description}</p>}

      <section className="card mt-5 grid gap-4 p-4 sm:grid-cols-3">
        <div>
          <p className="label">Responsible</p>
          <p className="text-sm">{d.owner ?? "Not assigned"}</p>
          {canAssign(u, ctx) && (
            <form action={setOwnerAction} className="mt-1 flex gap-2">
              <input type="hidden" name="projectId" value={p.id} />
              <input type="hidden" name="back" value={back} />
              <select name="ownerId" defaultValue={p.ownerId ?? ""} className="input py-1">
                <option value="">None</option>
                {owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
              <button className="btn-ghost">Set</button>
            </form>
          )}
        </div>
        <div>
          <p className="label">Final handover date</p>
          <p className="text-sm">
            {fmtDate(p.deadline)}
            {p.status === "active" && <span className="text-muted"> · {diffDays(today, p.deadline) >= 0 ? `${diffDays(today, p.deadline)} days left` : `${-diffDays(today, p.deadline)} days late`}</span>}
          </p>
          {canChangeDeadline(u, ctx) && (
            <details className="mt-1">
              <summary className="cursor-pointer text-xs font-medium text-accent">Change date</summary>
              <form action={setProjectDeadlineAction} className="mt-2 flex flex-wrap gap-2">
                <input type="hidden" name="projectId" value={p.id} />
                <input type="hidden" name="back" value={back} />
                <input type="date" name="deadline" required defaultValue={p.deadline} className="input w-40 py-1" />
                <input name="reason" required placeholder="Reason" className="input min-w-40 flex-1 py-1" />
                <button className="btn">Save</button>
              </form>
            </details>
          )}
        </div>
        <div>
          <p className="label">Progress</p>
          <p className="mb-1 text-sm">{done} of {stages.length} stages · {progress}%</p>
          <ProgressBar value={progress} />
        </div>
      </section>

      {p.status === "awaiting_acceptance" && (
        <section className="mt-5 rounded-xl border border-violet-200 bg-violet-50 p-4">
          <h2 className="text-lg font-semibold">Final output handed over</h2>
          <p className="mt-1 text-sm">Waiting for the Production Manager to confirm they received it{p.handedOverAt ? ` (since ${fmtDateTime(p.handedOverAt)})` : ""}.</p>
          {canDecideHandover(u, ctx) && (
            <div className="mt-3 flex flex-wrap items-start gap-6">
              <form action={acceptHandoverAction}>
                <input type="hidden" name="projectId" value={p.id} />
                <input type="hidden" name="back" value={back} />
                <button className="btn">Accept — I received the final output</button>
              </form>
              <details>
                <summary className="btn-danger cursor-pointer list-none">Reject…</summary>
                <form action={rejectHandoverAction} className="mt-2 space-y-2 rounded-lg bg-white p-3">
                  <input type="hidden" name="projectId" value={p.id} />
                  <input type="hidden" name="back" value={back} />
                  <label className="label" htmlFor="stageKey">Send back to stage</label>
                  <select id="stageKey" name="stageKey" className="input" defaultValue="final_output">
                    {earlier.map((x) => <option key={x.s.id} value={x.s.stageKey}>{x.s.name}</option>)}
                  </select>
                  <textarea name="reason" required rows={2} placeholder="What is wrong?" className="input" />
                  <button className="btn-danger">Send back to R&amp;D</button>
                </form>
              </details>
            </div>
          )}
        </section>
      )}
      {p.status === "completed" && (
        <section className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm">
          Accepted by Production{p.acceptedAt ? ` on ${fmtDateTime(p.acceptedAt)}` : ""}. This project is complete.
        </section>
      )}

      <div className="mt-8 grid gap-8 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-8">
          {TRACKS.map(([track, title, hint]) => {
            const rows = stages.filter((x) => x.s.track === track);
            if (!rows.length) return null;
            return (
              <section key={track}>
                <h2 className="text-lg font-semibold">{title}</h2>
                <p className="mb-2 text-xs text-muted">{hint}</p>
                <ol className="space-y-2">
                  {rows.map((r) => (
                    <StageCard key={r.s.id} row={r} ready={readyKeys.has(r.s.stageKey)} actor={u} project={ctx} team={d.team} stuckDays={d.stuckDays} back={back} today={today} />
                  ))}
                </ol>
              </section>
            );
          })}
        </div>

        <aside className="space-y-6">
          <section>
            <h2 className="mb-2 text-lg font-semibold">Discussion</h2>
            {u.role !== "production_manager" || p.status !== "active" ? (
              <form action={addCommentAction} className="space-y-2">
                <input type="hidden" name="projectId" value={p.id} />
                <input type="hidden" name="back" value={back} />
                <textarea name="body" required rows={2} placeholder="Add a comment" className="input" />
                <button className="btn-ghost">Post</button>
              </form>
            ) : null}
            <ul className="mt-3 space-y-3">
              {d.thread.length === 0 && <li className="text-sm text-muted">No comments yet.</li>}
              {d.thread.map(({ c, author }) => (
                <li key={c.id} className="card p-3 text-sm">
                  <p className="whitespace-pre-wrap">{c.body}</p>
                  <p className="mt-1 text-xs text-muted">{author} · {fmtDateTime(c.createdAt)}</p>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h2 className="mb-2 text-lg font-semibold">History</h2>
            <ul className="space-y-2 text-sm">
              {d.history.map(({ a, actor }) => (
                <li key={a.id} className="border-l-2 border-line pl-3">
                  <p>
                    <b>{actor ?? "System"}</b> {actionLabel[a.action] ?? a.action} {a.detail && <span className="text-muted">{a.detail}</span>}
                  </p>
                  {a.reason && <p className="text-xs italic text-muted">Reason: {a.reason}</p>}
                  <p className="text-xs text-muted">{fmtDateTime(a.createdAt)}</p>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </>
  );
}
