import { describe, it, expect, beforeEach } from "vitest";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { asc } from "drizzle-orm";
import { schema, type DB } from "@/db";
import { seedReference } from "./seed";
import * as tpl from "./template";
import * as svc from "./services";
import { validateTemplate } from "@/lib/workflow";
import type { Actor } from "@/lib/permissions";

let db: DB;
const admin: Actor = { id: "admin", role: "admin", sectionId: null };
const incharge: Actor = { id: "ic", role: "rnd_incharge", sectionId: null };

const all = () => db.select().from(schema.templateStages).orderBy(asc(schema.templateStages.position));
const byKey = async (k: string) => (await all()).find((s) => s.key === k)!;

beforeEach(async () => {
  const d = drizzle(new PGlite(), { schema });
  await migrate(d, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  db = d as unknown as DB;
  await seedReference(db);
  await db.insert(schema.user).values({ id: "admin", name: "a", email: "a@x.test", role: "admin" });
});

const input = (over: Partial<tpl.NewStage> = {}): tpl.NewStage => ({
  name: "Cover Review",
  track: "design",
  stdDays: 2,
  skippable: true,
  dependsOn: ["graphic"],
  before: [],
  ...over,
});

describe("template editing", () => {
  it("only admin may edit", async () => {
    await expect(tpl.addTemplateStage(db, incharge, input())).rejects.toThrow(/Admin only/);
    await expect(tpl.deleteTemplateStage(db, incharge, 1)).rejects.toThrow(/Admin only/);
    await expect(tpl.moveTemplateStage(db, incharge, 1, "down")).rejects.toThrow(/Admin only/);
  });

  it("adds a stage before the handover, linked and valid", async () => {
    await tpl.addTemplateStage(db, admin, input());
    const rows = await all();
    const added = rows.find((r) => r.name === "Cover Review")!;
    expect(added.dependsOn).toEqual(["graphic"]);
    expect(added.skippable).toBe(true);
    expect((await byKey("handover")).dependsOn).toContain(added.key); // default: must finish before handover
    expect(rows[rows.length - 1].isAcceptance).toBe(true);
    expect(rows.map((r) => r.position)).toEqual(rows.map((_, i) => i));
    expect(validateTemplate(rows)).toEqual([]);
  });

  it("can insert between two stages", async () => {
    await tpl.addTemplateStage(db, admin, input({ name: "Extra check", dependsOn: ["compose"], before: ["proof_1"] }));
    const extra = (await all()).find((r) => r.name === "Extra check")!;
    expect((await byKey("proof_1")).dependsOn).toContain(extra.key);
  });

  it("new stages show up in new projects with back-scheduled deadlines", async () => {
    await tpl.addTemplateStage(db, admin, input());
    const { project } = await svc.createProject(db, admin, { title: "T", sectionId: 1, deadline: "2099-12-31" });
    const stages = await db.select().from(schema.projectStages);
    const cover = stages.find((s) => s.projectId === project.id && s.name === "Cover Review")!;
    expect(cover.deadline).toBeTruthy();
    expect(stages.filter((s) => s.projectId === project.id).length).toBe((await all()).length);
  });

  it("rejects bad input", async () => {
    await expect(tpl.addTemplateStage(db, admin, input({ name: " " }))).rejects.toThrow(/name/);
    await expect(tpl.addTemplateStage(db, admin, input({ stdDays: -1 }))).rejects.toThrow(/Days/);
    await expect(tpl.addTemplateStage(db, admin, input({ dependsOn: ["nope"] }))).rejects.toThrow(/Unknown/);
    await expect(tpl.addTemplateStage(db, admin, input({ dependsOn: ["graphic"], before: ["graphic"] }))).rejects.toThrow(/both/);
  });

  it("deleting a stage reconnects its neighbours", async () => {
    const editing = await byKey("editing");
    await tpl.deleteTemplateStage(db, admin, editing.id);
    expect((await all()).find((r) => r.key === "editing")).toBeUndefined();
    expect((await byKey("compose")).dependsOn).toEqual(["pmd_obs_2"]); // inherited editing's predecessor
    expect(validateTemplate(await all())).toEqual([]);
  });

  it("adding then deleting a stage restores the original links (no redundant edges)", async () => {
    const before = (await all()).map((r) => [r.key, r.dependsOn]);
    await tpl.addTemplateStage(db, admin, input());
    const added = (await all()).find((r) => r.name === "Cover Review")!;
    await tpl.deleteTemplateStage(db, admin, added.id);
    expect((await all()).map((r) => [r.key, r.dependsOn])).toEqual(before);
  });

  it("reduceDeps removes only implied dependencies", () => {
    const out = tpl.reduceDeps([
      { key: "a", dependsOn: [] },
      { key: "b", dependsOn: ["a"] },
      { key: "c", dependsOn: ["a", "b"] },
      { key: "d", dependsOn: ["b", "x"] },
    ]);
    expect(out.map((r) => r.dependsOn)).toEqual([[], ["a"], ["b"], ["b", "x"]]);
  });

  it("handover stage cannot be deleted", async () => {
    await expect(tpl.deleteTemplateStage(db, admin, (await byKey("handover")).id)).rejects.toThrow(/cannot be deleted/);
  });

  it("move swaps order and keeps numbering contiguous; edges do nothing", async () => {
    const rows = await all();
    await tpl.moveTemplateStage(db, admin, rows[1].id, "down");
    const after = await all();
    expect(after[2].id).toBe(rows[1].id);
    expect(after.map((r) => r.position)).toEqual(after.map((_, i) => i));
    await tpl.moveTemplateStage(db, admin, after[0].id, "up");
    expect((await all())[0].id).toBe(after[0].id);
  });

  it("dependency edit refuses cycles and orphaning", async () => {
    const planning = await byKey("planning");
    await expect(tpl.setTemplateStageLinks(db, admin, planning.id, { dependsOn: ["handover"], track: "common", isGate: false, gateRoles: [] })).rejects.toThrow(/cycle/i);
    // skipping trash_corr / trash_fpr would leave them with nothing after them
    const fo = await byKey("final_output");
    await expect(tpl.setTemplateStageLinks(db, admin, fo.id, { dependsOn: ["trash_check"], track: "common", isGate: false, gateRoles: [] })).rejects.toThrow(/must lead to the handover/);
    // a stage cannot depend on itself
    await expect(tpl.setTemplateStageLinks(db, admin, fo.id, { dependsOn: ["final_output"], track: "common", isGate: false, gateRoles: [] })).rejects.toThrow(/Invalid dependency/);
  });

  it("dependency edit works and gate needs approvers", async () => {
    const s = await byKey("sh_obs");
    await expect(tpl.setTemplateStageLinks(db, admin, s.id, { dependsOn: s.dependsOn, track: "design", isGate: true, gateRoles: [] })).rejects.toThrow(/who can approve/);
    await tpl.setTemplateStageLinks(db, admin, s.id, { dependsOn: s.dependsOn, track: "design", isGate: true, gateRoles: ["section_head"] });
    const after = await byKey("sh_obs");
    expect(after.isGate).toBe(true);
    expect(after.gateRoles).toEqual(["section_head"]);
  });

  it("an orphan stage nobody depends on is rejected by the validator", () => {
    const err = tpl.checkTemplate([
      { key: "a", name: "A", dependsOn: [], isAcceptance: false },
      { key: "h", name: "H", dependsOn: [], isAcceptance: true },
    ]);
    expect(err).toMatch(/must lead to the handover/);
  });
});
