import { describe, it, expect, beforeEach } from "vitest";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { eq } from "drizzle-orm";
import { schema, type DB } from "@/db";
import { seedReference } from "./seed";
import * as svc from "./services";
import type { Actor, Role } from "@/lib/permissions";

let db: DB;
let bangla: number;
let english: number;

const mkUser = async (id: string, role: Role, sectionId: number | null) => {
  await db.insert(schema.user).values({ id, name: id, email: `${id}@x.test`, role, sectionId });
  return { id, role, sectionId } as Actor;
};
let admin: Actor, incharge: Actor, head: Actor, exec: Actor, execEn: Actor, pm: Actor;

beforeEach(async () => {
  const client = new PGlite();
  const d = drizzle(client, { schema });
  await migrate(d, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  db = d as unknown as DB;
  await seedReference(db);
  const secs = await db.select().from(schema.sections);
  bangla = secs.find((s) => s.name === "Bangla Section")!.id;
  english = secs.find((s) => s.name === "English Section")!.id;
  admin = await mkUser("admin", "admin", null);
  incharge = await mkUser("incharge", "rnd_incharge", null);
  head = await mkUser("head", "section_head", bangla);
  exec = await mkUser("exec", "executive", bangla);
  execEn = await mkUser("execEn", "executive", english);
  pm = await mkUser("pm", "production_manager", null);
});

const newProject = async (by: Actor = incharge, sectionId = bangla) =>
  (await svc.createProject(db, by, { title: "Class 9 Math", sectionId, deadline: "2099-12-31" })).project;
const stageByKey = async (projectId: number, key: string) =>
  (await db.select().from(schema.projectStages)).find((s) => s.projectId === projectId && s.stageKey === key)!;
const reload = async (id: number) => (await db.select().from(schema.projectStages).where(eq(schema.projectStages.id, id)))[0];

/** Drive every stage to done in dependency order (admin), stopping before `stopKey`. */
async function runAllUntil(projectId: number, stopKey?: string) {
  for (let guard = 0; guard < 100; guard++) {
    const all = await db.select().from(schema.projectStages).where(eq(schema.projectStages.projectId, projectId));
    const next = all.filter((s) => s.status === "in_progress").sort((a, b) => a.position - b.position)[0];
    if (!next || next.stageKey === stopKey) return;
    if (next.isGate) await svc.approveGate(db, admin, next.id);
    else await svc.completeStage(db, admin, next.id);
  }
}

describe("project creation", () => {
  it("instantiates the template with back-scheduled deadlines", async () => {
    const p = await newProject();
    const stages = await db.select().from(schema.projectStages).where(eq(schema.projectStages.projectId, p.id));
    expect(stages.length).toBeGreaterThan(25);
    expect((await stageByKey(p.id, "handover")).deadline).toBe("2099-12-31");
    expect((await stageByKey(p.id, "planning")).deadline! < "2099-12-31").toBe(true);
  });
  it("executives cannot create; section head only in own section", async () => {
    await expect(svc.createProject(db, exec, { title: "x", sectionId: bangla, deadline: "2099-01-01" })).rejects.toThrow(/cannot create/);
    await expect(svc.createProject(db, head, { title: "x", sectionId: english, deadline: "2099-01-01" })).rejects.toThrow(/own section/);
    await expect(svc.createProject(db, head, { title: "x", sectionId: bangla, deadline: "2099-01-01" })).resolves.toBeTruthy();
  });
});

describe("stage workflow", () => {
  it("starts steps by itself: the first one at creation, the next ones when the previous is done", async () => {
    const p = await newProject();
    const planning = await stageByKey(p.id, "planning");
    expect((await reload(planning.id)).status).toBe("in_progress");
    const before = await db.select().from(schema.projectStages).where(eq(schema.projectStages.projectId, p.id));
    expect(before.filter((x) => x.status === "in_progress")).toHaveLength(1);
    await svc.completeStage(db, admin, planning.id);
    const after = await db.select().from(schema.projectStages).where(eq(schema.projectStages.projectId, p.id));
    const started = after.filter((x) => x.status === "in_progress");
    expect(started.length).toBeGreaterThan(0);
    expect(started.every((x) => x.startedAt !== null && x.dependsOn.includes("planning"))).toBe(true);
  });
  it("cannot start a stage before its dependencies finish", async () => {
    const p = await newProject();
    const matter = await stageByKey(p.id, "matter");
    await expect(svc.startStage(db, admin, matter.id)).rejects.toThrow(/not finished/);
  });
  it("assignee updates own stage; other section's exec cannot", async () => {
    const p = await newProject();
    const planning = await stageByKey(p.id, "planning");
    await svc.assignStage(db, incharge, planning.id, exec.id);
    await expect(svc.completeStage(db, execEn, planning.id)).rejects.toThrow();
    await svc.completeStage(db, exec, planning.id);
    expect((await reload(planning.id)).status).toBe("done");
  });
  it("executive cannot reassign or change deadlines", async () => {
    const p = await newProject();
    const planning = await stageByKey(p.id, "planning");
    await expect(svc.assignStage(db, exec, planning.id, exec.id)).rejects.toThrow(/cannot assign/);
    await expect(svc.setStageDeadline(db, exec, planning.id, "2099-01-01", "why")).rejects.toThrow(/cannot change/);
  });
  it("deadline change needs a reason and is logged", async () => {
    const p = await newProject();
    const planning = await stageByKey(p.id, "planning");
    await expect(svc.setStageDeadline(db, incharge, planning.id, "2099-02-02", " ")).rejects.toThrow(/reason/);
    await svc.setStageDeadline(db, incharge, planning.id, "2099-02-02", "Author delayed");
    const log = await db.select().from(schema.activityLog).where(eq(schema.activityLog.action, "stage_deadline_changed"));
    expect(log[0].reason).toBe("Author delayed");
  });
  it("blocked needs reason and waiting-on, then unblocks", async () => {
    const p = await newProject();
    const planning = await stageByKey(p.id, "planning");
    await expect(svc.blockStage(db, admin, planning.id, "", "PMD")).rejects.toThrow(/reason/);
    await svc.blockStage(db, admin, planning.id, "No staff", "PMD");
    expect((await reload(planning.id)).status).toBe("blocked");
    await expect(svc.completeStage(db, admin, planning.id)).rejects.toThrow(/in progress/);
    await svc.unblockStage(db, admin, planning.id);
    expect((await reload(planning.id)).status).toBe("in_progress");
  });
  it("gate stages need approve, by an allowed role", async () => {
    const p = await newProject();
    await runAllUntil(p.id, "check_by");
    const gate = await stageByKey(p.id, "check_by");
    await expect(svc.completeStage(db, admin, gate.id)).rejects.toThrow(/Approve/);
    await expect(svc.approveGate(db, exec, gate.id)).rejects.toThrow(/cannot approve/);
    await svc.approveGate(db, head, gate.id);
    expect((await reload(gate.id)).status).toBe("approved");
  });
});

describe("skipping", () => {
  it("allowed only when flagged, by admin/in-charge, with a reason; unlocks next stages", async () => {
    const p = await newProject();
    await runAllUntil(p.id, "pmd_obs_1");
    const pmd = await stageByKey(p.id, "pmd_obs_1");
    await expect(svc.skipStage(db, head, pmd.id, "no staff")).rejects.toThrow(/Admin or R&D/);
    await expect(svc.skipStage(db, incharge, pmd.id, "")).rejects.toThrow(/reason/);
    await svc.skipStage(db, incharge, pmd.id, "No PMD staff available");
    const matter = await stageByKey(p.id, "matter");
    expect((await reload(matter.id)).status).toBe("in_progress");

    const editing = await stageByKey(p.id, "editing"); // not flagged
    await expect(svc.skipStage(db, admin, editing.id, "x")).rejects.toThrow(/not marked skippable/);
  });
  it("admin turning the flag off blocks skipping", async () => {
    const p = await newProject();
    await db.update(schema.projectStages).set({ skippable: false }).where(eq(schema.projectStages.id, (await stageByKey(p.id, "pmd_obs_1")).id));
    await expect(svc.skipStage(db, incharge, (await stageByKey(p.id, "pmd_obs_1")).id, "r")).rejects.toThrow(/not marked skippable/);
  });
  it("can be restored", async () => {
    const p = await newProject();
    const s = await stageByKey(p.id, "pmd_obs_1");
    await svc.skipStage(db, incharge, s.id, "r");
    await svc.unskipStage(db, incharge, s.id);
    expect((await reload(s.id)).status).toBe("not_started");
  });
});

describe("rounds", () => {
  it("reopens a finished repeatable stage as round 2 only if next stage not started", async () => {
    const p = await newProject();
    await runAllUntil(p.id, "corr_1");
    const proof = await stageByKey(p.id, "proof_1");
    const corr = await stageByKey(p.id, "corr_1");
    expect((await reload(corr.id)).status).toBe("in_progress"); // started by itself
    await svc.addRound(db, admin, proof.id);
    expect((await reload(proof.id)).round).toBe(2);
    expect((await reload(proof.id)).status).toBe("in_progress");
    expect((await reload(corr.id)).status).toBe("not_started"); // waits for round 2
    await svc.completeStage(db, admin, proof.id);
    expect((await reload(corr.id)).status).toBe("in_progress");
    await svc.completeStage(db, admin, corr.id);
    await expect(svc.addRound(db, admin, proof.id)).rejects.toThrow(/already finished/);
  });
  it("non-repeatable stages refuse", async () => {
    const p = await newProject();
    await runAllUntil(p.id, "competitor");
    const planning = await stageByKey(p.id, "planning");
    await expect(svc.addRound(db, admin, planning.id)).rejects.toThrow(/not repeatable/);
  });
});

describe("handover acceptance", () => {
  it("full circle: hand over → production accepts → completed", async () => {
    const p = await newProject();
    await runAllUntil(p.id);
    let proj = (await db.select().from(schema.projects).where(eq(schema.projects.id, p.id)))[0];
    expect(proj.status).toBe("awaiting_acceptance");
    expect((await db.select().from(schema.notifications)).some((n) => n.userId === "pm")).toBe(true);
    await expect(svc.acceptHandover(db, admin, p.id)).rejects.toThrow(/Production Manager/);
    await svc.acceptHandover(db, pm, p.id);
    proj = (await db.select().from(schema.projects).where(eq(schema.projects.id, p.id)))[0];
    expect(proj.status).toBe("completed");
    expect(proj.acceptedBy).toBe("pm");
    await expect(svc.assignStage(db, admin, (await stageByKey(p.id, "planning")).id, exec.id)).rejects.toThrow();
  });
  it("rejection needs a reason and reopens the chosen stage and everything after it", async () => {
    const p = await newProject();
    await runAllUntil(p.id);
    await expect(svc.rejectHandover(db, pm, p.id, "trash_corr", " ")).rejects.toThrow(/reason/);
    await svc.rejectHandover(db, pm, p.id, "trash_corr", "Plates misaligned");
    const proj = (await db.select().from(schema.projects).where(eq(schema.projects.id, p.id)))[0];
    expect(proj.status).toBe("active");
    const tc = await stageByKey(p.id, "trash_corr");
    expect(tc.status).toBe("in_progress"); // starts again by itself
    expect(tc.round).toBe(2);
    expect((await stageByKey(p.id, "handover")).status).toBe("not_started");
    expect((await stageByKey(p.id, "trash_check")).status).toBe("done"); // before target stays done
    expect(tc.enteredStageAt).not.toBeNull(); // immediately actionable again
  });
  it("production manager sees nothing until handover", async () => {
    const p = await newProject();
    await expect(svc.acceptHandover(db, pm, p.id)).rejects.toThrow();
  });
});

describe("sections", () => {
  it("cannot delete a section in use; can delete an empty one", async () => {
    await expect(svc.deleteSection(db, admin, bangla)).rejects.toThrow(/Deactivate/);
    const [extra] = await db.insert(schema.sections).values({ name: "Temp" }).returning();
    await svc.deleteSection(db, admin, extra.id);
    await expect(svc.deleteSection(db, incharge, extra.id)).rejects.toThrow(/Admin only/);
  });

  describe("creating a project with only the basics", () => {
    it("needs just a title, and the rest can be filled in later", async () => {
      const { project, startBy } = await svc.createProject(db, incharge, { title: "Class 5 All in one", edition: " Edition 2027 " });
      expect(startBy).toBeNull();
      expect(project).toMatchObject({ title: "Class 5 All in one", edition: "Edition 2027", sectionId: null, deadline: null });
      const stages = await db.select().from(schema.projectStages).where(eq(schema.projectStages.projectId, project.id));
      expect(stages.length).toBeGreaterThan(0);
      expect(stages.every((s) => s.deadline === null)).toBe(true);

      // Setting the handover date the first time needs no reason and schedules every stage.
      await svc.setProjectDeadline(db, incharge, project.id, "2099-12-31", "");
      const after = await db.select().from(schema.projectStages).where(eq(schema.projectStages.projectId, project.id));
      expect(after.every((s) => s.deadline !== null)).toBe(true);
      // Changing it afterwards does need a reason.
      await expect(svc.setProjectDeadline(db, incharge, project.id, "2099-11-30", "")).rejects.toThrow(/reason/);
    });

    it("puts a section head's project in their own section, and lets Admin choose the section later", async () => {
      const { project } = await svc.createProject(db, head, { title: "Bangla reader" });
      expect(project.sectionId).toBe(bangla);
      const free = (await svc.createProject(db, incharge, { title: "Unsorted" })).project;
      expect(free.sectionId).toBeNull();
      const details = { title: "Unsorted", edition: "2028", type: "Reprint", priority: "high", description: "", sectionId: english };
      await svc.updateProjectDetails(db, incharge, free.id, details);
      const [row] = await db.select().from(schema.projects).where(eq(schema.projects.id, free.id));
      expect(row).toMatchObject({ sectionId: english, edition: "2028", type: "Reprint", priority: "high" });
      // A section head can edit details but not move the project to another section.
      await expect(svc.updateProjectDetails(db, head, project.id, { ...details, title: "Bangla reader", sectionId: english })).rejects.toThrow(/Admin or the R&D/);
    });
  });
});
