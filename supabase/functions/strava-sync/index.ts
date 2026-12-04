// strava-sync — imports the last 30 days of Strava activities (idempotent) and merges them into the journal.
import { corsHeaders } from "../_shared/cors.ts";
import { getUserId } from "../_shared/auth.ts";
import { getServiceClient } from "../_shared/serviceClient.ts";
import { mergeWorkoutDetail, mergeWorkoutStatus, type StravaDayActivity } from "../_shared/stravaJournal.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "content-type": "application/json" } });
const WINDOW_DAYS = 30;
const MIN_INTERVAL_MS = 2 * 60 * 1000; // protects Strava's 100 req / 15 min app limit
const MAX_PAGES = 3;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const userId = await getUserId(req);
    if (!userId) return json({ error: "Unauthorized" }, 401);
    const svc = getServiceClient();
    const markError = () => svc.from("integration_connections").update({ status: "error", updated_at: new Date().toISOString() }).eq("user_id", userId).eq("provider", "strava");

    const { data: conn } = await svc.from("integration_connections").select("access_token, refresh_token, expires_at, status, last_synced_at").eq("user_id", userId).eq("provider", "strava").maybeSingle();
    if (!conn || conn.status === "disconnected") return json({ error: "Strava n'est pas connecté." }, 400);
    if (conn.last_synced_at && Date.now() - new Date(conn.last_synced_at as string).getTime() < MIN_INTERVAL_MS) {
      return json({ imported: 0, days: 0, upToDate: true });
    }

    let accessToken = conn.access_token as string | null;
    const expMs = conn.expires_at ? new Date(conn.expires_at as string).getTime() : 0;
    if (!accessToken || expMs < Date.now() + 60_000) {
      const clientId = Deno.env.get("STRAVA_CLIENT_ID");
      const clientSecret = Deno.env.get("STRAVA_CLIENT_SECRET");
      if (!conn.refresh_token || !clientId || !clientSecret) {
        await markError();
        return json({ error: "Connexion Strava expirée — reconnecte ton compte." }, 400);
      }
      const r = await fetch("https://www.strava.com/oauth/token", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, grant_type: "refresh_token", refresh_token: conn.refresh_token as string }),
      });
      if (!r.ok) {
        await markError();
        return json({ error: "Impossible de rafraîchir la connexion Strava — reconnecte ton compte." }, 400);
      }
      const t = await r.json();
      accessToken = t.access_token;
      // Strava ROTATES the refresh token: the new one must be persisted or the next refresh fails.
      await svc
        .from("integration_connections")
        .update({ access_token: t.access_token, refresh_token: t.refresh_token ?? conn.refresh_token, expires_at: new Date((t.expires_at ?? Math.floor(Date.now() / 1000) + 21600) * 1000).toISOString(), updated_at: new Date().toISOString() })
        .eq("user_id", userId)
        .eq("provider", "strava");
    }

    const after = Math.floor((Date.now() - WINDOW_DAYS * 86_400_000) / 1000);
    // deno-lint-ignore no-explicit-any
    const acts: any[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const res = await fetch(`https://www.strava.com/api/v3/athlete/activities?after=${after}&per_page=100&page=${page}`, { headers: { Authorization: `Bearer ${accessToken}` } });
      if (res.status === 401) {
        await markError();
        return json({ error: "Connexion Strava expirée — reconnecte ton compte." }, 400);
      }
      if (res.status === 429) return json({ error: "Strava limite temporairement les requêtes — réessaie dans quelques minutes." }, 429);
      if (!res.ok) return json({ error: "La lecture de Strava a échoué — réessaie." }, 502);
      const batch = await res.json();
      acts.push(...batch);
      if (batch.length < 100) break;
    }

    const rows = acts
      .filter((a) => a?.id && (a.start_date_local || a.start_date))
      .map((a) => ({
        user_id: userId,
        activity_id: a.id,
        // start_date_local is the athlete's wall-clock time (suffixed Z by Strava): its date part is the athlete's calendar day.
        entry_date: String(a.start_date_local ?? a.start_date).slice(0, 10),
        name: a.name ?? null,
        sport_type: a.sport_type ?? a.type ?? null,
        duration_seconds: a.moving_time ?? a.elapsed_time ?? null,
        distance_m: a.distance ?? null,
      }));
    if (rows.length > 0) {
      const { error } = await svc.from("strava_activities").upsert(rows, { onConflict: "user_id,activity_id" });
      if (error) throw error;
    }

    const days = [...new Set(rows.map((r) => r.entry_date))];
    for (const day of days) {
      const { data: dayActs } = await svc.from("strava_activities").select("name, sport_type, duration_seconds, distance_m").eq("user_id", userId).eq("entry_date", day).order("created_at");
      const { data: existing } = await svc.from("journal_entries").select("*").eq("user_id", userId).eq("entry_date", day).maybeSingle();
      const list = (dayActs ?? []) as StravaDayActivity[];
      const { error } = await svc.from("journal_entries").upsert(
        {
          ...(existing ?? {}),
          user_id: userId,
          entry_date: day,
          workout_status: mergeWorkoutStatus(existing?.workout_status, list),
          workout_detail: mergeWorkoutDetail(existing?.workout_detail, list) || null,
          ai_feedback_status: existing?.ai_feedback_status ?? "pending",
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,entry_date" }
      );
      if (error) throw error;
    }

    await svc.from("integration_connections").update({ last_synced_at: new Date().toISOString(), status: "connected", updated_at: new Date().toISOString() }).eq("user_id", userId).eq("provider", "strava");
    return json({ imported: rows.length, days: days.length });
  } catch (err) {
    console.log(JSON.stringify({ event: "strava_sync_error", error: err instanceof Error ? err.message : String(err) }));
    return json({ error: "La synchronisation Strava a échoué — réessaie." }, 500);
  }
});
