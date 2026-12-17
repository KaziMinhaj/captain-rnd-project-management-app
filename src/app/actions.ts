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
export async function createProjectAction(f: FormData) {
  await run("/projects/new", async (db, u) => {
    const r = await svc.createProject(db, u, {
      title: s(f, "title"),
      type: s(f, "type"),
      priority: s(f, "priority") || "normal",
      description: s(f, "description"),
      sectionId: n(f, "sectionId"),
      ownerId: s(f, "ownerId") || null,
      deadline: s(f, "deadline"),
    });
    return `/projects/${r.project.id}${r.infeasible ? `?warn=${encodeURIComponent(`This date is tight: the earliest stage should already have started by ${r.startBy}.`)}` : ""}`;
  });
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

export async function updateTemplateStageAction(f: FormData) {
  await run("/admin/template", async (db, u) => {
    adminOnly(u);
    const maxRounds = s(f, "maxRounds");
    const stdDays = n(f, "stdDays");
    if (!Number.isInteger(stdDays) || stdDays < 0 || stdDays > 365) throw new AppError("Days must be a whole number from 0 to 365");
    await db
      .update(schema.templateStages)
      .set({
        name: s(f, "name") || undefined,
        stdDays,
        skippable: f.get("skippable") === "on",
        repeatable: f.get("repeatable") === "on",
        maxRounds: maxRounds ? Math.max(1, Number(maxRounds)) : null,
      })
      .where(eq(schema.templateStages.id, n(f, "id")));
  });
}
const all = (f: FormData, k: string) => f.getAll(k).map(String).filter(Boolean);

export async function addTemplateStageAction(f: FormData) {
  await run("/admin/template", (db, u) =>
    tpl.addTemplateStage(db, u, {
      name: s(f, "name"),
      track: s(f, "track") || "common",
      stdDays: n(f, "stdDays"),
      skippable: f.get("skippable") === "on",
      dependsOn: all(f, "dependsOn"),
      before: all(f, "before"),
    }),
  );
}
export async function deleteTemplateStageAction(f: FormData) {
  await run("/admin/template", (db, u) => tpl.deleteTemplateStage(db, u, n(f, "id")));
}
export async function moveTemplateStageAction(f: FormData) {
  await run(`/admin/template#stage-${n(f, "id")}`, (db, u) => tpl.moveTemplateStage(db, u, n(f, "id"), s(f, "dir") === "up" ? "up" : "down"));
}
export async function setTemplateLinksAction(f: FormData) {
  await run(`/admin/template#stage-${n(f, "id")}`, (db, u) =>
    tpl.setTemplateStageLinks(db, u, n(f, "id"), {
      dependsOn: all(f, "dependsOn"),
      track: s(f, "track"),
      isGate: f.get("isGate") === "on",
      gateRoles: all(f, "gateRoles"),
    }),
  );
}

export async function updateSettingsAction(f: FormData) {
  await run("/admin/template", async (db, u) => {
    adminOnly(u);
    const days = n(f, "stuckDays");
    if (!Number.isInteger(days) || days < 1) throw new AppError("Stuck threshold must be at least 1 day");
    await db.insert(schema.settings).values({ key: "stuck_days", value: String(days) }).onConflictDoUpdate({ target: schema.settings.key, set: { value: String(days) } });
  });
}
