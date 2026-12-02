import { describe, it, expect } from "vitest";
import { effectiveStatus, hasAccess, ACTIVE_GRACE_DAYS } from "../subscriptionState";

const NOW = new Date("2026-11-27T12:00:00Z");
const day = (n: number) => new Date(NOW.getTime() + n * 86_400_000).toISOString();

describe("effectiveStatus (client B9: 'active, renewal 25 Oct' seen on 27 Nov)", () => {
  it("the client's exact row is expired, not an active subscription with a past 'next renewal'", () => {
    const s = effectiveStatus({ status: "active", current_period_end: "2026-10-25T19:17:06+00:00" }, NOW);
    expect(s).toBe("expired");
    expect(hasAccess(s)).toBe(false);
  });
  it("active with a future end is fine", () => {
    expect(effectiveStatus({ status: "active", current_period_end: day(12) }, NOW)).toBe("active");
    expect(hasAccess("active")).toBe(true);
  });
  it("just past the end (webhook lag) keeps access as 'renewing', then expires after the grace window", () => {
    expect(effectiveStatus({ status: "active", current_period_end: day(-1) }, NOW)).toBe("renewing");
    expect(hasAccess("renewing")).toBe(true);
    expect(effectiveStatus({ status: "active", current_period_end: day(-ACTIVE_GRACE_DAYS - 0.1) }, NOW)).toBe("expired");
  });
  it("trial: running vs expired", () => {
    expect(effectiveStatus({ status: "trialing", current_period_end: day(3) }, NOW)).toBe("trialing");
    expect(effectiveStatus({ status: "trialing", current_period_end: day(-0.01) }, NOW)).toBe("trial_expired");
    expect(hasAccess("trial_expired")).toBe(false);
  });
  it("other statuses pass through and never grant access; no row = no access", () => {
    for (const st of ["past_due", "canceled", "incomplete"] as const) {
      expect(effectiveStatus({ status: st, current_period_end: day(5) }, NOW)).toBe(st);
      expect(hasAccess(st)).toBe(false);
    }
    expect(effectiveStatus(null, NOW)).toBeNull();
    expect(hasAccess(null)).toBe(false);
  });
});
