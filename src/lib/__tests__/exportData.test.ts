import { describe, it, expect, vi } from "vitest";

const calls: { table: string; select: string }[] = [];
vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { email: "a@b.fr" } } }) },
    from: (table: string) => ({
      select: (select: string) => {
        calls.push({ table, select });
        const chain: Record<string, unknown> = {};
        const result = table === "messages" ? { data: null, error: { message: "boom" } } : { data: [{ id: 1, user_id: "u1", table }], error: null };
        Object.assign(chain, { eq: () => chain, limit: () => chain, order: () => chain, then: (res: (v: unknown) => unknown) => res(result) });
        return chain;
      },
    }),
  },
}));
import { buildFullExport } from "../exportData";

describe("full data export (privacy policy promises ALL data)", () => {
  it("covers every personal-data table, not just journal and finances", async () => {
    calls.length = 0;
    const out = await buildFullExport("u1", "a@b.fr");
    for (const t of ["profiles", "journal_entries", "finance_entries", "tasks", "calendar_items", "weekly_plans", "meal_plans", "ideas", "focus_sessions", "conversations", "action_proposals", "notifications", "subscriptions", "integration_connections", "shopping_list_checks"]) {
      expect(Object.keys(out.tables)).toContain(t);
    }
    expect(out.account).toEqual({ id: "u1", email: "a@b.fr" });
  });
  it("never selects secrets (tokens) from integration_connections / subscriptions", async () => {
    calls.length = 0;
    await buildFullExport("u1");
    const ic = calls.find((c) => c.table === "integration_connections")!;
    expect(ic.select).not.toMatch(/token|secret|\*/i);
    expect(calls.find((c) => c.table === "subscriptions")!.select).not.toMatch(/stripe|\*/i);
    expect(calls.some((c) => c.table === "push_subscriptions" || c.table === "admin_users" || c.table === "agent_runs")).toBe(false);
  });
  it("a table that fails is reported in `errors` instead of silently pretending the file is complete", async () => {
    const out = await buildFullExport("u1");
    expect(out.errors.messages).toBe("boom");
    expect(out.tables.messages).toBeUndefined();
    expect(Object.keys(out.tables).length).toBeGreaterThanOrEqual(14);
  });
});
