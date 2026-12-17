/** Pure workflow logic: stage unlocking, back-scheduling, risk. Dates are ISO yyyy-mm-dd (UTC). */

export type StageStatus = "not_started" | "in_progress" | "blocked" | "done" | "approved" | "skipped";

export interface WStage {
  key: string;
  dependsOn: string[];
  status: StageStatus;
  stdDays: number;
}

export const isComplete = (s: StageStatus) => s === "done" || s === "approved" || s === "skipped";

const DAY = 86_400_000;
const toMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const toIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function addDays(iso: string, n: number): string {
  return toIso(toMs(iso) + n * DAY);
}
export function diffDays(fromIso: string, toIsoStr: string): number {
  return Math.round((toMs(toIsoStr) - toMs(fromIso)) / DAY);
}

/** Returns human-readable problems; empty array means valid. */
export function validateTemplate(stages: Pick<WStage, "key" | "dependsOn">[]): string[] {
  const errors: string[] = [];
  const keys = new Set<string>();
  for (const s of stages) {
    if (keys.has(s.key)) errors.push(`Duplicate stage key: ${s.key}`);
    keys.add(s.key);
  }
  for (const s of stages) {
    for (const d of s.dependsOn) if (!keys.has(d)) errors.push(`Stage ${s.key} has unknown dependency ${d}`);
  }
  if (errors.length === 0 && topoOrder(stages) === null) errors.push("Template contains a dependency cycle");
  return errors;
}

export interface FlowRow {
  key: string;
  name: string;
  dependsOn: string[];
  isAcceptance: boolean;
}
export interface FlowProblem {
  message: string;
  /** Stages the problem is about (empty for whole-flow problems). */
  keys: string[];
}

/** Every structural problem in a flow; empty means it can be saved. */
export function flowProblems(rows: FlowRow[]): FlowProblem[] {
  const errs = validateTemplate(rows);
  if (errs.length) return errs.map((message) => ({ message, keys: [] }));
  const acc = rows.filter((r) => r.isAcceptance);
  if (acc.length !== 1) return [{ message: "There must be exactly one Production handover stage", keys: acc.map((r) => r.key) }];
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
  return rows
    .filter((r) => !r.isAcceptance && !reach.has(r.key))
    .map((r) => ({ message: `"${r.name}" must lead to the handover stage (something after it has to depend on it)`, keys: [r.key] }));
}

/** Kahn's algorithm. Returns null on a cycle. */
function topoOrder(stages: Pick<WStage, "key" | "dependsOn">[]): string[] | null {
  const indeg = new Map(stages.map((s) => [s.key, s.dependsOn.length]));
  const dependents = new Map<string, string[]>();
  for (const s of stages) for (const d of s.dependsOn) dependents.set(d, [...(dependents.get(d) ?? []), s.key]);
  const queue = stages.filter((s) => s.dependsOn.length === 0).map((s) => s.key);
  const out: string[] = [];
  while (queue.length) {
    const k = queue.shift()!;
    out.push(k);
    for (const n of dependents.get(k) ?? []) {
      indeg.set(n, indeg.get(n)! - 1);
      if (indeg.get(n) === 0) queue.push(n);
    }
  }
  return out.length === stages.length ? out : null;
}

/** Not-started stages whose dependencies are all complete (done / approved / skipped). */
export function readyStageKeys(stages: WStage[]): string[] {
  const byKey = new Map(stages.map((s) => [s.key, s]));
  return stages
    .filter((s) => s.status === "not_started" && s.dependsOn.every((d) => isComplete(byKey.get(d)!.status)))
    .map((s) => s.key);
}

const effDays = (s: WStage) => (s.status === "skipped" ? 0 : s.stdDays);

/**
 * Latest allowed finish date per stage so the project still hands over on time.
 * Stages nobody depends on finish on the handover date. Skipped stages take 0 days.
 * `startBy` is the latest date the earliest stage may start.
 */
export function backSchedule(stages: WStage[], handover: string): { deadlines: Record<string, string>; startBy: string } {
  const order = topoOrder(stages);
  if (!order) throw new Error("Template contains a dependency cycle");
  const byKey = new Map(stages.map((s) => [s.key, s]));
  const dependents = new Map<string, string[]>();
  for (const s of stages) for (const d of s.dependsOn) dependents.set(d, [...(dependents.get(d) ?? []), s.key]);

  const deadlines: Record<string, string> = {};
  for (const key of [...order].reverse()) {
    const deps = dependents.get(key) ?? [];
    if (deps.length === 0) {
      deadlines[key] = handover;
    } else {
      // The stage must finish before the earliest dependent has to start.
      deadlines[key] = deps
        .map((d) => addDays(deadlines[d], -effDays(byKey.get(d)!)))
        .reduce((a, b) => (a < b ? a : b));
    }
  }
  const sources = stages.filter((s) => s.dependsOn.length === 0);
  const startBy = sources
    .map((s) => addDays(deadlines[s.key], -effDays(s)))
    .reduce((a, b) => (a < b ? a : b));
  return { deadlines, startBy };
}

/** Longest chain of standard days across stages not yet complete. */
export function remainingCriticalDays(stages: WStage[]): number {
  const order = topoOrder(stages);
  if (!order) throw new Error("Template contains a dependency cycle");
  const byKey = new Map(stages.map((s) => [s.key, s]));
  const longest: Record<string, number> = {};
  let best = 0;
  for (const key of order) {
    const s = byKey.get(key)!;
    const own = isComplete(s.status) ? 0 : s.stdDays;
    const before = Math.max(0, ...s.dependsOn.map((d) => longest[d]));
    longest[key] = before + own;
    best = Math.max(best, longest[key]);
  }
  return best;
}

export type Risk = "ok" | "at_risk" | "overdue";

export function riskLevel(p: { today: string; deadline: string; remainingDays: number; completed: boolean }): Risk {
  if (p.completed) return "ok";
  if (p.today > p.deadline) return "overdue";
  return p.remainingDays > diffDays(p.today, p.deadline) ? "at_risk" : "ok";
}

export function roundsExceeded(round: number, maxRounds: number | null): boolean {
  return maxRounds !== null && round > maxRounds;
}
