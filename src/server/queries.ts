import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { canViewProject, type Actor, type ProjectStatus } from "@/lib/permissions";
import { diffDays, isComplete, remainingCriticalDays, riskLevel, roundsExceeded, type Risk, type StageStatus } from "@/lib/workflow";

const { projects, projectStages, user, sections, comments, activityLog, notifications, settings } = schema;

export const todayIso = () => new Date().toISOString().slice(0, 10);
/** Whole days since a moment (never negative). */
export const ageInDays = (since: Date) => Math.max(0, diffDays(since.toISOString().slice(0, 10), todayIso()));

export async function getStuckDays(): Promise<number> {
  const db = await getDb();
  const [s] = await db.select().from(settings).where(eq(settings.key, "stuck_days"));
  return Number(s?.value ?? 7) || 7;
}

export interface ProjectSummary {
  id: number;
  title: string;
  type: string;
  priority: string;
  status: ProjectStatus;
  edition: string;
  sectionId: number | null;
  sectionName: string | null;
  ownerName: string | null;
  deadline: string | null;
  risk: Risk;
  daysLeft: number | null;
  progress: number; // 0..100
  activeStages: { id: number; name: string; status: string; assignee: string | null; ageDays: number; stuck: boolean; blockedOn: string | null }[];
  maxAge: number;
  roundsOver: boolean;
  blocked: boolean;
  waitingDays: number | null; // awaiting acceptance
}

export async function listProjects(actor: Actor): Promise<ProjectSummary[]> {
  const db = await getDb();
  const stuckDays = await getStuckDays();
  const today = todayIso();
  const rows = await db
    .select({ p: projects, section: sections.name, owner: user.name })
    .from(projects)
    .leftJoin(sections, eq(sections.id, projects.sectionId))
    .leftJoin(user, eq(user.id, projects.ownerId))
    .orderBy(sql`${projects.deadline} asc nulls last`, desc(projects.id));
  const visible = rows.filter((r) => canViewProject(actor, { sectionId: r.p.sectionId, status: r.p.status as ProjectStatus }));
  if (visible.length === 0) return [];
  const stages = await db
    .select({ s: projectStages, assignee: user.name })
    .from(projectStages)
    .leftJoin(user, eq(user.id, projectStages.assigneeId))
    .where(inArray(projectStages.projectId, visible.map((v) => v.p.id)));
  const byProject = new Map<number, typeof stages>();
  for (const st of stages) byProject.set(st.s.projectId, [...(byProject.get(st.s.projectId) ?? []), st]);

  return visible.map(({ p, section, owner }) => {
    const sts = byProject.get(p.id) ?? [];
    const w = sts.map((x) => ({ key: x.s.stageKey, dependsOn: x.s.dependsOn, status: x.s.status as StageStatus, stdDays: x.s.stdDays }));
    const done = sts.filter((x) => isComplete(x.s.status as StageStatus)).length;
    const completed = p.status === "completed";
    const active = sts
      .filter((x) => x.s.status === "in_progress" || x.s.status === "blocked")
      .map((x) => {
        const since = x.s.startedAt ?? x.s.enteredStageAt ?? p.createdAt;
        const ageDays = Math.max(0, diffDays(since.toISOString().slice(0, 10), today));
        return { id: x.s.id, name: x.s.name, status: x.s.status, assignee: x.assignee, ageDays, stuck: ageDays >= stuckDays, blockedOn: x.s.blockedOn };
      });
    return {
      id: p.id,
      title: p.title,
      type: p.type,
      priority: p.priority,
      status: p.status as ProjectStatus,
      edition: p.edition,
      sectionId: p.sectionId,
      sectionName: section,
      ownerName: owner,
      deadline: p.deadline,
      risk: p.deadline ? riskLevel({ today, deadline: p.deadline, remainingDays: remainingCriticalDays(w), completed: completed || p.status === "awaiting_acceptance" }) : "ok",
      daysLeft: p.deadline ? diffDays(today, p.deadline) : null,
      progress: sts.length ? Math.round((done / sts.length) * 100) : 0,
      activeStages: active,
      maxAge: Math.max(0, ...active.map((a) => a.ageDays)),
      roundsOver: sts.some((x) => roundsExceeded(x.s.round, x.s.maxRounds)),
      blocked: active.some((a) => a.status === "blocked"),
      waitingDays: p.status === "awaiting_acceptance" && p.handedOverAt ? Math.max(0, diffDays(p.handedOverAt.toISOString().slice(0, 10), today)) : null,
    };
  });
}

export async function getProjectDetail(actor: Actor, id: number) {
  const db = await getDb();
  const [row] = await db
    .select({ p: projects, section: sections.name, owner: user.name, flowName: schema.flows.name })
    .from(projects)
    .leftJoin(sections, eq(sections.id, projects.sectionId))
    .innerJoin(schema.flows, eq(schema.flows.id, projects.flowId))
    .leftJoin(user, eq(user.id, projects.ownerId))
    .where(eq(projects.id, id));
  if (!row || !canViewProject(actor, { sectionId: row.p.sectionId, status: row.p.status as ProjectStatus })) return null;

  const stages = await db
    .select({ s: projectStages, assignee: user.name })
    .from(projectStages)
    .leftJoin(user, eq(user.id, projectStages.assigneeId))
    .where(eq(projectStages.projectId, id))
    .orderBy(asc(projectStages.position));
  const thread = await db
    .select({ c: comments, author: user.name })
    .from(comments)
    .innerJoin(user, eq(user.id, comments.authorId))
    .where(eq(comments.projectId, id))
    .orderBy(desc(comments.createdAt));
  const history = await db
    .select({ a: activityLog, actor: user.name })
    .from(activityLog)
    .leftJoin(user, eq(user.id, activityLog.actorId))
    .where(eq(activityLog.projectId, id))
    .orderBy(desc(activityLog.createdAt), desc(activityLog.id));
  const team = await db
    .select({ id: user.id, name: user.name, role: user.role, sectionId: user.sectionId })
    .from(user)
    .where(and(eq(user.active, true)))
    .orderBy(asc(user.name));
  return { ...row, stages, thread, history, team, stuckDays: await getStuckDays() };
}

export async function myTasks(actor: Actor) {
  const db = await getDb();
  const today = todayIso();
  const rows = await db
    .select({ s: projectStages, title: projects.title, deadline: projects.deadline, pStatus: projects.status })
    .from(projectStages)
    .innerJoin(projects, eq(projects.id, projectStages.projectId))
    .where(and(eq(projectStages.assigneeId, actor.id), inArray(projectStages.status, ["not_started", "in_progress", "blocked"])))
    .orderBy(asc(projectStages.deadline));
  const ready = await readyIds(rows.map((r) => r.s.projectId));
  return rows
    .filter((r) => r.pStatus === "active")
    .map((r) => ({ ...r, actionable: r.s.status !== "not_started" || ready.has(r.s.id), overdue: !!r.s.deadline && r.s.deadline < today }));
}

async function readyIds(projectIds: number[]): Promise<Set<number>> {
  if (!projectIds.length) return new Set();
  const db = await getDb();
  const all = await db.select().from(projectStages).where(inArray(projectStages.projectId, [...new Set(projectIds)]));
  const out = new Set<number>();
  for (const s of all) {
    if (s.status !== "not_started") continue;
    const deps = all.filter((x) => x.projectId === s.projectId && s.dependsOn.includes(x.stageKey));
    if (deps.every((d) => isComplete(d.status as StageStatus))) out.add(s.id);
  }
  return out;
}

export async function listNotifications(userId: string) {
  const db = await getDb();
  return db.select().from(notifications).where(eq(notifications.userId, userId)).orderBy(desc(notifications.createdAt)).limit(100);
}
export async function unreadCount(userId: string) {
  const db = await getDb();
  const rows = await db.select({ id: notifications.id }).from(notifications).where(and(eq(notifications.userId, userId), eq(notifications.read, false)));
  return rows.length;
}

export async function listSections() {
  const db = await getDb();
  return db.select().from(sections).orderBy(asc(sections.name));
}
export async function listUsers() {
  const db = await getDb();
  return db
    .select({ id: user.id, name: user.name, email: user.email, role: user.role, sectionId: user.sectionId, active: user.active })
    .from(user)
    .orderBy(asc(user.name));
}
export async function listFlows() {
  const db = await getDb();
  const rows = await db.select().from(schema.flows).orderBy(asc(schema.flows.name));
  const stages = await db.select({ flowId: schema.templateStages.flowId }).from(schema.templateStages);
  const used = await db.select({ flowId: projects.flowId }).from(projects);
  return rows.map((f) => ({
    ...f,
    stageCount: stages.filter((x) => x.flowId === f.id).length,
    projectCount: used.filter((x) => x.flowId === f.id).length,
  }));
}
export async function getFlow(id: number) {
  const db = await getDb();
  const [flow] = await db.select().from(schema.flows).where(eq(schema.flows.id, id));
  if (!flow) return null;
  const stages = await db.select().from(schema.templateStages).where(eq(schema.templateStages.flowId, id)).orderBy(asc(schema.templateStages.position));
  return { flow, stages };
}
