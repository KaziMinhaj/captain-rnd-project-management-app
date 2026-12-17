import { describe, it, expect, beforeEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { asc, eq } from "drizzle-orm";
import { schema, type DB } from "@/db";
import { seedReference } from "./seed";
import * as tpl from "./template";
import * as svc from "./services";
import { validateTemplate } from "@/lib/workflow";
import type { Actor } from "@/lib/permissions";

let db: DB;
let flowId: number;
const admin: Actor = { id: "admin", role: "admin", sectionId: null };
const incharge: Actor = { id: "ic", role: "rnd_incharge", sectionId: null };

const stagesOf = (id: number) => db.select().from(schema.templateStages).where(eq(schema.templateStages.flowId, id)).orderBy(asc(schema.templateStages.position));

/** What the flow builder would send back if nothing was touched. */
async function graphOf(id: number): Promise<tpl.FlowGraph> {
  const rows = await stagesOf(id);
  return {
    nodes: rows.map((r, i) => ({ id: r.key, name: r.name, track: r.track, stdDays: r.stdDays, skippable: r.skippable, repeatable: r.repeatable, maxRounds: r.maxRounds, isGate: r.isGate, gateRoles: r.gateRoles, isAcceptance: r.isAcceptance, x: i * 10, y: i * 20 })),
    edges: rows.flatMap((r) => r.dependsOn.map((d) => ({ source: d, target: r.key }))),
  };
}
const newBox = (id: string, over: Partial<tpl.GraphNode> = {}): tpl.GraphNode => ({ id, name: "Cover Review", track: "design", stdDays: 2, skippable: true, repeatable: false, maxRounds: null, isGate: false, gateRoles: [], isAcceptance: false, x: 0, y: 0, ...over });

beforeEach(async () => {
  const d = drizzle(new PGlite(), { schema });
  await migrate(d, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  db = d as unknown as DB;
  await seedReference(db);
  await db.insert(schema.user).values({ id: "admin", name: "a", email: "a@x.test", role: "admin" });
  flowId = (await db.select().from(schema.flows))[0].id;
});

describe("saving a drawn flow", () => {
  it("only admin may save", async () => {
    await expect(tpl.saveFlowGraph(db, incharge, flowId, await graphOf(flowId))).rejects.toThrow(/Admin only/);
  });

  it("round-trips an untouched drawing without changing the flow", async () => {
    const before = await stagesOf(flowId);
    await tpl.saveFlowGraph(db, admin, flowId, await graphOf(flowId));
    const after = await stagesOf(flowId);
    expect(after.map((r) => [r.key, r.dependsOn, r.stdDays, r.skippable])).toEqual(before.map((r) => [r.key, r.dependsOn, r.stdDays, r.skippable]));
    expect(validateTemplate(after)).toEqual([]);
  });

  it("turns a new box and its arrows into a stage with dependencies", async () => {
    const g = await graphOf(flowId);
    g.nodes.push(newBox("tmp1"));
    g.edges.push({ source: "dummy", target: "tmp1" }, { source: "tmp1", target: "handover" });
    await tpl.saveFlowGraph(db, admin, flowId, g);
    const rows = await stagesOf(flowId);
    const added = rows.find((r) => r.name === "Cover Review")!;
    expect(added.key).toBe("cover_review");
    expect(added.dependsOn).toEqual(["dummy"]);
    expect(added.skippable).toBe(true);
    expect(rows.find((r) => r.key === "handover")!.dependsOn).toContain("cover_review");
    expect(rows[rows.length - 1].isAcceptance).toBe(true);
    expect(added.posX).toBe(0);
  });

  it("rejects a loop", async () => {
    const g = await graphOf(flowId);
    g.edges.push({ source: "compose", target: "planning" });
    await expect(tpl.saveFlowGraph(db, admin, flowId, g)).rejects.toThrow(/cycle/i);
  });

  it("rejects a box that does not lead to the handover", async () => {
    const g = await graphOf(flowId);
    g.nodes.push(newBox("tmp1"));
    g.edges.push({ source: "planning", target: "tmp1" });
    await expect(tpl.saveFlowGraph(db, admin, flowId, g)).rejects.toThrow(/must lead to the handover/);
  });

  it("requires exactly one handover and nothing after it", async () => {
    const g = await graphOf(flowId);
    const noHandover = { ...g, nodes: g.nodes.map((n) => ({ ...n, isAcceptance: false })) };
    await expect(tpl.saveFlowGraph(db, admin, flowId, noHandover)).rejects.toThrow(/exactly one/);
    const two = { ...g, nodes: [...g.nodes, newBox("tmp1", { isAcceptance: true })], edges: [...g.edges, { source: "planning", target: "tmp1" }] };
    await expect(tpl.saveFlowGraph(db, admin, flowId, two)).rejects.toThrow(/exactly one/);
    const after = { ...g, nodes: [...g.nodes, newBox("tmp1")], edges: [...g.edges, { source: "handover", target: "tmp1" }, { source: "tmp1", target: "handover" }] };
    await expect(tpl.saveFlowGraph(db, admin, flowId, after)).rejects.toThrow();
  });

  it("validates box settings", async () => {
    const g = await graphOf(flowId);
    g.nodes.push(newBox("tmp1", { name: "  " }));
    await expect(tpl.saveFlowGraph(db, admin, flowId, g)).rejects.toThrow(/needs a name/);
    g.nodes[g.nodes.length - 1] = newBox("tmp1", { isGate: true, gateRoles: [] });
    await expect(tpl.saveFlowGraph(db, admin, flowId, g)).rejects.toThrow(/who can approve/);
  });

  it("does not touch other flows", async () => {
    const other = await tpl.createFlow(db, admin, { name: "Reprint", copyFrom: flowId });
    const g = await graphOf(flowId);
    g.nodes.push(newBox("tmp1"));
    g.edges.push({ source: "dummy", target: "tmp1" }, { source: "tmp1", target: "handover" });
    await tpl.saveFlowGraph(db, admin, flowId, g);
    expect((await stagesOf(other.id)).length).toBe(g.nodes.length - 1);
  });
});

describe("managing flows", () => {
  it("creates a blank flow that is valid, and a copy", async () => {
    const blank = await tpl.createFlow(db, admin, { name: "Quick flow" });
    const rows = await stagesOf(blank.id);
    expect(rows.map((r) => r.key)).toEqual(["start", "handover"]);
    expect(validateTemplate(rows)).toEqual([]);
    const copy = await tpl.createFlow(db, admin, { name: "Copy", copyFrom: flowId });
    expect((await stagesOf(copy.id)).length).toBe((await stagesOf(flowId)).length);
    await expect(tpl.createFlow(db, admin, { name: "Copy" })).rejects.toThrow(/already exists/);
    await expect(tpl.createFlow(db, incharge, { name: "Nope" })).rejects.toThrow(/Admin only/);
  });

  it("switches the default and protects it and flows in use from deletion", async () => {
    const f2 = await tpl.createFlow(db, admin, { name: "Second" });
    await expect(tpl.deleteFlow(db, admin, flowId)).rejects.toThrow(/default/);
    await tpl.setDefaultFlow(db, admin, f2.id);
    expect((await db.select().from(schema.flows).where(eq(schema.flows.isDefault, true))).map((f) => f.id)).toEqual([f2.id]);
    await db.insert(schema.user).values({ id: "ic", name: "ic", email: "ic@x.test", role: "rnd_incharge" });
    const sec = (await db.select().from(schema.sections))[0].id;
    await svc.createProject(db, incharge, { title: "Uses first", sectionId: sec, deadline: "2099-12-31", flowId });
    await expect(tpl.deleteFlow(db, admin, flowId)).rejects.toThrow(/1 project/);
    await tpl.setDefaultFlow(db, admin, flowId);
    await tpl.deleteFlow(db, admin, f2.id);
    expect((await db.select().from(schema.flows)).length).toBe(1);
  });
});

describe("projects follow their flow", () => {
  it("uses the chosen flow, and later edits do not change a running project", async () => {
    await db.insert(schema.user).values({ id: "ic", name: "ic", email: "ic@x.test", role: "rnd_incharge" });
    const sec = (await db.select().from(schema.sections))[0].id;
    const quick = await tpl.createFlow(db, admin, { name: "Quick flow" });
    const p = (await svc.createProject(db, incharge, { title: "Quick book", sectionId: sec, deadline: "2099-12-31", flowId: quick.id })).project;
    expect(p.flowId).toBe(quick.id);
    const st = await db.select().from(schema.projectStages).where(eq(schema.projectStages.projectId, p.id));
    expect(st.map((s) => s.stageKey).sort()).toEqual(["handover", "start"]);

    const g = await graphOf(quick.id);
    g.nodes.push(newBox("tmp1"));
    g.edges.push({ source: "start", target: "tmp1" }, { source: "tmp1", target: "handover" });
    await tpl.saveFlowGraph(db, admin, quick.id, g);
    const again = await db.select().from(schema.projectStages).where(eq(schema.projectStages.projectId, p.id));
    expect(again.length).toBe(2);

    const std = (await svc.createProject(db, incharge, { title: "Default book", sectionId: sec, deadline: "2099-12-31" })).project;
    expect(std.flowId).toBe(flowId);
    await expect(svc.createProject(db, incharge, { title: "x", sectionId: sec, deadline: "2099-12-31", flowId: 9999 })).rejects.toThrow(/Choose a flow/);
  });
});

describe("migration backfill", () => {
  it("moves an existing single-template database onto a default flow", async () => {
    const client = new PGlite();
    const dir = path.join(process.cwd(), "drizzle");
    const run = async (file: string) => {
      for (const stmt of fs.readFileSync(path.join(dir, file), "utf8").split("--> statement-breakpoint")) if (stmt.trim()) await client.exec(stmt);
    };
    await run("0000_init.sql");
    await client.exec(`INSERT INTO template_stages (key,name,track,position) VALUES ('a','A','common',0),('b','B','common',1)`);
    await client.exec(`INSERT INTO sections (name) VALUES ('S')`);
    await client.exec(`INSERT INTO projects (title,section_id,deadline) VALUES ('Old project',1,'2099-01-01')`);
    await run("0001_flows.sql");
    const flows = await client.query<{ id: number; name: string; is_default: boolean }>("SELECT * FROM flows");
    expect(flows.rows).toHaveLength(1);
    expect(flows.rows[0].is_default).toBe(true);
    const ts = await client.query<{ flow_id: number }>("SELECT flow_id FROM template_stages");
    expect(ts.rows.every((r) => r.flow_id === flows.rows[0].id)).toBe(true);
    const pr = await client.query<{ flow_id: number }>("SELECT flow_id FROM projects");
    expect(pr.rows[0].flow_id).toBe(flows.rows[0].id);
  });
});
