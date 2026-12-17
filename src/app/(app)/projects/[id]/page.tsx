import { notFound } from "next/navigation";
import { requireUser } from "@/server/session";
import { getProjectDetail, listSections, todayIso } from "@/server/queries";
import { canAssign, canChangeDeadline, canDecideHandover, type ProjectStatus } from "@/lib/permissions";
import { diffDays, isComplete, readyStageKeys, remainingCriticalDays, riskLevel, type StageStatus } from "@/lib/workflow";
import { acceptHandoverAction, addCommentAction, rejectHandoverAction, setOwnerAction, setProjectDeadlineAction, updateProjectDetailsAction } from "@/app/actions";
import { Pencil } from "lucide-react";
import { Banner, RiskBadge, StatusPill, TrackTag, fmtDate, fmtDateTime } from "@/components/status";
import { CurrentStage } from "@/components/stage-card";
import { StageStepper, stepState } from "@/components/stage-stepper";
import { FlowDiagramLoader } from "@/components/flow-diagram-loader";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ActionDialog } from "@/components/action-dialog";
import { FormSelect } from "@/components/form-select";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";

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

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      {children}
    </div>
  );
}

export default async function ProjectPage({ params, searchParams }: PageProps<"/projects/[id]">) {
  const u = await requireUser();
  const { id } = await params;
  const q = await searchParams;
  const [d, sections] = await Promise.all([getProjectDetail(u, Number(id)), listSections()]);
  if (!d) notFound();

  const { p } = d;
  const back = `/projects/${p.id}`;
  const today = todayIso();
  const ctx = { id: p.id, sectionId: p.sectionId, status: p.status as ProjectStatus };
  // Steps in the order they happen: by deadline, then by template order.
  const stages = d.stages.map((x, i) => ({ x, i })).sort((a, b) => (a.x.s.deadline ?? "").localeCompare(b.x.s.deadline ?? "") || a.i - b.i).map((e) => e.x);
  const w = stages.map((x) => ({ key: x.s.stageKey, dependsOn: x.s.dependsOn, status: x.s.status as StageStatus, stdDays: x.s.stdDays }));
  const readyKeys = new Set(readyStageKeys(w));
  const risk = !p.deadline ? ("ok" as const) : riskLevel({ today, deadline: p.deadline, remainingDays: remainingCriticalDays(w), completed: p.status !== "active" });
  const done = stages.filter((x) => isComplete(x.s.status as StageStatus)).length;
  const progress = Math.round((done / stages.length) * 100);
  const owners = d.team.filter((t) => t.role !== "production_manager");
  const earlier = stages.filter((x) => !x.s.isAcceptance && isComplete(x.s.status as StageStatus) && x.s.status !== "skipped");
  const daysLeft = p.deadline ? diffDays(today, p.deadline) : null;

  // Current step(s): being worked on, or unlocked and waiting to start.
  const current = p.status === "active" ? stages.filter((x) => x.s.status === "in_progress" || x.s.status === "blocked" || (x.s.status === "not_started" && readyKeys.has(x.s.stageKey))) : [];
  const currentKeys = new Set(current.map((c) => c.s.stageKey));
  const nextFor = (key: string, deadline: string | null) => {
    const names = stages.filter((x) => x.s.status === "not_started" && !currentKeys.has(x.s.stageKey) && x.s.dependsOn.includes(key)).map((x) => x.s.name);
    const start = deadline ? (deadline > today ? deadline : today) : null;
    return { names, start };
  };
  const canRestructure = p.status === "active" && (u.role === "admin" || u.role === "rnd_incharge");

  return (
    <div className="space-y-6">
      <Banner error={typeof q.error === "string" ? q.error : undefined} warn={typeof q.warn === "string" ? q.warn : undefined} />

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            {p.title}
            {p.edition && <span className="font-normal text-muted-foreground"> · {p.edition}</span>}
          </h1>
          <p className="text-sm text-muted-foreground">
            {d.section ?? "No section yet"} · {p.type} · {p.priority === "high" ? "High priority" : p.priority === "low" ? "Low priority" : "Normal priority"}
          </p>
          {p.description && <p className="max-w-3xl whitespace-pre-wrap pt-1 text-sm">{p.description}</p>}
        </div>
        <div className="flex items-center gap-2">
          <StatusPill status={p.status} />
          {p.status === "active" && p.deadline && <RiskBadge risk={risk} />}
          {canAssign(u, ctx) && (
            <ActionDialog trigger={<><Pencil /> Edit details</>} triggerVariant="outline" title="Project details" description="Everything besides the flow can be changed here." action={updateProjectDetailsAction}>
              <input type="hidden" name="projectId" value={p.id} />
              <input type="hidden" name="back" value={back} />
              <div className="space-y-2">
                <Label htmlFor="d-title">Title</Label>
                <Input id="d-title" name="title" required defaultValue={p.title} />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="d-edition">Edition</Label>
                  <Input id="d-edition" name="edition" defaultValue={p.edition} placeholder="e.g. 2027" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="d-type">Type</Label>
                  <Input id="d-type" name="type" list="d-types" defaultValue={p.type} />
                  <datalist id="d-types">
                    <option>New book</option>
                    <option>Revised edition</option>
                    <option>Reprint</option>
                  </datalist>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="d-priority">Priority</Label>
                  <FormSelect id="d-priority" name="priority" defaultValue={p.priority} options={[{ value: "low", label: "Low" }, { value: "normal", label: "Normal" }, { value: "high", label: "High" }]} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="d-section">Section</Label>
                  {u.role === "admin" || u.role === "rnd_incharge" ? (
                    <FormSelect id="d-section" name="sectionId" defaultValue={p.sectionId ? String(p.sectionId) : ""} placeholder="Not set" options={[{ value: "", label: "Not set" }, ...sections.filter((x) => x.active || x.id === p.sectionId).map((x) => ({ value: String(x.id), label: x.name }))]} />
                  ) : (
                    <>
                      <input type="hidden" name="sectionId" value={p.sectionId ?? ""} />
                      <p className="pt-2 text-sm">{d.section ?? "Not set"}</p>
                    </>
                  )}
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="d-notes">Notes</Label>
                <Textarea id="d-notes" name="description" rows={3} defaultValue={p.description} />
              </div>
            </ActionDialog>
          )}
        </div>
      </header>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-6">
          {p.status === "active" && (
            <Card>
              <CardHeader>
                <CardTitle>Current status</CardTitle>
                <CardDescription>{current.length > 1 ? `${current.length} steps are running in parallel.` : "Where the project is right now."}</CardDescription>
              </CardHeader>
              <CardContent className="px-0">
                <div className="divide-y border-t">
                  {current.length === 0 && <p className="px-5 py-4 text-sm text-muted-foreground">No step is open right now.</p>}
                  {current.map((r) => {
                    const n = nextFor(r.s.stageKey, r.s.deadline);
                    return <CurrentStage key={r.s.id} row={r} nextNames={n.names} nextStart={n.start} actor={u} project={ctx} team={d.team} stuckDays={d.stuckDays} back={back} today={today} />;
                  })}
                </div>
              </CardContent>
            </Card>
          )}

          {p.status === "awaiting_acceptance" && (
            <Card className="border-violet-200 bg-violet-50/60 dark:border-violet-900 dark:bg-violet-950/30">
              <CardHeader>
                <CardTitle>Final output handed over</CardTitle>
                <CardDescription>Waiting for the Production Manager to confirm they received it{p.handedOverAt ? ` (since ${fmtDateTime(p.handedOverAt)})` : ""}.</CardDescription>
              </CardHeader>
              {canDecideHandover(u, ctx) && (
                <CardContent className="flex flex-wrap items-center gap-3">
                  <form action={acceptHandoverAction}>
                    <input type="hidden" name="projectId" value={p.id} />
                    <input type="hidden" name="back" value={back} />
                    <Button type="submit">Accept: I received the final output</Button>
                  </form>
                  <ActionDialog trigger="Reject…" triggerVariant="outline" title="Send back to R&D" description="Choose the step R&D should reopen. Everything after it is reopened too." action={rejectHandoverAction} submitLabel="Send back to R&D" submitVariant="destructive">
                    <input type="hidden" name="projectId" value={p.id} />
                    <input type="hidden" name="back" value={back} />
                    <div className="space-y-2">
                      <Label htmlFor="stageKey">Reopen from step</Label>
                      <FormSelect id="stageKey" name="stageKey" required defaultValue="final_output" options={earlier.map((x) => ({ value: x.s.stageKey, label: x.s.name }))} />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="rejectReason">What is wrong?</Label>
                      <Textarea id="rejectReason" name="reason" required rows={3} />
                    </div>
                  </ActionDialog>
                </CardContent>
              )}
            </Card>
          )}
          {p.status === "completed" && (
            <Card className="border-emerald-200 bg-emerald-50/60 dark:border-emerald-900 dark:bg-emerald-950/30">
              <CardContent className="text-sm">Accepted by Production{p.acceptedAt ? ` on ${fmtDateTime(p.acceptedAt)}` : ""}. This project is complete.</CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>All steps</CardTitle>
              <CardDescription>
                {done} of {stages.length} finished · flow: {d.flowName}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Tabs defaultValue="steps">
                <TabsList>
                  <TabsTrigger value="steps">Steps</TabsTrigger>
                  <TabsTrigger value="diagram">Diagram</TabsTrigger>
                </TabsList>
                <TabsContent value="steps" className="pt-4">
                  <StageStepper rows={stages} ready={readyKeys} canRestructure={canRestructure} back={back} today={today} />
                </TabsContent>
                <TabsContent value="diagram" className="pt-4">
                  <FlowDiagramLoader
                    stages={d.stages.map((x) => ({
                      key: x.s.stageKey,
                      name: x.s.name,
                      track: x.s.track,
                      dependsOn: x.s.dependsOn,
                      stdDays: x.s.stdDays,
                      isGate: x.s.isGate,
                      gateRoles: x.s.gateRoles,
                      isAcceptance: x.s.isAcceptance,
                      skippable: x.s.skippable,
                      repeatable: x.s.repeatable,
                      maxRounds: x.s.maxRounds,
                      posX: x.s.posX,
                      posY: x.s.posY,
                      state: stepState(x, readyKeys.has(x.s.stageKey)),
                      detail: x.assignee ? `${x.assignee}${x.s.deadline ? ` · due ${fmtDate(x.s.deadline)}` : ""}` : x.s.deadline ? `Due ${fmtDate(x.s.deadline)}` : undefined,
                    }))}
                  />
                </TabsContent>
              </Tabs>
            </CardContent>
          </Card>
        </div>

        <aside className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Summary</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <Field label="Current status">
                {p.status === "completed" ? (
                  <p className="text-sm">All steps finished and accepted by Production.</p>
                ) : p.status === "awaiting_acceptance" ? (
                  <p className="text-sm">Handed over, waiting for the Production Manager to accept.</p>
                ) : current.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No step is running.</p>
                ) : (
                  <ul className="space-y-2">
                    {current.map((c) => (
                      <li key={c.s.id} className="space-y-1">
                        <p className="text-sm font-medium">{c.s.name}</p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusPill status={c.s.status === "not_started" ? "ready" : c.s.status} />
                          <TrackTag track={c.s.track} />
                        </div>
                        <p className="text-xs text-muted-foreground">{c.assignee ? `With ${c.assignee}` : "Not assigned"}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </Field>
              <Field label="Responsible">
                <div className="flex items-center gap-2">
                  <span className="text-sm">{d.owner ?? "Not assigned"}</span>
                  {canAssign(u, ctx) && (
                    <ActionDialog trigger="Change" title="Responsible person" description="Who is accountable for this project overall?" action={setOwnerAction}>
                      <input type="hidden" name="projectId" value={p.id} />
                      <input type="hidden" name="back" value={back} />
                      <div className="space-y-2">
                        <Label htmlFor="ownerId">Person</Label>
                        <FormSelect id="ownerId" name="ownerId" defaultValue={p.ownerId ?? ""} placeholder="None" options={[{ value: "", label: "None" }, ...owners.map((o) => ({ value: o.id, label: o.name }))]} />
                      </div>
                    </ActionDialog>
                  )}
                </div>
              </Field>
              <Field label="Final handover date">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm">
                    {p.deadline ? fmtDate(p.deadline) : <span className="text-muted-foreground">Not set</span>}
                    {p.status === "active" && daysLeft !== null && <span className="text-muted-foreground"> · {daysLeft >= 0 ? `${daysLeft} days left` : `${-daysLeft} days late`}</span>}
                  </span>
                  {canChangeDeadline(u, ctx) && (
                    <ActionDialog trigger={p.deadline ? "Change" : "Set date"} title={p.deadline ? "Change handover date" : "Set handover date"} description={p.deadline ? "A reason is required and is kept in the project history." : "Every step gets a deadline worked out backwards from this date using the standard durations."} action={setProjectDeadlineAction}>
                      <input type="hidden" name="projectId" value={p.id} />
                      <input type="hidden" name="back" value={back} />
                      <div className="space-y-2">
                        <Label htmlFor="deadline">New date</Label>
                        <Input id="deadline" type="date" name="deadline" required defaultValue={p.deadline ?? undefined} />
                      </div>
                      {p.deadline && (
                        <div className="space-y-2">
                          <Label htmlFor="reason">Reason</Label>
                          <Input id="reason" name="reason" required placeholder="Why is it changing?" />
                        </div>
                      )}
                    </ActionDialog>
                  )}
                </div>
              </Field>
              <Field label="Progress">
                <p className="text-sm">
                  {done} of {stages.length} steps · {progress}%
                </p>
                <Progress value={progress} />
              </Field>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Discussion</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {(u.role !== "production_manager" || p.status !== "active") && (
                <form action={addCommentAction} className="space-y-2">
                  <input type="hidden" name="projectId" value={p.id} />
                  <input type="hidden" name="back" value={back} />
                  <Textarea name="body" required rows={2} placeholder="Add a comment" aria-label="Comment" />
                  <Button type="submit" variant="outline" size="sm">
                    Post
                  </Button>
                </form>
              )}
              <ul className="space-y-3">
                {d.thread.length === 0 && <li className="text-sm text-muted-foreground">No comments yet.</li>}
                {d.thread.map(({ c, author }) => (
                  <li key={c.id} className="rounded-lg bg-muted/60 p-3 text-sm">
                    <p className="whitespace-pre-wrap">{c.body}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {author} · {fmtDateTime(c.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>History</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="space-y-3 text-sm">
                {d.history.map(({ a, actor }) => (
                  <li key={a.id} className="border-l-2 pl-3">
                    <p>
                      <b className="font-medium">{actor ?? "System"}</b> {actionLabel[a.action] ?? a.action} {a.detail && <span className="text-muted-foreground">{a.detail}</span>}
                    </p>
                    {a.reason && <p className="text-xs italic text-muted-foreground">Reason: {a.reason}</p>}
                    <p className="text-xs text-muted-foreground">{fmtDateTime(a.createdAt)}</p>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </aside>
      </div>
    </div>
  );
}
