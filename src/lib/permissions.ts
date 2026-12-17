/**
 * Single source of truth for who may do what. Every server action must call
 * these before touching the database. Pure functions: no DB, easy to test.
 */

export const ROLES = [
  "admin",
  "rnd_incharge",
  "section_head",
  "senior_executive",
  "executive",
  "production_manager",
] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  admin: "Admin",
  rnd_incharge: "R&D In-charge",
  section_head: "Section Head",
  senior_executive: "Senior Executive",
  executive: "Executive",
  production_manager: "Production Manager",
};

export type ProjectStatus = "active" | "awaiting_acceptance" | "completed";

export interface Actor {
  id: string;
  role: Role;
  sectionId: number | null;
}
export interface ProjectCtx {
  sectionId: number | null;
  status: ProjectStatus;
}
export interface StageCtx {
  assigneeId: string | null;
  skippable: boolean;
  isGate: boolean;
  gateRoles: Role[];
}

const isGlobal = (a: Actor) => a.role === "admin" || a.role === "rnd_incharge";
const sameSection = (a: Actor, p: ProjectCtx) => a.sectionId !== null && a.sectionId === p.sectionId;
const isOpen = (p: ProjectCtx) => p.status !== "completed";

export function canViewProject(a: Actor, p: ProjectCtx): boolean {
  if (isGlobal(a)) return true;
  if (a.role === "production_manager") return p.status === "awaiting_acceptance" || p.status === "completed";
  return sameSection(a, p);
}

export function canCreateProject(a: Actor): boolean {
  return a.role === "admin" || a.role === "rnd_incharge" || a.role === "section_head";
}

/** Assign people / reassign stages. */
export function canAssign(a: Actor, p: ProjectCtx): boolean {
  if (!isOpen(p)) return false;
  return isGlobal(a) || (a.role === "section_head" && sameSection(a, p));
}

export function canChangeDeadline(a: Actor, p: ProjectCtx): boolean {
  return canAssign(a, p);
}

export function canUpdateStage(a: Actor, p: ProjectCtx, s: StageCtx): boolean {
  if (!isOpen(p) || a.role === "production_manager") return false;
  if (isGlobal(a)) return true;
  if (!sameSection(a, p)) return false;
  if (a.role === "section_head") return true;
  return s.assigneeId !== null && s.assigneeId === a.id;
}

/** Skipping needs BOTH a privileged role and the admin-controlled skippable flag. */
export function canSkipStage(a: Actor, p: ProjectCtx, s: StageCtx): boolean {
  if (!isOpen(p)) return false;
  return isGlobal(a) && s.skippable;
}

export function canApproveGate(a: Actor, p: ProjectCtx, s: StageCtx): boolean {
  if (!s.isGate || !isOpen(p)) return false;
  if (a.role === "admin") return true;
  if (!s.gateRoles.includes(a.role)) return false;
  if (a.role === "section_head") return sameSection(a, p);
  return true;
}

export function canManageSettings(a: Actor): boolean {
  return a.role === "admin";
}

/** Only the Production Manager can accept/reject, and only while awaiting. */
export function canDecideHandover(a: Actor, p: ProjectCtx): boolean {
  return a.role === "production_manager" && p.status === "awaiting_acceptance";
}
