import { asc, eq } from "drizzle-orm";
import type { DB } from "@/db";
import { schema } from "@/db";
import { ROLES, type Actor } from "@/lib/permissions";
import { validateTemplate } from "@/lib/workflow";
import { AppError } from "./services";

const { templateStages } = schema;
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

const load = (db: DB) => db.select().from(templateStages).orderBy(asc(templateStages.position));

async function renumber(db: DB, ordered: Row[]) {
  for (let i = 0; i < ordered.length; i++) {
    if (ordered[i].position !== i) await db.update(templateStages).set({ position: i }).where(eq(templateStages.id, ordered[i].id));
  }
}

function slug(name: string, taken: Set<string>) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 30) || "stage";
  let k = base;
  for (let i = 2; taken.has(k); i++) k = `${base}_${i}`;
  return k;
}

export interface NewStage {
  name: string;
  track: string;
  stdDays: number;
  skippable: boolean;
  dependsOn: string[];
  /** Stages that may only start after this one. Empty = it must finish before the handover. */
  before: string[];
}

export async function addTemplateStage(db: DB, actor: Actor, input: NewStage) {
  admin(actor);
  const name = input.name.trim();
  need(name.length > 0, "Stage name is required");
  need(TRACKS.includes(input.track), "Unknown track");
  need(Number.isInteger(input.stdDays) && input.stdDays >= 0 && input.stdDays <= 365, "Days must be a whole number from 0 to 365");
  const rows = await load(db);
  const keys = new Set(rows.map((r) => r.key));
  for (const k of [...input.dependsOn, ...input.before]) need(keys.has(k), "Unknown stage selected");
  need(!input.dependsOn.some((k) => input.before.includes(k)), "A stage cannot be both before and after the new one");

  const acc = rows.find((r) => r.isAcceptance)!;
  const before = input.before.length ? input.before : [acc.key];
  const key = slug(name, keys);
  const draft = rows.map((r) => ({ ...r, dependsOn: before.includes(r.key) ? [...r.dependsOn, key] : r.dependsOn }));
  const dependsOn = input.dependsOn.length ? input.dependsOn : [];
  draft.push({ id: -1, key, name, track: input.track, position: 0, dependsOn, stdDays: input.stdDays, isGate: false, gateRoles: [], repeatable: false, maxRounds: null, skippable: input.skippable, isAcceptance: false });
  const err = checkTemplate(draft);
  if (err) throw new AppError(err);

  // keep the handover stage last: insert just before it
  const at = rows.findIndex((r) => r.isAcceptance);
  await db.transaction(async (t) => {
    const tx = t as unknown as DB;
    const [created] = await tx.insert(templateStages).values({ key, name, track: input.track, position: rows.length, dependsOn, stdDays: input.stdDays, skippable: input.skippable }).returning();
    for (const r of rows) {
      if (before.includes(r.key)) await tx.update(templateStages).set({ dependsOn: [...r.dependsOn, key] }).where(eq(templateStages.id, r.id));
    }
    const ordered = [...rows.slice(0, at), created, ...rows.slice(at)];
    await renumber(tx, ordered);
  });
}

export async function deleteTemplateStage(db: DB, actor: Actor, id: number) {
  admin(actor);
  const rows = await load(db);
  const target = rows.find((r) => r.id === id);
  need(!!target, "Stage not found");
  need(!target!.isAcceptance, "The handover stage cannot be deleted");
  // Stages after the deleted one inherit its predecessors so the flow stays connected.
  const draft = reduceDeps(
    rows
      .filter((r) => r.id !== id)
      .map((r) => (r.dependsOn.includes(target!.key) ? { ...r, dependsOn: [...new Set([...r.dependsOn.filter((d) => d !== target!.key), ...target!.dependsOn])] } : r)),
  );
  const err = checkTemplate(draft);
  if (err) throw new AppError(err);
  await db.transaction(async (t) => {
    const tx = t as unknown as DB;
    for (const r of draft) {
      const old = rows.find((x) => x.id === r.id)!;
      if (old.dependsOn.length !== r.dependsOn.length || old.dependsOn.some((d, i) => d !== r.dependsOn[i])) {
        await tx.update(templateStages).set({ dependsOn: r.dependsOn }).where(eq(templateStages.id, r.id));
      }
    }
    await tx.delete(templateStages).where(eq(templateStages.id, id));
    await renumber(tx, draft);
  });
}

export async function moveTemplateStage(db: DB, actor: Actor, id: number, dir: "up" | "down") {
  admin(actor);
  const rows = await load(db);
  const i = rows.findIndex((r) => r.id === id);
  need(i >= 0, "Stage not found");
  const j = dir === "up" ? i - 1 : i + 1;
  if (j < 0 || j >= rows.length) return;
  [rows[i], rows[j]] = [rows[j], rows[i]];
  await renumber(db, rows);
}

export async function setTemplateStageLinks(
  db: DB,
  actor: Actor,
  id: number,
  patch: { dependsOn: string[]; track: string; isGate: boolean; gateRoles: string[] },
) {
  admin(actor);
  const rows = await load(db);
  const target = rows.find((r) => r.id === id);
  need(!!target, "Stage not found");
  need(TRACKS.includes(patch.track), "Unknown track");
  need(patch.gateRoles.every((r) => (ROLES as readonly string[]).includes(r)), "Unknown role");
  const keys = new Set(rows.map((r) => r.key));
  need(patch.dependsOn.every((k) => keys.has(k) && k !== target!.key), "Invalid dependency");
  const isGate = target!.isAcceptance ? false : patch.isGate;
  need(!isGate || patch.gateRoles.length > 0, "Choose who can approve a sign-off stage");
  const draft = rows.map((r) => (r.id === id ? { ...r, dependsOn: patch.dependsOn } : r));
  const err = checkTemplate(draft);
  if (err) throw new AppError(err);
  await db.update(templateStages).set({ dependsOn: patch.dependsOn, track: patch.track, isGate, gateRoles: isGate ? patch.gateRoles : [] }).where(eq(templateStages.id, id));
}
