import { asc, eq, sql } from "drizzle-orm";
import type { DB } from "@/db";
import { schema } from "@/db";
import { ROLES, type Actor } from "@/lib/permissions";
import { validateTemplate } from "@/lib/workflow";
import { AppError } from "./services";

const { templateStages, flows, projects } = schema;
type Row = typeof templateStages.$inferSelect;

const TRACKS = ["common", "text", "design"];
const need = (c: boolean, m: string) => {
  if (!c) throw new AppError(m);
};
const admin = (a: Actor) => need(a.role === "admin", "Admin only");

/** Structural rules every template must satisfy before it is saved. */
export function checkTemplate(rows: Pick<Row, "key" | "name" | "dependsOn" | "isAcceptance">[]): string | null {
  const errs = validateTemplate(rows);
  if (errs.length) return errs[0];
  const acc = rows.filter((r) => r.isAcceptance);
  if (acc.length !== 1) return "There must be exactly one Production handover stage";
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const reach = new Set<string>();
  const walk = (k: string) => {
    for (const d of byKey.get(k)!.dependsOn) {
      if (!reach.has(d)) {
        reach.add(d);
        walk(d);
      }
    }
  };
  walk(acc[0].key);
  const orphan = rows.find((r) => !r.isAcceptance && !reach.has(r.key));
  if (orphan) return `"${orphan.name}" must lead to the handover stage (something after it has to depend on it)`;
  return null;
}

/** Drops dependencies already implied by another dependency (A→B→C makes C→A redundant). */
export function reduceDeps<T extends { key: string; dependsOn: string[] }>(rows: T[]): T[] {
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const ancestors = (key: string, seen = new Set<string>()): Set<string> => {
    for (const d of byKey.get(key)?.dependsOn ?? []) {
      if (!seen.has(d)) {
        seen.add(d);
        ancestors(d, seen);
      }
    }
    return seen;
  };
  return rows.map((r) => ({
    ...r,
    dependsOn: r.dependsOn.filter((d) => !r.dependsOn.some((o) => o !== d && ancestors(o).has(d))),
  }));
}

function slug(name: string, taken: Set<string>) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 30) || "stage";
  let k = base;
  for (let i = 2; taken.has(k); i++) k = `${base}_${i}`;
  return k;
}

export interface GraphNode {
  /** Existing stage key, or a temporary client id for a new box. */
  id: string;
  name: string;
  track: string;
  stdDays: number;
  skippable: boolean;
  repeatable: boolean;
  maxRounds: number | null;
  isGate: boolean;
  gateRoles: string[];
  isAcceptance: boolean;
  x: number;
  y: number;
}
export interface GraphEdge {
  source: string;
  target: string;
}

export interface FlowGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

/** Orders nodes so every stage comes after the stages it depends on. */
function topo(keys: string[], deps: Map<string, string[]>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const visit = (k: string) => {
    if (seen.has(k)) return;
    seen.add(k);
    for (const d of deps.get(k) ?? []) visit(d);
    out.push(k);
  };
  keys.forEach(visit);
  return out;
}

/** Saves the drawn flow: boxes become stages, arrows become dependencies. */
export async function saveFlowGraph(db: DB, actor: Actor, flowId: number, graph: FlowGraph) {
  admin(actor);
  const [flow] = await db.select().from(flows).where(eq(flows.id, flowId));
  need(!!flow, "Flow not found");
  const { nodes, edges } = graph;
  need(nodes.length > 0, "A flow needs at least one stage");
  const ids = new Set(nodes.map((n) => n.id));
  need(ids.size === nodes.length, "Duplicate box ids");

  const existing = await db.select().from(templateStages).where(eq(templateStages.flowId, flowId));
  const oldKeys = new Set(existing.map((r) => r.key));
  const taken = new Set<string>(nodes.filter((n) => oldKeys.has(n.id)).map((n) => n.id));
  const keyOf = new Map<string, string>();
  for (const n of nodes) {
    const name = n.name.trim();
    need(name.length > 0, "Every box needs a name");
    need(TRACKS.includes(n.track), "Unknown track");
    need(Number.isInteger(n.stdDays) && n.stdDays >= 0 && n.stdDays <= 365, `"${name}": days must be a whole number from 0 to 365`);
    need(n.gateRoles.every((r) => (ROLES as readonly string[]).includes(r)), "Unknown role");
    need(!n.isGate || n.isAcceptance || n.gateRoles.length > 0, `"${name}": choose who can approve this sign-off`);
    need(n.maxRounds === null || (Number.isInteger(n.maxRounds) && n.maxRounds >= 1), `"${name}": max rounds must be 1 or more`);
    if (oldKeys.has(n.id)) keyOf.set(n.id, n.id);
    else {
      const k = slug(name, taken);
      taken.add(k);
      keyOf.set(n.id, k);
    }
  }
  const deps = new Map<string, string[]>();
  for (const e of edges) {
    need(ids.has(e.source) && ids.has(e.target), "An arrow points to a missing box");
    need(e.source !== e.target, "A box cannot lead to itself");
    const t = keyOf.get(e.target)!;
    const sKey = keyOf.get(e.source)!;
    const cur = deps.get(t) ?? [];
    if (!cur.includes(sKey)) deps.set(t, [...cur, sKey]);
  }
  const order = topo(nodes.map((n) => keyOf.get(n.id)!), deps);
  const draft = nodes.map((n) => {
    const key = keyOf.get(n.id)!;
    return {
      key,
      name: n.name.trim(),
      track: n.track,
      position: order.indexOf(key),
      dependsOn: deps.get(key) ?? [],
      stdDays: n.stdDays,
      isGate: n.isAcceptance ? false : n.isGate,
      gateRoles: n.isGate && !n.isAcceptance ? n.gateRoles : [],
      repeatable: n.isAcceptance ? false : n.repeatable,
      maxRounds: n.repeatable && !n.isAcceptance ? n.maxRounds : null,
      skippable: n.isAcceptance ? false : n.skippable,
      isAcceptance: n.isAcceptance,
      posX: Math.round(n.x),
      posY: Math.round(n.y),
    };
  });
  const err = checkTemplate(draft);
  if (err) throw new AppError(err);
  const handover = draft.find((d) => d.isAcceptance)!;
  need(!edges.some((e) => keyOf.get(e.source) === handover.key), "The handover stage must be the last one: nothing can come after it");

  await db.transaction(async (t) => {
    const tx = t as unknown as DB;
    await tx.delete(templateStages).where(eq(templateStages.flowId, flowId));
    await tx.insert(templateStages).values(draft.map((d) => ({ ...d, flowId })));
  });
}

export async function createFlow(db: DB, actor: Actor, input: { name: string; description?: string; copyFrom?: number | null }) {
  admin(actor);
  const name = input.name.trim();
  need(name.length > 0, "Flow name is required");
  const [dup] = await db.select().from(flows).where(eq(flows.name, name));
  need(!dup, "A flow with this name already exists");
  return db.transaction(async (t) => {
    const tx = t as unknown as DB;
    const any = await tx.select().from(flows).limit(1);
    const [f] = await tx.insert(flows).values({ name, description: (input.description ?? "").trim(), isDefault: any.length === 0 }).returning();
    if (input.copyFrom) {
      const src = await tx.select().from(templateStages).where(eq(templateStages.flowId, input.copyFrom)).orderBy(asc(templateStages.position));
      need(src.length > 0, "The flow to copy was not found");
      await tx.insert(templateStages).values(src.map((r) => ({ ...r, id: undefined, flowId: f.id })));
    } else {
      await tx.insert(templateStages).values([
        { flowId: f.id, key: "start", name: "First step", track: "common", position: 0, dependsOn: [], stdDays: 3, posX: 0, posY: 0 },
        { flowId: f.id, key: "handover", name: "Production Departments Handover", track: "common", position: 1, dependsOn: ["start"], stdDays: 1, isAcceptance: true, posX: 0, posY: 160 },
      ]);
    }
    return f;
  });
}

export async function renameFlow(db: DB, actor: Actor, id: number, name: string, description: string) {
  admin(actor);
  need(name.trim().length > 0, "Flow name is required");
  const [dup] = await db.select().from(flows).where(eq(flows.name, name.trim()));
  need(!dup || dup.id === id, "A flow with this name already exists");
  await db.update(flows).set({ name: name.trim(), description: description.trim() }).where(eq(flows.id, id));
}

export async function setDefaultFlow(db: DB, actor: Actor, id: number) {
  admin(actor);
  const [f] = await db.select().from(flows).where(eq(flows.id, id));
  need(!!f, "Flow not found");
  await db.transaction(async (t) => {
    const tx = t as unknown as DB;
    await tx.update(flows).set({ isDefault: false });
    await tx.update(flows).set({ isDefault: true }).where(eq(flows.id, id));
  });
}

export async function deleteFlow(db: DB, actor: Actor, id: number) {
  admin(actor);
  const [f] = await db.select().from(flows).where(eq(flows.id, id));
  need(!!f, "Flow not found");
  need(!f.isDefault, "The default flow cannot be deleted. Make another flow the default first");
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(projects).where(eq(projects.flowId, id));
  need(n === 0, `${n} project(s) use this flow, so it cannot be deleted`);
  await db.delete(flows).where(eq(flows.id, id));
}
