import { describe, it, expect } from "vitest";
import { planToTasks } from "../weeklyPlanTasks";
import { briefWeekOffset } from "../dateUtils";

const WEEK = "2026-11-30";

describe("planToTasks (accepted plan -> real tasks)", () => {
  it("big task + 3 medium tasks per day, due on that day; small tasks stay in the plan", () => {
    const rows = planToTasks(
      [
        { date: "2026-11-30", tache_1: "Appeler 5 prospects", taches_3: ["Relancer devis", "Préparer offre", "Mettre à jour CRM"] },
        { date: "2026-12-02", tache_1: "Atelier client", taches_3: ["A"] },
      ],
      WEEK
    );
    expect(rows).toHaveLength(6);
    expect(rows[0]).toEqual({ title: "Appeler 5 prospects", due_date: "2026-11-30", priority: "big" });
    expect(rows.filter((r) => r.priority === "medium")).toHaveLength(4);
    expect(rows.find((r) => r.title === "Atelier client")?.due_date).toBe("2026-12-02");
  });
  it("ignores dates outside the week unless a full 7-day plan allows positional fallback", () => {
    expect(planToTasks([{ date: "2025-01-01", tache_1: "x" }], WEEK)).toEqual([]);
    const seven = Array.from({ length: 7 }, (_, i) => ({ date: `bad${i}`, tache_1: `t${i}` }));
    const rows = planToTasks(seven, WEEK);
    expect(rows.map((r) => r.due_date)).toEqual(["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
  });
  it("dedupes, trims, caps length and skips empty titles", () => {
    const rows = planToTasks([{ date: "2026-12-01", tache_1: "  Faire   X ", taches_3: ["faire x", "", "y".repeat(300)] }], WEEK);
    expect(rows.map((r) => r.title.length > 100 ? "long" : r.title)).toEqual(["Faire X", "long"]);
    expect(rows[1].title.length).toBe(140);
  });
});

describe("briefWeekOffset mirrors the server rule", () => {
  it.each([
    ["2026-11-27T12:00:00", 1], // Fri
    ["2026-11-28T12:00:00", 1], // Sat
    ["2026-11-29T12:00:00", 1], // Sun
    ["2026-11-30T12:00:00", 0], // Mon
    ["2026-12-03T12:00:00", 0], // Thu
  ])("%s -> %i", (iso, expected) => {
    expect(briefWeekOffset(new Date(iso))).toBe(expected);
  });
});
