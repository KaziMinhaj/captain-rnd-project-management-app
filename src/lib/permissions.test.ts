import { describe, it, expect } from "vitest";
import {
  canViewProject,
  canCreateProject,
  canAssign,
  canChangeDeadline,
  canUpdateStage,
  canSkipStage,
  canApproveGate,
  canManageSettings,
  canDecideHandover,
  type Actor,
  type ProjectCtx,
  type StageCtx,
} from "./permissions";

const bangla = 1;
const english = 2;
const actor = (role: Actor["role"], sectionId: number | null = bangla, id = "u1"): Actor => ({ id, role, sectionId });
const project = (over: Partial<ProjectCtx> = {}): ProjectCtx => ({ sectionId: bangla, status: "active", ...over });
const stage = (over: Partial<StageCtx> = {}): StageCtx => ({
  assigneeId: null,
  skippable: false,
  isGate: false,
  gateRoles: [],
  ...over,
});

describe("canViewProject", () => {
  it("admin and in-charge see everything", () => {
    expect(canViewProject(actor("admin", null), project({ sectionId: english }))).toBe(true);
    expect(canViewProject(actor("rnd_incharge", null), project({ sectionId: english }))).toBe(true);
  });
  it("section head and executives see only their own section", () => {
    for (const r of ["section_head", "senior_executive", "executive"] as const) {
      expect(canViewProject(actor(r), project())).toBe(true);
      expect(canViewProject(actor(r), project({ sectionId: english }))).toBe(false);
    }
  });
  it("production manager sees only handed-over projects", () => {
    expect(canViewProject(actor("production_manager", null), project({ status: "active" }))).toBe(false);
    expect(canViewProject(actor("production_manager", null), project({ status: "awaiting_acceptance" }))).toBe(true);
    expect(canViewProject(actor("production_manager", null), project({ status: "completed" }))).toBe(true);
  });
});

describe("create / assign / deadlines", () => {
  it("executives cannot create, assign or change deadlines", () => {
    for (const r of ["senior_executive", "executive", "production_manager"] as const) {
      expect(canCreateProject(actor(r))).toBe(false);
      expect(canAssign(actor(r), project())).toBe(false);
      expect(canChangeDeadline(actor(r), project())).toBe(false);
    }
  });
  it("section head only inside own section", () => {
    expect(canAssign(actor("section_head"), project())).toBe(true);
    expect(canAssign(actor("section_head"), project({ sectionId: english }))).toBe(false);
    expect(canChangeDeadline(actor("section_head"), project({ sectionId: english }))).toBe(false);
  });
  it("in-charge and admin can do all", () => {
    for (const r of ["admin", "rnd_incharge"] as const) {
      expect(canCreateProject(actor(r, null))).toBe(true);
      expect(canAssign(actor(r, null), project({ sectionId: english }))).toBe(true);
      expect(canChangeDeadline(actor(r, null), project({ sectionId: english }))).toBe(true);
    }
  });
  it("nobody can edit a completed project", () => {
    expect(canAssign(actor("admin", null), project({ status: "completed" }))).toBe(false);
    expect(canChangeDeadline(actor("rnd_incharge", null), project({ status: "completed" }))).toBe(false);
  });
});

describe("canUpdateStage", () => {
  it("assignee can update own stage, others in section cannot", () => {
    expect(canUpdateStage(actor("executive", bangla, "me"), project(), stage({ assigneeId: "me" }))).toBe(true);
    expect(canUpdateStage(actor("executive", bangla, "me"), project(), stage({ assigneeId: "other" }))).toBe(false);
    expect(canUpdateStage(actor("executive", bangla, "me"), project(), stage({ assigneeId: null }))).toBe(false);
  });
  it("assignee from another section is still denied (cannot see the project)", () => {
    expect(canUpdateStage(actor("executive", english, "me"), project(), stage({ assigneeId: "me" }))).toBe(false);
  });
  it("section head updates any stage in own section only", () => {
    expect(canUpdateStage(actor("section_head"), project(), stage())).toBe(true);
    expect(canUpdateStage(actor("section_head"), project({ sectionId: english }), stage())).toBe(false);
  });
  it("production manager can never update stages", () => {
    expect(canUpdateStage(actor("production_manager", null), project({ status: "awaiting_acceptance" }), stage())).toBe(false);
  });
});

describe("canSkipStage", () => {
  it("requires the skippable flag even for admin", () => {
    expect(canSkipStage(actor("admin", null), project(), stage({ skippable: false }))).toBe(false);
    expect(canSkipStage(actor("admin", null), project(), stage({ skippable: true }))).toBe(true);
  });
  it("only admin and in-charge may skip", () => {
    expect(canSkipStage(actor("rnd_incharge", null), project(), stage({ skippable: true }))).toBe(true);
    for (const r of ["section_head", "senior_executive", "executive", "production_manager"] as const) {
      expect(canSkipStage(actor(r), project(), stage({ skippable: true }))).toBe(false);
    }
  });
});

describe("canApproveGate", () => {
  const gate = stage({ isGate: true, gateRoles: ["section_head", "rnd_incharge"] });
  it("listed roles can approve", () => {
    expect(canApproveGate(actor("section_head"), project(), gate)).toBe(true);
    expect(canApproveGate(actor("rnd_incharge", null), project(), gate)).toBe(true);
  });
  it("unlisted roles cannot; section head only in own section", () => {
    expect(canApproveGate(actor("executive"), project(), gate)).toBe(false);
    expect(canApproveGate(actor("section_head"), project({ sectionId: english }), gate)).toBe(false);
  });
  it("non-gate stage cannot be approved", () => {
    expect(canApproveGate(actor("admin", null), project(), stage())).toBe(false);
  });
});

describe("settings and handover", () => {
  it("only admin manages settings", () => {
    expect(canManageSettings(actor("admin", null))).toBe(true);
    for (const r of ["rnd_incharge", "section_head", "senior_executive", "executive", "production_manager"] as const) {
      expect(canManageSettings(actor(r))).toBe(false);
    }
  });
  it("only production manager decides handover, only while awaiting", () => {
    expect(canDecideHandover(actor("production_manager", null), project({ status: "awaiting_acceptance" }))).toBe(true);
    expect(canDecideHandover(actor("production_manager", null), project({ status: "active" }))).toBe(false);
    expect(canDecideHandover(actor("production_manager", null), project({ status: "completed" }))).toBe(false);
    expect(canDecideHandover(actor("admin", null), project({ status: "awaiting_acceptance" }))).toBe(false);
  });
});
