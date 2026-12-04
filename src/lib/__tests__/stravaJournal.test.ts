import { describe, expect, it } from "vitest";
import { mergeWorkoutDetail, mergeWorkoutStatus } from "../../../supabase/functions/_shared/stravaJournal";

const run = { name: "Sortie matin", sport_type: "Run", duration_seconds: 1800, distance_m: 5200 };
describe("strava journal merge", () => {
  it("keeps manual text and is idempotent across re-syncs", () => {
    const once = mergeWorkoutDetail("Pompes 3x15", [run]);
    const twice = mergeWorkoutDetail(once, [run]);
    expect(twice).toBe(once);
    expect(once.startsWith("Pompes 3x15\n🏃 Strava")).toBe(true);
    expect(once).toContain("30 min");
    expect(once).toContain("5,2 km");
  });
  it("never downgrades a manual done; short activity on empty day is light", () => {
    expect(mergeWorkoutStatus("done", [{ ...run, duration_seconds: 300 }])).toBe("done");
    expect(mergeWorkoutStatus("none", [{ ...run, duration_seconds: 300 }])).toBe("light");
    expect(mergeWorkoutStatus(null, [run])).toBe("done");
  });
  it("no activities leaves manual content untouched", () => {
    expect(mergeWorkoutDetail("Yoga", [])).toBe("Yoga");
    expect(mergeWorkoutStatus("light", [])).toBe("light");
  });
});
