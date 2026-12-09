import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "./cors.ts";
import { getServiceClient } from "./serviceClient.ts";
import { todayParisKey } from "./weekDates.ts";

/**
 * Per-user daily AI quota (CLA-SC-17 "rate/cost controls"). Counts EVERY successful AI call of the Paris day
 * from the ai_usage table (one row per call, written by logTokenUsage) – not just chat messages – so it bounds
 * the real cost whatever mix of screens the user uses. `chat-welcome` (automatic greeting) is free.
 * Limit: env DAILY_MESSAGE_LIMIT (default 50).
 */
export function dailyLimit(): number {
  const n = Number(Deno.env.get("DAILY_MESSAGE_LIMIT"));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 50;
}

// `_client` is kept for call-site compatibility: ai_usage has no client policy, it is read with the service role.
export async function checkDailyMessageLimit(_client: SupabaseClient, userId: string): Promise<{ allowed: boolean; count: number; limit: number }> {
  const limit = dailyLimit();
  try {
    const { count, error } = await getServiceClient()
      .from("ai_usage")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .eq("day", todayParisKey())
      .neq("function_name", "chat-welcome");
    if (error) {
      // Cost guardrail, not a security boundary (RLS/auth are the gates): fail open, but leave a trace.
      console.log(JSON.stringify({ event: "ai_usage_check_failed", error: error.message }));
      return { allowed: true, count: 0, limit };
    }
    const used = count ?? 0;
    return { allowed: used < limit, count: used, limit };
  } catch (e) {
    console.log(JSON.stringify({ event: "ai_usage_check_failed", error: e instanceof Error ? e.message : String(e) }));
    return { allowed: true, count: 0, limit };
  }
}

/** The one response every AI function returns when the daily cap is reached (code `daily_cap`, HTTP 429). */
export function capResponse(_used?: number): Response {
  const limit = dailyLimit();
  return new Response(
    JSON.stringify({
      error: `Tu as atteint la limite de ${limit} appels IA pour aujourd'hui. Elle se renouvelle demain à minuit (heure de Paris).`,
      code: "daily_cap",
    }),
    { status: 429, headers: { ...corsHeaders, "content-type": "application/json" } }
  );
}
