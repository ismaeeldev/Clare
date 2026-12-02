import { supabase } from "@/lib/supabase";
import { apiCall } from "@/lib/apiClient";
import { planToTasks, type PlanDayInput } from "@/lib/weeklyPlanTasks";

/**
 * weeklyPlanRepo — Step 6's data layer for `weekly_plans` (docs/05_DataModel.md
 * §2.4). Migrates PrepDimancheScreen off its old `clare_dernier_brief`
 * localStorage slot onto the real table — this was deliberately deferred
 * from Step 4.4 (disruption-replan needs a real accepted row to diff
 * against) and is Step 6's own prerequisite for the same reason.
 *
 * **Never overwrite an accepted plan** — the partial unique index
 * (`weekly_plans_one_accepted_per_week`, migration 0003) enforces at most
 * one accepted row per (user_id, week_start) at the DB level; accepting a
 * new plan for a week that already has one means superseding the old row
 * first, in the same transaction-equivalent sequence used here (update old
 * to 'superseded', then insert new as 'accepted' — never update a plan's
 * own content in place once accepted).
 */
export interface WeeklyPlanRow {
  id: string;
  user_id: string;
  week_start: string;
  version: number;
  status: "generating" | "accepted" | "failed" | "superseded";
  summary: Record<string, unknown> | null;
  plan: Record<string, unknown> | null;
  generated_by_model: string | null;
  created_at: string;
  updated_at: string;
}

/** The current week's accepted plan, if one exists — this is disruption-replan's required input context (registry §2.3). */
export async function fetchAcceptedPlan(userId: string, weekStart: string): Promise<WeeklyPlanRow | null> {
  const { data, error } = await apiCall(
    () =>
      Promise.resolve(
        supabase.from("weekly_plans").select("*").eq("user_id", userId).eq("week_start", weekStart).eq("status", "accepted").maybeSingle()
      ),
    { retryOnTimeout: true }
  );
  if (error) throw error;
  return (data as WeeklyPlanRow | null) ?? null;
}

/**
 * Accepts a generated summary/plan as this week's official plan. If an
 * accepted plan already exists for this week, it's superseded first (its
 * own content stays intact for the "versioned brief, look back at any day"
 * feature — 04_ApplicationFlow.md §2.9 — only its status changes), then the
 * new plan is inserted as the next version, accepted.
 *
 * Runs via the `accept_weekly_plan` RPC (migration 0014) so the
 * supersede-then-insert sequence is one atomic transaction — a prior
 * two-round-trip client implementation could leave a week with ZERO
 * accepted plans if the insert failed right after the supersede succeeded.
 */
export async function acceptWeeklyPlan(
  userId: string,
  weekStart: string,
  summary: Record<string, unknown>,
  plan: Record<string, unknown>,
  generatedByModel: string
): Promise<WeeklyPlanRow> {
  const { data, error } = await apiCall(() =>
    Promise.resolve(
      supabase.rpc("accept_weekly_plan", {
        p_user_id: userId,
        p_week_start: weekStart,
        p_summary: summary,
        p_plan: plan,
        p_generated_by_model: generatedByModel,
      })
    )
  );
  if (error) throw error;
  return data as WeeklyPlanRow;
}

/**
 * Turns an accepted plan into real tasks (visible in the Agenda task list and
 * pickable in Mode focus). Safe on re-accept: the new rows are inserted FIRST,
 * then the previous OPEN plan tasks of that week are removed (a failure in
 * between can duplicate but never lose the user's tasks); done tasks are kept.
 */
export async function syncPlanTasks(userId: string, weekStartKey: string, jours: PlanDayInput[]): Promise<number> {
  const rows = planToTasks(jours, weekStartKey);
  const weekEndKey = new Date(Date.UTC(Number(weekStartKey.slice(0, 4)), Number(weekStartKey.slice(5, 7)) - 1, Number(weekStartKey.slice(8, 10)) + 6)).toISOString().split("T")[0];

  const { data: previous, error: prevError } = await apiCall(() =>
    Promise.resolve(
      supabase.from("tasks").select("id").eq("user_id", userId).eq("source", "weekly_plan").eq("status", "open").gte("due_date", weekStartKey).lte("due_date", weekEndKey)
    )
  );
  if (prevError) throw prevError;

  if (rows.length > 0) {
    const { error } = await apiCall(() =>
      Promise.resolve(
        supabase.from("tasks").insert(rows.map((r) => ({ user_id: userId, title: r.title, due_date: r.due_date, priority: r.priority, source: "weekly_plan" })))
      )
    );
    if (error) throw error;
  }

  const oldIds = ((previous ?? []) as { id: string }[]).map((r) => r.id);
  if (oldIds.length > 0) {
    const { error } = await apiCall(() => Promise.resolve(supabase.from("tasks").delete().in("id", oldIds)));
    if (error) throw error;
  }
  return rows.length;
}
