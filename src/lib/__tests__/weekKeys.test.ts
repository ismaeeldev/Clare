import { describe, it, expect, afterEach, vi } from "vitest";
import { addDaysToKey, weekStartKeyFor, todayParisKey } from "../../../supabase/functions/_shared/weekDates";

afterEach(() => vi.useRealTimers());

describe("server week keys (Paris calendar dates, never UTC-shifted)", () => {
  it("addDaysToKey is calendar arithmetic across month/DST boundaries", () => {
    expect(addDaysToKey("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDaysToKey("2026-03-28", 2)).toBe("2026-03-30"); // spring DST switch Paris
    expect(addDaysToKey("2026-10-25", -1)).toBe("2026-10-24");
  });

  it.each([
    ["2026-11-27T09:30:00Z", "2026-11-23"], // Friday  -> Monday 23 (the client's test day)
    ["2026-11-29T12:00:00Z", "2026-11-23"], // Sunday  -> still Monday 23
    ["2026-11-30T00:30:00Z", "2026-11-30"], // Monday 01:30 Paris, UTC still Monday
    ["2026-11-29T23:30:00Z", "2026-11-30"], // Monday 00:30 Paris, UTC still Sunday
    ["2026-12-01T10:00:00Z", "2026-11-30"], // Tuesday -> Monday 30
  ])("week start for %s is %s (always a Monday)", (iso, expected) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(iso));
    expect(weekStartKeyFor(0)).toBe(expected);
    expect(new Date(`${expected}T00:00:00Z`).getUTCDay()).toBe(1);
  });

  it("offset 1 is the following Monday and today key is Paris date", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-29T23:30:00Z")); // Monday 30 Nov 00:30 in Paris
    expect(todayParisKey()).toBe("2026-11-30");
    expect(weekStartKeyFor(1)).toBe("2026-12-07");
  });
});
