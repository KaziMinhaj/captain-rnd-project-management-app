import { describe, it, expect } from "vitest";
import { DEFAULT_STAGES } from "./default-template";
import {
  addDays,
  validateTemplate,
  readyStageKeys,
  backSchedule,
  remainingCriticalDays,
  riskLevel,
  roundsExceeded,
  flowProblems,
  type WStage,
} from "./workflow";

const s = (key: string, dependsOn: string[], status: WStage["status"] = "not_started", stdDays = 1): WStage => ({
  key,
  dependsOn,
  status,
  stdDays,
});

describe("addDays", () => {
  it("handles month boundaries in UTC", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });
});

describe("validateTemplate", () => {
  it("default flowchart template is valid", () => {
    expect(validateTemplate(DEFAULT_STAGES)).toEqual([]);
  });
  it("reports unknown dependency, duplicate key and cycle", () => {
    expect(validateTemplate([s("a", ["zzz"])]).join()).toMatch(/unknown/i);
    expect(validateTemplate([s("a", []), s("a", [])]).join()).toMatch(/duplicate/i);
    expect(validateTemplate([s("a", ["b"]), s("b", ["a"])]).join()).toMatch(/cycle/i);
  });
});

describe("readyStageKeys", () => {
  it("only stages with every dependency complete are ready", () => {
    const stages = [s("a", [], "done"), s("b", [], "in_progress"), s("c", ["a", "b"]), s("d", ["a"])];
    expect(readyStageKeys(stages)).toEqual(["d"]);
  });
  it("skipped and approved count as complete (merge waits for both tracks)", () => {
    const stages = [s("a", [], "skipped"), s("b", [], "approved"), s("m", ["a", "b"])];
    expect(readyStageKeys(stages)).toEqual(["m"]);
    expect(readyStageKeys([s("a", [], "done"), s("b", [], "not_started"), s("m", ["a", "b"])])).toEqual(["b"]);
  });
});

describe("backSchedule", () => {
  it("chain: deadlines walk back from handover by stdDays", () => {
    const d = backSchedule([s("a", [], "not_started", 2), s("b", ["a"], "not_started", 3), s("c", ["b"], "not_started", 1)], "2026-12-31");
    expect(d.deadlines).toEqual({ c: "2026-12-31", b: "2026-12-30", a: "2026-12-27" });
    expect(d.startBy).toBe("2026-12-25");
  });
  it("parallel branches: a stage feeding two others uses the tighter one", () => {
    const d = backSchedule(
      [s("a", [], "not_started", 1), s("x", ["a"], "not_started", 5), s("y", ["a"], "not_started", 1), s("end", ["x", "y"], "not_started", 1)],
      "2026-12-31",
    );
    expect(d.deadlines.end).toBe("2026-12-31");
    expect(d.deadlines.a).toBe("2026-12-25"); // via x: 31-1-5 = 25
  });
  it("skipped stages take no time", () => {
    const d = backSchedule([s("a", [], "not_started", 2), s("b", ["a"], "skipped", 10), s("c", ["b"], "not_started", 1)], "2026-12-31");
    expect(d.deadlines.a).toBe("2026-12-30");
  });
  it("default template back-schedules without error", () => {
    const d = backSchedule(DEFAULT_STAGES.map((x) => ({ ...x, status: "not_started" as const })), "2027-06-30");
    expect(d.deadlines.handover).toBe("2027-06-30");
    expect(d.startBy < "2027-06-30").toBe(true);
  });
});

describe("remainingCriticalDays / riskLevel", () => {
  it("longest incomplete path, ignoring complete and skipped stages", () => {
    const stages = [
      s("a", [], "done", 9),
      s("b", ["a"], "not_started", 3),
      s("c", ["a"], "not_started", 5),
      s("d", ["b", "c"], "skipped", 7),
      s("e", ["d"], "not_started", 2),
    ];
    expect(remainingCriticalDays(stages)).toBe(7); // c(5) + e(2)
  });
  it("overdue beats at-risk beats ok", () => {
    expect(riskLevel({ today: "2026-12-20", deadline: "2026-12-19", remainingDays: 1, completed: false })).toBe("overdue");
    expect(riskLevel({ today: "2026-12-20", deadline: "2026-12-25", remainingDays: 6, completed: false })).toBe("at_risk");
    expect(riskLevel({ today: "2026-12-20", deadline: "2026-12-25", remainingDays: 5, completed: false })).toBe("ok");
    expect(riskLevel({ today: "2026-12-20", deadline: "2026-12-19", remainingDays: 0, completed: true })).toBe("ok");
  });
});

describe("roundsExceeded", () => {
  it("flags when round number passes the limit; null limit never flags", () => {
    expect(roundsExceeded(3, 3)).toBe(false);
    expect(roundsExceeded(4, 3)).toBe(true);
    expect(roundsExceeded(9, null)).toBe(false);
  });
});

describe("flowProblems", () => {
  const r = (key: string, dependsOn: string[], isAcceptance = false) => ({ key, name: key.toUpperCase(), dependsOn, isAcceptance });

  it("accepts the default flow", () => {
    expect(flowProblems(DEFAULT_STAGES.map((d) => ({ ...d, isAcceptance: !!d.isAcceptance })))).toEqual([]);
  });

  it("lists every box that does not lead to the handover", () => {
    const p = flowProblems([r("a", []), r("b", ["a"]), r("c", []), r("h", ["b"], true)]);
    expect(p.map((x) => x.keys)).toEqual([["c"]]);
    expect(p[0].message).toMatch(/"C" must lead to the handover/);
  });

  it("needs exactly one handover", () => {
    expect(flowProblems([r("a", [])])[0].message).toMatch(/exactly one/);
    expect(flowProblems([r("a", []), r("h1", ["a"], true), r("h2", ["a"], true)])[0].keys).toEqual(["h1", "h2"]);
  });

  it("reports loops", () => {
    expect(flowProblems([r("a", ["b"]), r("b", ["a"]), r("h", ["b"], true)])[0].message).toMatch(/cycle/);
  });
});
