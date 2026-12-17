import { getDb, schema } from "@/db";
import { seedReference } from "./seed";
import { createUserAccount } from "./users";

const g = globalThis as unknown as { __ready?: Promise<void> };

/** One-time setup per server process: reference data + first admin (from env). */
export function ready(): Promise<void> {
  g.__ready ??= (async () => {
    const db = await getDb();
    await seedReference(db);
    const email = process.env.ADMIN_EMAIL;
    const password = process.env.ADMIN_PASSWORD;
    if (email && password) {
      const anyone = await db.select({ id: schema.user.id }).from(schema.user).limit(1);
      if (anyone.length === 0) {
        await createUserAccount(db, "system", { name: process.env.ADMIN_NAME || "Administrator", email, password, role: "admin", sectionId: null });
      }
    }
  })().catch((e) => {
    g.__ready = undefined;
    throw e;
  });
  return g.__ready;
}
