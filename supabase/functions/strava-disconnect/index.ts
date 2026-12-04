// strava-disconnect — deauthorizes the app at Strava, wipes tokens + imported activity rows.
import { corsHeaders } from "../_shared/cors.ts";
import { getUserId } from "../_shared/auth.ts";
import { getServiceClient } from "../_shared/serviceClient.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "content-type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const userId = await getUserId(req);
    if (!userId) return json({ error: "Unauthorized" }, 401);
    const svc = getServiceClient();
    const { data: conn } = await svc.from("integration_connections").select("access_token").eq("user_id", userId).eq("provider", "strava").maybeSingle();
    if (conn?.access_token) {
      await fetch("https://www.strava.com/oauth/deauthorize", { method: "POST", headers: { Authorization: `Bearer ${conn.access_token}` } }).catch(() => {});
    }
    const { error } = await svc
      .from("integration_connections")
      .update({ status: "disconnected", access_token: null, refresh_token: null, expires_at: null, last_synced_at: null, updated_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("provider", "strava");
    if (error) throw error;
    await svc.from("strava_activities").delete().eq("user_id", userId);
    return json({ disconnected: true });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : "Unknown error" }, 500);
  }
});
