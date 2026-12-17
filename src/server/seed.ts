import type { DB } from "@/db";
import { schema } from "@/db";
import { DEFAULT_SECTIONS, DEFAULT_STAGES } from "@/lib/default-template";

/** Idempotent: only fills tables that are empty, never overwrites admin edits. */
export async function seedReference(db: DB) {
  const secs = await db.select().from(schema.sections).limit(1);
  if (secs.length === 0) await db.insert(schema.sections).values(DEFAULT_SECTIONS.map((name) => ({ name })));

  const fl = await db.select().from(schema.flows).limit(1);
  if (fl.length === 0) {
    const [flow] = await db.insert(schema.flows).values({ name: "Standard book flow", description: "The original R&D working flow", isDefault: true }).returning();
    await db.insert(schema.templateStages).values(
      DEFAULT_STAGES.map((s, i) => ({
        flowId: flow.id,
        key: s.key,
        name: s.name,
        track: s.track,
        position: i,
        dependsOn: s.dependsOn,
        stdDays: s.stdDays,
        isGate: s.isGate ?? false,
        gateRoles: s.gateRoles ?? [],
        repeatable: s.repeatable ?? false,
        maxRounds: s.maxRounds ?? null,
        skippable: s.skippable ?? false,
        isAcceptance: s.isAcceptance ?? false,
      })),
    );
  }
  await db.insert(schema.settings).values({ key: "stuck_days", value: "7" }).onConflictDoNothing();
}
