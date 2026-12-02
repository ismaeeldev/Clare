import { describe, it, expect } from "vitest";
import { workoutStatusToSport, sportGoalDays, sportRatioLabel } from "../sport";
import { calculerCoherence } from "../calculerCoherence";

describe("sport helpers (client C5: Home 3/7 vs Bilan 0/7 'objectif ?')", () => {
  it("maps journal workout status the same way everywhere", () => {
    expect(workoutStatusToSport("done")).toBe("oui");
    expect(workoutStatusToSport("light")).toBe("léger");
    expect(workoutStatusToSport("none")).toBe("non");
    expect(workoutStatusToSport(null)).toBe("non");
  });
  it("goal = number of days in the profile", () => {
    expect(sportGoalDays("lundi, jeudi")).toBe(2);
    expect(sportGoalDays("lundi,mercredi,vendredi")).toBe(3);
    expect(sportGoalDays("")).toBe(0);
    expect(sportGoalDays(undefined)).toBe(0);
  });
  it("one ratio format on every screen", () => {
    expect(sportRatioLabel(2, 3)).toBe("2/3");
    expect(sportRatioLabel(1, 0)).toBe("1/7");
  });
  it("the Bilan's coherence now counts mapped sessions and shows a clean projects line", () => {
    const journal = ["done", "done", "light", "none", "none", "none", "none"].map((w, i) => ({ date: `2026-11-${20 - i}`, sport: workoutStatusToSport(w), energie: 3, humeur: 3 }));
    const r = calculerCoherence({ prenom: "A", sport: "lundi, jeudi" }, journal, { revenus: 0, depenses: 0 }, []);
    const sport = r.axes.find((a) => a.nom === "Sport")!;
    expect(sport.score).toBe(100); // 2 done of a goal of 2
    expect(sport.detail).toBe("2/2 séances visées");
    expect(r.axes.find((a) => a.nom === "Projets")!.detail).toBe("Aucun projet suivi pour l'instant");
    expect(JSON.stringify(r)).not.toContain("?");
  });
});
