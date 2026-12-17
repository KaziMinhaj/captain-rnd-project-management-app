import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import type { DB } from "@/db";
import { schema } from "@/db";
import { ROLES, type Actor, type Role } from "@/lib/permissions";
import { AppError } from "./services";

export interface NewUser {
  name: string;
  email: string;
  password: string;
  role: Role;
  sectionId: number | null;
}

const needsSection: Role[] = ["section_head", "senior_executive", "executive"];

export async function createUserAccount(db: DB, actor: Actor | "system", input: NewUser) {
  if (actor !== "system" && actor.role !== "admin") throw new AppError("Admin only");
  const email = input.email.trim().toLowerCase();
  if (!input.name.trim()) throw new AppError("Name is required");
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new AppError("A valid email is required");
  if (input.password.length < 8) throw new AppError("Password must be at least 8 characters");
  if (!ROLES.includes(input.role)) throw new AppError("Unknown role");
  if (needsSection.includes(input.role) && !input.sectionId) throw new AppError("Choose a section for this role");
  const exists = await db.select({ id: schema.user.id }).from(schema.user).where(eq(schema.user.email, email));
  if (exists.length) throw new AppError("A user with this email already exists");

  const id = randomUUID();
  const hash = await hashPassword(input.password);
  await db.transaction(async (t) => {
    const tx = t as unknown as DB;
    await tx.insert(schema.user).values({
      id,
      name: input.name.trim(),
      email,
      role: input.role,
      sectionId: needsSection.includes(input.role) ? input.sectionId : null,
      emailVerified: true,
    });
    await tx.insert(schema.account).values({ id: randomUUID(), accountId: id, providerId: "credential", userId: id, password: hash });
  });
  return id;
}

export async function updateUserAccount(
  db: DB,
  actor: Actor,
  userId: string,
  patch: { name?: string; role?: Role; sectionId?: number | null; active?: boolean; password?: string },
) {
  if (actor.role !== "admin") throw new AppError("Admin only");
  const [u] = await db.select().from(schema.user).where(eq(schema.user.id, userId));
  if (!u) throw new AppError("User not found");
  if (userId === actor.id && (patch.active === false || (patch.role && patch.role !== "admin"))) {
    throw new AppError("You cannot deactivate or demote your own account");
  }
  const role = patch.role ?? (u.role as Role);
  const sectionId = patch.sectionId === undefined ? u.sectionId : patch.sectionId;
  if (needsSection.includes(role) && !sectionId) throw new AppError("Choose a section for this role");
  await db
    .update(schema.user)
    .set({
      name: patch.name?.trim() || u.name,
      role,
      sectionId: needsSection.includes(role) ? sectionId : null,
      active: patch.active ?? u.active,
      updatedAt: new Date(),
    })
    .where(eq(schema.user.id, userId));
  if (patch.password) {
    if (patch.password.length < 8) throw new AppError("Password must be at least 8 characters");
    await db.update(schema.account).set({ password: await hashPassword(patch.password) }).where(eq(schema.account.userId, userId));
  }
  if (patch.active === false) await db.delete(schema.session).where(eq(schema.session.userId, userId));
}
