import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getAuth } from "@/lib/auth";
import { getDb, schema } from "@/db";
import { ready } from "./bootstrap";
import type { Actor, Role } from "@/lib/permissions";

export interface CurrentUser extends Actor {
  name: string;
  email: string;
}

/** Role and section always come from our own table (never trusted from a token). */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  await ready();
  const auth = await getAuth();
  const s = await auth.api.getSession({ headers: await headers() });
  if (!s) return null;
  const db = await getDb();
  const [u] = await db.select().from(schema.user).where(eq(schema.user.id, s.user.id));
  if (!u || !u.active) return null;
  return { id: u.id, role: u.role as Role, sectionId: u.sectionId, name: u.name, email: u.email };
}

export async function requireUser(): Promise<CurrentUser> {
  const u = await getCurrentUser();
  if (!u) redirect("/login");
  return u;
}
