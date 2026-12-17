import { and, asc, eq, inArray } from "drizzle-orm";
import type { DB } from "@/db";
import { schema } from "@/db";
import {
  canApproveGate,
  canAssign,
  canChangeDeadline,
  canCreateProject,
  canDecideHandover,
  canSkipStage,
  canUpdateStage,
  canViewProject,
  type Actor,
  type ProjectCtx,
  type ProjectStatus,
  type Role,
  type StageCtx,
} from "@/lib/permissions";
import { backSchedule, readyStageKeys, type WStage, type StageStatus } from "@/lib/workflow";

const { projects, projectStages, templateStages, activityLog, notifications, comments, user } = schema;

export class AppError extends Error {}
const fail = (m: string): never => {
  throw new AppError(m);
};

type StageRow = typeof projectStages.$inferSelect;
type ProjectRow = typeof projects.$inferSelect;

const todayIso = () => new Date().toISOString().slice(0, 10);

const projectCtx = (p: ProjectRow): ProjectCtx => ({ sectionId: p.sectionId, status: p.status as ProjectStatus });
const stageCtx = (s: StageRow): StageCtx => ({
  assigneeId: s.assigneeId,
  skippable: s.skippable,
  isGate: s.isGate,
  gateRoles: s.gateRoles as Role[],
});
const toW = (s: StageRow): WStage => ({
  key: s.stageKey,
  dependsOn: s.dependsOn,
  status: s.status as StageStatus,
  stdDays: s.stdDays,
});

async function log(db: DB, projectId: number, actor: Actor, action: string, detail = "", reason?: string) {
  await db.insert(activityLog).values({ projectId, actorId: actor.id, action, detail, reason: reason ?? null });
}
async function notify(db: DB, userIds: (string | null | undefined)[], projectId: number, message: string) {
  const ids = [...new Set(userIds.filter((x): x is string => !!x))];
  if (ids.length) await db.insert(notifications).values(ids.map((userId) => ({ userId, projectId, message })));
}

async function loadProject(db: DB, id: number): Promise<ProjectRow> {
  const [p] = await db.select().from(projects).where(eq(projects.id, id));
  return p ?? fail("Project not found");
}
async function loadStage(db: DB, id: number): Promise<{ stage: StageRow; project: ProjectRow }> {
  const [s] = await db.select().from(projectStages).where(eq(projectStages.id, id));
  if (!s) return fail("Stage not found");
  return { stage: s, project: await loadProject(db, s.projectId) };
}
async function stagesOf(db: DB, projectId: number): Promise<StageRow[]> {
  return db.select().from(projectStages).where(eq(projectStages.projectId, projectId)).orderBy(asc(projectStages.position));
}
function mustView(actor: Actor, p: ProjectRow) {
  if (!canViewProject(actor, projectCtx(p))) fail("You do not have access to this project");
}
const need = (cond: boolean, msg: string) => {
  if (!cond) fail(msg);
};
const trim = (s: string | undefined | null) => (s ?? "").trim();

/** Steps start by themselves the moment everything before them is finished. */
async function refreshReady(db: DB, projectId: number) {
  const all = await stagesOf(db, projectId);
  const ready = new Set(readyStageKeys(all.map(toW)));
  const due = all.filter((s) => ready.has(s.stageKey) && s.status === "not_started");
  if (!due.length) return;
  const now = new Date();
  await db
    .update(projectStages)
    .set({ status: "in_progress", startedAt: now, enteredStageAt: now })
    .where(inArray(projectStages.id, due.map((s) => s.id)));
}

/* ------------------------------------------------------------------ */
/* Projects                                                            */
/* ------------------------------------------------------------------ */

export interface NewProject {
  title: string;
  edition?: string;
  /** Flow the project follows; the default flow when omitted. */
  flowId?: number | null;
  // Everything below can be filled in later from the project page.
  type?: string;
  priority?: string;
  description?: string;
  sectionId?: number | null;
  ownerId?: string | null;
  /** Final handover date. Stage deadlines are worked out from it once it is set. */
  deadline?: string | null;
}

export async function createProject(db: DB, actor: Actor, input: NewProject) {
  need(canCreateProject(actor), "You cannot create projects");
  need(trim(input.title).length > 0, "Title is required");
  const deadline = input.deadline || null;
  need(deadline === null || /^\d{4}-\d{2}-\d{2}$/.test(deadline), "Invalid handover date");
  // A section head's projects belong to their own section, so they can always see them.
  const sectionId = actor.role === "section_head" ? actor.sectionId : (input.sectionId ?? null);
  if (actor.role === "section_head") need(!input.sectionId || input.sectionId === actor.sectionId, "Section heads can only create projects in their own section");
  if (sectionId !== null) {
    const [sec] = await db.select().from(schema.sections).where(eq(schema.sections.id, sectionId));
    need(!!sec && sec.active, "Choose an active section");
  }

  const flowRows = input.flowId
    ? await db.select().from(schema.flows).where(eq(schema.flows.id, input.flowId))
    : await db.select().from(schema.flows).where(eq(schema.flows.isDefault, true));
  need(flowRows.length > 0, "Choose a flow for this project");
  const flow = flowRows[0];
  const tpl = await db.select().from(templateStages).where(eq(templateStages.flowId, flow.id)).orderBy(asc(templateStages.position));
  need(tpl.length > 0, "This flow has no stages");

  return db.transaction(async (t) => {
    const tx = t as unknown as DB;
    const [p] = await tx
      .insert(projects)
      .values({
        title: trim(input.title),
        type: trim(input.type) || "New book",
        edition: trim(input.edition),
        priority: input.priority ?? "normal",
        description: trim(input.description),
        sectionId,
        flowId: flow.id,
        ownerId: input.ownerId ?? null,
        deadline,
        createdBy: actor.id,
      })
      .returning();
    const sched = deadline
      ? backSchedule(
          tpl.map((s) => ({ key: s.key, dependsOn: s.dependsOn, status: "not_started" as const, stdDays: s.stdDays })),
          deadline,
        )
      : null;
    await tx.insert(projectStages).values(
      tpl.map((s) => ({
        projectId: p.id,
        stageKey: s.key,
        name: s.name,
        track: s.track,
        position: s.position,
        dependsOn: s.dependsOn,
        stdDays: s.stdDays,
        isGate: s.isGate,
        gateRoles: s.gateRoles,
        repeatable: s.repeatable,
        maxRounds: s.maxRounds,
        skippable: s.skippable,
        isAcceptance: s.isAcceptance,
        posX: s.posX,
        posY: s.posY,
        deadline: sched ? sched.deadlines[s.key] : null,
      })),
    );
    await refreshReady(tx, p.id);
    await log(tx, p.id, actor, "project_created", p.title);
    return { project: p, startBy: sched?.startBy ?? null, infeasible: !!sched && sched.startBy < todayIso() };
  });
}

export async function setProjectDeadline(db: DB, actor: Actor, projectId: number, deadline: string, reason: string) {
  const p = await loadProject(db, projectId);
  need(canChangeDeadline(actor, projectCtx(p)), "You cannot change deadlines on this project");
  need(/^\d{4}-\d{2}-\d{2}$/.test(deadline), "Invalid date");
  const first = p.deadline === null;
  need(first || trim(reason).length > 0, "A reason is required to change a deadline");
  await db.transaction(async (t) => {
    const tx = t as unknown as DB;
    await tx.update(projects).set({ deadline }).where(eq(projects.id, projectId));
    if (first) {
      // The first time a handover date is set, give every stage its deadline.
      const rows = await tx.select().from(projectStages).where(eq(projectStages.projectId, projectId));
      const sched = backSchedule(rows.map((r) => ({ key: r.stageKey, dependsOn: r.dependsOn, status: r.status as StageStatus, stdDays: r.stdDays })), deadline);
      for (const r of rows) if (r.deadline === null) await tx.update(projectStages).set({ deadline: sched.deadlines[r.stageKey] }).where(eq(projectStages.id, r.id));
    }
    await log(tx, projectId, actor, first ? "project_deadline_set" : "project_deadline_changed", first ? deadline : `${p.deadline} → ${deadline}`, trim(reason) || undefined);
  });
}

export interface ProjectDetails {
  title: string;
  edition: string;
  type: string;
  priority: string;
  description: string;
  sectionId: number | null;
}

/** Title, edition, type, priority, notes and section: everything not needed to create a project. */
export async function updateProjectDetails(db: DB, actor: Actor, projectId: number, d: ProjectDetails) {
  const p = await loadProject(db, projectId);
  need(canAssign(actor, projectCtx(p)), "You cannot edit this project");
  need(trim(d.title).length > 0, "Title is required");
  need(["low", "normal", "high"].includes(d.priority), "Unknown priority");
  if (d.sectionId !== p.sectionId) {
    need(actor.role === "admin" || actor.role === "rnd_incharge", "Only Admin or the R&D In-charge can change the section");
    if (d.sectionId !== null) {
      const [sec] = await db.select().from(schema.sections).where(eq(schema.sections.id, d.sectionId));
      need(!!sec && sec.active, "Choose an active section");
    }
  }
  await db
    .update(projects)
    .set({ title: trim(d.title), edition: trim(d.edition), type: trim(d.type) || "New book", priority: d.priority, description: trim(d.description), sectionId: d.sectionId })
    .where(eq(projects.id, projectId));
  await log(db, projectId, actor, "project_details_updated", trim(d.title));
}

export async function setProjectOwner(db: DB, actor: Actor, projectId: number, ownerId: string | null) {
  const p = await loadProject(db, projectId);
  need(canAssign(actor, projectCtx(p)), "You cannot assign people on this project");
  await db.update(projects).set({ ownerId }).where(eq(projects.id, projectId));
  await log(db, projectId, actor, "owner_changed", ownerId ?? "none");
  await notify(db, [ownerId], projectId, `You are now responsible for "${p.title}"`);
}

/* ------------------------------------------------------------------ */
/* Stage transitions                                                   */
/* ------------------------------------------------------------------ */

async function guardUpdate(db: DB, actor: Actor, stageId: number) {
  const { stage, project } = await loadStage(db, stageId);
  mustView(actor, project);
  need(canUpdateStage(actor, projectCtx(project), stageCtx(stage)), "You cannot update this stage");
  return { stage, project };
}

export async function startStage(db: DB, actor: Actor, stageId: number) {
  const { stage, project } = await guardUpdate(db, actor, stageId);
  need(stage.status === "not_started", "Stage has already started");
  const all = await stagesOf(db, project.id);
  need(readyStageKeys(all.map(toW)).includes(stage.stageKey), "Earlier stages are not finished yet");
  const now = new Date();
  await db
    .update(projectStages)
    .set({ status: "in_progress", startedAt: now, enteredStageAt: stage.enteredStageAt ?? now })
    .where(eq(projectStages.id, stageId));
  await log(db, project.id, actor, "stage_started", stage.name);
}

export async function completeStage(db: DB, actor: Actor, stageId: number) {
  const { stage, project } = await guardUpdate(db, actor, stageId);
  need(stage.status === "in_progress", "Only a stage that is in progress can be completed");
  need(!stage.isGate, "This is a sign-off stage: use Approve");
  await finish(db, actor, stage, project, "done");
}

export async function approveGate(db: DB, actor: Actor, stageId: number) {
  const { stage, project } = await loadStage(db, stageId);
  mustView(actor, project);
  need(canApproveGate(actor, projectCtx(project), stageCtx(stage)), "You cannot approve this sign-off");
  need(stage.status === "in_progress", "Start the sign-off stage before approving it");
  await finish(db, actor, stage, project, "approved");
}

async function finish(db: DB, actor: Actor, stage: StageRow, project: ProjectRow, status: "done" | "approved") {
  await db.transaction(async (t) => {
    const tx = t as unknown as DB;
    await tx.update(projectStages).set({ status, completedAt: new Date() }).where(eq(projectStages.id, stage.id));
    await log(tx, project.id, actor, status === "approved" ? "gate_approved" : "stage_completed", stage.name);
    if (stage.isAcceptance) {
      await tx.update(projects).set({ status: "awaiting_acceptance", handedOverAt: new Date() }).where(eq(projects.id, project.id));
      await log(tx, project.id, actor, "handed_over", "Awaiting Production Manager acceptance");
      const pms = await tx.select({ id: user.id }).from(user).where(and(eq(user.role, "production_manager"), eq(user.active, true)));
      await notify(tx, pms.map((u) => u.id), project.id, `"${project.title}" has been handed over and awaits your acceptance`);
    }
    await refreshReady(tx, project.id);
  });
}

export async function blockStage(db: DB, actor: Actor, stageId: number, reason: string, blockedOn: string) {
  const { stage, project } = await guardUpdate(db, actor, stageId);
  need(stage.status === "in_progress", "Only a stage in progress can be blocked");
  need(trim(reason).length > 0, "A reason is required");
  need(trim(blockedOn).length > 0, "Say who or what it is waiting on");
  await db.update(projectStages).set({ status: "blocked", blockedReason: trim(reason), blockedOn: trim(blockedOn) }).where(eq(projectStages.id, stageId));
  await log(db, project.id, actor, "stage_blocked", `${stage.name} — waiting on ${trim(blockedOn)}`, trim(reason));
}

export async function unblockStage(db: DB, actor: Actor, stageId: number) {
  const { stage, project } = await guardUpdate(db, actor, stageId);
  need(stage.status === "blocked", "Stage is not blocked");
  await db.update(projectStages).set({ status: "in_progress", blockedReason: null, blockedOn: null }).where(eq(projectStages.id, stageId));
  await log(db, project.id, actor, "stage_unblocked", stage.name);
}

export async function skipStage(db: DB, actor: Actor, stageId: number, reason: string) {
  const { stage, project } = await loadStage(db, stageId);
  mustView(actor, project);
  need(!stage.isAcceptance, "The handover stage cannot be skipped");
  need(canSkipStage(actor, projectCtx(project), stageCtx(stage)), stage.skippable ? "Only Admin or R&D In-charge can skip stages" : "This stage is not marked skippable in Settings");
  need(stage.status === "not_started" || stage.status === "in_progress" || stage.status === "blocked", "Only unfinished stages can be skipped");
  need(trim(reason).length > 0, "A reason is required to skip a stage");
  await db
    .update(projectStages)
    .set({ status: "skipped", skipReason: trim(reason), skippedBy: actor.id, completedAt: new Date(), blockedReason: null, blockedOn: null })
    .where(eq(projectStages.id, stageId));
  await log(db, project.id, actor, "stage_skipped", stage.name, trim(reason));
  await refreshReady(db, project.id);
}

export async function unskipStage(db: DB, actor: Actor, stageId: number) {
  const { stage, project } = await loadStage(db, stageId);
  mustView(actor, project);
  need(canSkipStage(actor, projectCtx(project), stageCtx(stage)), "You cannot restore this stage");
  need(stage.status === "skipped", "Stage is not skipped");
  await db.update(projectStages).set({ status: "not_started", skipReason: null, skippedBy: null, completedAt: null, enteredStageAt: null }).where(eq(projectStages.id, stageId));
  await log(db, project.id, actor, "stage_unskipped", stage.name);
  await refreshReady(db, project.id);
}

/** Another round of a repeatable stage (e.g. one more proofreading pass). */
export async function addRound(db: DB, actor: Actor, stageId: number) {
  const { stage, project } = await guardUpdate(db, actor, stageId);
  need(stage.repeatable, "This stage is not repeatable");
  need(stage.status === "done" || stage.status === "approved", "Only a finished stage can start another round");
  const all = await stagesOf(db, project.id);
  const after = all.filter((s) => s.dependsOn.includes(stage.stageKey));
  const finished = after.find((s) => s.status === "done" || s.status === "approved" || s.status === "skipped");
  need(!finished, `Cannot reopen: "${finished?.name}" has already finished`);
  const round = stage.round + 1;
  await db.transaction(async (t) => {
    const tx = t as unknown as DB;
    // Steps that had started on their own wait until this round is finished.
    const waiting = after.filter((s) => s.status === "in_progress" || s.status === "blocked").map((s) => s.id);
    if (waiting.length) await tx.update(projectStages).set({ status: "not_started", startedAt: null, enteredStageAt: null, blockedReason: null, blockedOn: null }).where(inArray(projectStages.id, waiting));
    await tx.update(projectStages).set({ round, status: "in_progress", completedAt: null, startedAt: new Date() }).where(eq(projectStages.id, stageId));
  });
  await log(db, project.id, actor, "round_added", `${stage.name} — round ${round}${stage.maxRounds && round > stage.maxRounds ? " (over limit)" : ""}`);
}

export async function assignStage(db: DB, actor: Actor, stageId: number, assigneeId: string | null) {
  const { stage, project } = await loadStage(db, stageId);
  mustView(actor, project);
  need(canAssign(actor, projectCtx(project)), "You cannot assign people on this project");
  if (assigneeId) {
    const [u] = await db.select().from(user).where(eq(user.id, assigneeId));
    need(!!u && u.active && u.role !== "production_manager", "Choose an active R&D team member");
    if (u!.role !== "admin" && u!.role !== "rnd_incharge") need(u!.sectionId === project.sectionId, "That person belongs to a different section");
  }
  await db.update(projectStages).set({ assigneeId }).where(eq(projectStages.id, stageId));
  await log(db, project.id, actor, "stage_assigned", stage.name);
  await notify(db, [assigneeId], project.id, `You were assigned "${stage.name}" on "${project.title}"`);
}

export async function setStageDeadline(db: DB, actor: Actor, stageId: number, deadline: string, reason: string) {
  const { stage, project } = await loadStage(db, stageId);
  mustView(actor, project);
  need(canChangeDeadline(actor, projectCtx(project)), "You cannot change deadlines on this project");
  need(trim(reason).length > 0, "A reason is required to change a deadline");
  need(/^\d{4}-\d{2}-\d{2}$/.test(deadline), "Invalid date");
  await db.update(projectStages).set({ deadline }).where(eq(projectStages.id, stageId));
  await log(db, project.id, actor, "stage_deadline_changed", `${stage.name}: ${stage.deadline ?? "none"} → ${deadline}`, trim(reason));
}

export async function setStageNote(db: DB, actor: Actor, stageId: number, note: string) {
  const { stage, project } = await guardUpdate(db, actor, stageId);
  await db.update(projectStages).set({ note: trim(note) }).where(eq(projectStages.id, stageId));
  await log(db, project.id, actor, "stage_note", stage.name);
}

export async function addComment(db: DB, actor: Actor, projectId: number, body: string, stageId?: number) {
  const p = await loadProject(db, projectId);
  mustView(actor, p);
  need(actor.role !== "production_manager" || p.status !== "active", "Not allowed");
  need(trim(body).length > 0, "Write something first");
  await db.insert(comments).values({ projectId, stageId: stageId ?? null, authorId: actor.id, body: trim(body) });
}

/* ------------------------------------------------------------------ */
/* Handover acceptance (Production Manager)                            */
/* ------------------------------------------------------------------ */

export async function acceptHandover(db: DB, actor: Actor, projectId: number) {
  const p = await loadProject(db, projectId);
  need(canDecideHandover(actor, projectCtx(p)), "Only the Production Manager can accept a handover that is awaiting acceptance");
  await db.update(projects).set({ status: "completed", acceptedAt: new Date(), acceptedBy: actor.id }).where(eq(projects.id, projectId));
  await log(db, projectId, actor, "handover_accepted", "Production accepted the final output");
  await notify(db, [p.ownerId, p.createdBy], projectId, `"${p.title}" was accepted by Production — project complete`);
}

/** Reject: reopen `reopenStageKey` and everything after it as a new round. */
export async function rejectHandover(db: DB, actor: Actor, projectId: number, reopenStageKey: string, reason: string) {
  const p = await loadProject(db, projectId);
  need(canDecideHandover(actor, projectCtx(p)), "Only the Production Manager can reject a handover that is awaiting acceptance");
  need(trim(reason).length > 0, "A reason is required to reject");
  const all = await stagesOf(db, projectId);
  const target = all.find((s) => s.stageKey === reopenStageKey);
  need(!!target && !target.isAcceptance, "Choose an earlier stage to reopen");

  // target + everything that (transitively) depends on it
  const reopen = new Set<string>([reopenStageKey]);
  for (let changed = true; changed; ) {
    changed = false;
    for (const s of all) {
      if (!reopen.has(s.stageKey) && s.dependsOn.some((d) => reopen.has(d))) {
        reopen.add(s.stageKey);
        changed = true;
      }
    }
  }
  await db.transaction(async (t) => {
    const tx = t as unknown as DB;
    for (const s of all.filter((x) => reopen.has(x.stageKey))) {
      await tx
        .update(projectStages)
        .set({
          status: "not_started",
          round: s.stageKey === reopenStageKey || s.status !== "skipped" ? s.round + 1 : s.round,
          completedAt: null,
          startedAt: null,
          enteredStageAt: null,
          blockedReason: null,
          blockedOn: null,
          skipReason: null,
          skippedBy: null,
        })
        .where(eq(projectStages.id, s.id));
    }
    await tx.update(projects).set({ status: "active", handedOverAt: null }).where(eq(projects.id, projectId));
    await log(tx, projectId, actor, "handover_rejected", `Reopened from "${target!.name}"`, trim(reason));
    const staff = await tx.select({ id: user.id }).from(user).where(and(eq(user.active, true), inArray(user.role, ["admin", "rnd_incharge"])));
    await notify(tx, [p.ownerId, ...staff.map((u) => u.id)], projectId, `Production rejected "${p.title}": ${trim(reason)}`);
    await refreshReady(tx, projectId);
  });
}

/* ------------------------------------------------------------------ */
/* Admin: sections                                                     */
/* ------------------------------------------------------------------ */

export async function deleteSection(db: DB, actor: Actor, id: number) {
  need(actor.role === "admin", "Admin only");
  const users = await db.select({ id: user.id }).from(user).where(eq(user.sectionId, id)).limit(1);
  const projs = await db.select({ id: projects.id }).from(projects).where(eq(projects.sectionId, id)).limit(1);
  need(users.length === 0 && projs.length === 0, "This section has people or projects. Deactivate it instead.");
  await db.delete(schema.sections).where(eq(schema.sections.id, id));
}
