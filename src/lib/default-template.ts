import type { Role } from "./permissions";

export type Track = "common" | "text" | "design";

export interface TemplateStageDef {
  key: string;
  name: string;
  track: Track;
  dependsOn: string[];
  stdDays: number;
  isGate?: boolean;
  gateRoles?: Role[];
  repeatable?: boolean;
  maxRounds?: number;
  skippable?: boolean;
  isAcceptance?: boolean;
}

/**
 * The R&D working flowchart as the default template. Durations are
 * placeholders: Admin edits them in Settings. `skippable` defaults to true
 * only for the PMD observations (the user's example); Admin can change it.
 * NOTE: "Check by PMD" has no PMD role in the system yet, so gates list
 * section_head / rnd_incharge (admin can always approve).
 */
export const DEFAULT_STAGES: TemplateStageDef[] = [
  { key: "planning", name: "Planning & Plan", track: "common", dependsOn: [], stdDays: 3 },

  // Start of both tracks
  { key: "competitor", name: "Competitor Analysis", track: "text", dependsOn: ["planning"], stdDays: 5 },
  { key: "layout", name: "Book Layout", track: "text", dependsOn: ["planning"], stdDays: 4 },
  { key: "dummy", name: "Dummy", track: "design", dependsOn: ["planning"], stdDays: 4 },

  // Text track
  { key: "pmd_obs_1", name: "PMD Observation (plan)", track: "text", dependsOn: ["competitor", "dummy"], stdDays: 2, skippable: true },
  { key: "matter", name: "Matter Ready (Writing)", track: "text", dependsOn: ["pmd_obs_1"], stdDays: 20 },
  { key: "pmd_obs_2", name: "PMD Observation (matter)", track: "text", dependsOn: ["matter"], stdDays: 3, skippable: true, repeatable: true, maxRounds: 3 },
  { key: "editing", name: "Editing", track: "text", dependsOn: ["pmd_obs_2"], stdDays: 7, repeatable: true, maxRounds: 3 },
  { key: "compose", name: "Compose (Pre-press)", track: "text", dependsOn: ["editing"], stdDays: 7 },
  { key: "proof_1", name: "First Proofreading", track: "text", dependsOn: ["compose"], stdDays: 4, repeatable: true, maxRounds: 3 },
  { key: "corr_1", name: "First Corrections", track: "text", dependsOn: ["proof_1"], stdDays: 3, repeatable: true, maxRounds: 3 },
  { key: "proof_2", name: "Second Proofreading (km & reading)", track: "text", dependsOn: ["corr_1"], stdDays: 4, repeatable: true, maxRounds: 3 },
  { key: "corr_2", name: "Second Corrections", track: "text", dependsOn: ["proof_2"], stdDays: 3, repeatable: true, maxRounds: 3 },
  { key: "proof_final", name: "Final Proofreading (km)", track: "text", dependsOn: ["corr_2"], stdDays: 3 },
  { key: "corr_final", name: "Final Correction & Makeup", track: "text", dependsOn: ["proof_final"], stdDays: 3 },
  { key: "makeup_proof", name: "Makeup Proofreading", track: "text", dependsOn: ["corr_final"], stdDays: 2 },

  // Graphic / dummy track
  { key: "graphic", name: "Graphic Design", track: "design", dependsOn: ["layout"], stdDays: 10 },
  { key: "pmd_obs_d", name: "PMD Observation (design)", track: "design", dependsOn: ["graphic"], stdDays: 2, skippable: true },
  { key: "sh_obs", name: "Section Head Observation", track: "design", dependsOn: ["pmd_obs_d"], stdDays: 2 },
  { key: "head_obs", name: "R&D Head Observation", track: "design", dependsOn: ["sh_obs"], stdDays: 2 },
  { key: "final_proof_d", name: "Final Proof (design)", track: "design", dependsOn: ["head_obs"], stdDays: 2 },
  { key: "check_d", name: "Check by PMD, R&D Head", track: "design", dependsOn: ["final_proof_d"], stdDays: 2, isGate: true, gateRoles: ["rnd_incharge", "section_head"] },
  { key: "corr_d", name: "Final Correction (design)", track: "design", dependsOn: ["check_d"], stdDays: 3 },
  { key: "output_d", name: "Final Check & Output (design)", track: "design", dependsOn: ["corr_d"], stdDays: 2 },

  // Merge + finish
  { key: "check_by", name: "Check By (Section Head / R&D Head / PMD)", track: "common", dependsOn: ["makeup_proof", "output_d"], stdDays: 2, isGate: true, gateRoles: ["section_head", "rnd_incharge"] },
  { key: "trash_order", name: "Trashing Order (Tracing)", track: "common", dependsOn: ["check_by"], stdDays: 1 },
  { key: "trash_output", name: "Trashing Output", track: "common", dependsOn: ["trash_order"], stdDays: 3 },
  { key: "trash_check", name: "Trashing Check", track: "common", dependsOn: ["trash_output"], stdDays: 2 },
  { key: "trash_corr", name: "Trashing Corrections", track: "common", dependsOn: ["trash_check"], stdDays: 2, repeatable: true, maxRounds: 3 },
  { key: "trash_fpr", name: "Trashing Check (Trashing FPR)", track: "common", dependsOn: ["trash_corr"], stdDays: 2 },
  { key: "final_output", name: "Final Output", track: "common", dependsOn: ["trash_fpr"], stdDays: 1 },
  { key: "handover", name: "Production Departments Handover", track: "common", dependsOn: ["final_output"], stdDays: 1, isAcceptance: true },
];

export const DEFAULT_SECTIONS = [
  "Bangla Section",
  "English Section",
  "Math and Science Section",
  "General Section",
  "Computer Section",
];
