"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db";
import { requireUser, type CurrentUser } from "@/server/session";
import * as svc from "@/server/services";
import { AppError } from "@/server/services";
import { createUserAccount, updateUserAccount } from "@/server/users";
import * as tpl from "@/server/template";
import { ROLES, canManageSettings, type Role } from "@/lib/permissions";

type Fn = (db: DB, u: CurrentUser) => Promise<string | void>;

/** Runs a mutation; rule violations come back to the page as ?error=… */
async function run(back: string, fn: Fn) {
  const u = await requireUser();
  const db = await getDb();
  let dest = back;
  try {
    const to = await fn(db, u);
    if (typeof to === "string") dest = to;
  } catch (e) {
    if (e instanceof AppError) {
      const [path, hash] = back.split("#");
      const sep = path.includes("?") ? "&" : "?";
      redirect(`${path}${sep}error=${encodeURIComponent(e.message)}${hash ? `#${hash}` : ""}`);
    }
    throw e;
  }
  revalidatePath("/", "layout");
  redirect(dest);
}

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const n = (f: FormData, k: string) => Number(f.get(k));
const back = (f: FormData) => s(f, "back") || "/";

/* ---- projects ---- */
/** Called from the New project dialog: returns the problem so the dialog stays open, or goes to the new project. */
export async function createProjectAction(f: FormData): Promise<{ error: string } | void> {
  const u = await requireUser();
  const db = await getDb();
  let id: number;
  try {
    const r = await svc.createProject(db, u, { title: s(f, "title"), edition: s(f, "edition"), flowId: s(f, "flowId") ? n(f, "flowId") : null });
    id = r.project.id;
  } catch (e) {
    if (e instanceof AppError) return { error: e.message };
    throw e;
  }
  redirect(`/projects/${id}`);
}
export async function updateProjectDetailsAction(f: FormData) {
  await run(back(f), (db, u) =>
    svc.updateProjectDetails(db, u, n(f, "projectId"), {
      title: s(f, "title"),
      edition: s(f, "edition"),
      type: s(f, "type"),
      priority: s(f, "priority") || "normal",
      description: s(f, "description"),
      sectionId: s(f, "sectionId") ? n(f, "sectionId") : null,
    }),
  );
}
export async function setOwnerAction(f: FormData) {
  await run(back(f), (db, u) => svc.setProjectOwner(db, u, n(f, "projectId"), s(f, "ownerId") || null));
}
export async function setProjectDeadlineAction(f: FormData) {
  await run(back(f), (db, u) => svc.setProjectDeadline(db, u, n(f, "projectId"), s(f, "deadline"), s(f, "reason")));
}

/* ---- stages ---- */
export async function startStageAction(f: FormData) {
  await run(back(f), (db, u) => svc.startStage(db, u, n(f, "stageId")));
}
export async function completeStageAction(f: FormData) {
  await run(back(f), (db, u) => svc.completeStage(db, u, n(f, "stageId")));
}
export async function approveGateAction(f: FormData) {
  await run(back(f), (db, u) => svc.approveGate(db, u, n(f, "stageId")));
}
export async function blockStageAction(f: FormData) {
  await run(back(f), (db, u) => svc.blockStage(db, u, n(f, "stageId"), s(f, "reason"), s(f, "blockedOn")));
}
export async function unblockStageAction(f: FormData) {
  await run(back(f), (db, u) => svc.unblockStage(db, u, n(f, "stageId")));
}
export async function skipStageAction(f: FormData) {
  await run(back(f), (db, u) => svc.skipStage(db, u, n(f, "stageId"), s(f, "reason")));
}
export async function unskipStageAction(f: FormData) {
  await run(back(f), (db, u) => svc.unskipStage(db, u, n(f, "stageId")));
}
export async function addRoundAction(f: FormData) {
  await run(back(f), (db, u) => svc.addRound(db, u, n(f, "stageId")));
}
export async function assignStageAction(f: FormData) {
  await run(back(f), (db, u) => svc.assignStage(db, u, n(f, "stageId"), s(f, "assigneeId") || null));
}
export async function setStageDeadlineAction(f: FormData) {
  await run(back(f), (db, u) => svc.setStageDeadline(db, u, n(f, "stageId"), s(f, "deadline"), s(f, "reason")));
}
export async function setStageNoteAction(f: FormData) {
  await run(back(f), (db, u) => svc.setStageNote(db, u, n(f, "stageId"), s(f, "note")));
}
export async function addCommentAction(f: FormData) {
  await run(back(f), (db, u) => svc.addComment(db, u, n(f, "projectId"), s(f, "body")));
}

/* ---- handover ---- */
export async function acceptHandoverAction(f: FormData) {
  await run(back(f), (db, u) => svc.acceptHandover(db, u, n(f, "projectId")));
}
export async function rejectHandoverAction(f: FormData) {
  await run(back(f), (db, u) => svc.rejectHandover(db, u, n(f, "projectId"), s(f, "stageKey"), s(f, "reason")));
}

/* ---- notifications ---- */
export async function markNotificationsReadAction() {
  await run("/notifications", async (db, u) => {
    await db.update(schema.notifications).set({ read: true }).where(and(eq(schema.notifications.userId, u.id), eq(schema.notifications.read, false)));
  });
}

/* ---- admin ---- */
const adminOnly = (u: CurrentUser) => {
  if (!canManageSettings(u)) throw new AppError("Admin only");
};

export async function createUserAction(f: FormData) {
  await run("/admin/users", async (db, u) => {
    await createUserAccount(db, u, {
      name: s(f, "name"),
      email: s(f, "email"),
      password: s(f, "password"),
      role: s(f, "role") as Role,
      sectionId: n(f, "sectionId") || null,
    });
  });
}
export async function updateUserAction(f: FormData) {
  await run("/admin/users", async (db, u) => {
    const role = s(f, "role") as Role;
    if (!ROLES.includes(role)) throw new AppError("Unknown role");
    await updateUserAccount(db, u, s(f, "userId"), {
      name: s(f, "name"),
      role,
      sectionId: n(f, "sectionId") || null,
      active: f.get("active") === "on",
      password: s(f, "password") || undefined,
    });
  });
}

export async function createSectionAction(f: FormData) {
  await run("/admin/sections", async (db, u) => {
    adminOnly(u);
    if (!s(f, "name")) throw new AppError("Name is required");
    try {
      await db.insert(schema.sections).values({ name: s(f, "name") });
    } catch {
      throw new AppError("A section with this name already exists");
    }
  });
}
export async function updateSectionAction(f: FormData) {
  await run("/admin/sections", async (db, u) => {
    adminOnly(u);
    if (!s(f, "name")) throw new AppError("Name is required");
    try {
      await db.update(schema.sections).set({ name: s(f, "name"), active: f.get("active") === "on" }).where(eq(schema.sections.id, n(f, "id")));
    } catch {
      throw new AppError("A section with this name already exists");
    }
  });
}
export async function deleteSectionAction(f: FormData) {
  await run("/admin/sections", (db, u) => svc.deleteSection(db, u, n(f, "id")));
}

/** Called by the flow builder; returns the problem instead of redirecting so the drawing is kept. */
export async function saveFlowAction(flowId: number, graph: tpl.FlowGraph): Promise<{ ok: true } | { ok: false; error: string }> {
  const u = await requireUser();
  const db = await getDb();
  try {
    await tpl.saveFlowGraph(db, u, flowId, graph);
  } catch (e) {
    if (e instanceof AppError) return { ok: false, error: e.message };
    throw e;
  }
  revalidatePath("/admin/flows");
  revalidatePath(`/admin/flows/${flowId}`);
  return { ok: true };
}
export async function createFlowAction(f: FormData) {
  await run("/admin/flows", async (db, u) => {
    const copy = s(f, "copyFrom");
    const flow = await tpl.createFlow(db, u, { name: s(f, "name"), description: s(f, "description"), copyFrom: copy ? Number(copy) : null });
    return `/admin/flows/${flow.id}`;
  });
}
export async function renameFlowAction(f: FormData) {
  await run("/admin/flows", (db, u) => tpl.renameFlow(db, u, n(f, "id"), s(f, "name"), s(f, "description")));
}
export async function setDefaultFlowAction(f: FormData) {
  await run("/admin/flows", (db, u) => tpl.setDefaultFlow(db, u, n(f, "id")));
}
export async function deleteFlowAction(f: FormData) {
  await run("/admin/flows", (db, u) => tpl.deleteFlow(db, u, n(f, "id")));
}

export async function updateSettingsAction(f: FormData) {
  await run("/admin/flows", async (db, u) => {
    adminOnly(u);
    const days = n(f, "stuckDays");
    if (!Number.isInteger(days) || days < 1) throw new AppError("Stuck threshold must be at least 1 day");
    await db.insert(schema.settings).values({ key: "stuck_days", value: String(days) }).onConflictDoUpdate({ target: schema.settings.key, set: { value: String(days) } });
  });
}
