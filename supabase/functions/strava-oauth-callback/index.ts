// strava-oauth-callback — Strava redirects the browser here (deploy with --no-verify-jwt). Authenticity = signed state.
import { getServiceClient } from "../_shared/serviceClient.ts";
import { verifyOAuthState } from "../_shared/oauthState.ts";

function back(appUrl: string, outcome: "connected" | "error"): Response {
  const target = new URL("/settings", appUrl);
  target.searchParams.set("strava", outcome);
  return new Response(null, { status: 302, headers: { Location: target.toString() } });
}

Deno.serve(async (req: Request) => {
  const appUrl = Deno.env.get("APP_URL") ?? "https://clare-app-rho.vercel.app";
  try {
    const url = new URL(req.url);
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    if (url.searchParams.get("error") || !code || !state) return back(appUrl, "error");
    const verified = await verifyOAuthState(state);
    if (!verified) return back(appUrl, "error");
    // Activities are needed: refuse a grant where the user unticked the activity permission.
    const scope = url.searchParams.get("scope") ?? "";
    if (!scope.includes("activity:read")) return back(appUrl, "error");
    const clientId = Deno.env.get("STRAVA_CLIENT_ID");
    const clientSecret = Deno.env.get("STRAVA_CLIENT_SECRET");
    if (!clientId || !clientSecret) return back(appUrl, "error");

    const res = await fetch("https://www.strava.com/oauth/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, code, grant_type: "authorization_code" }),
    });
    if (!res.ok) {
      console.log(JSON.stringify({ event: "strava_token_exchange_failed", status: res.status }));
      return back(appUrl, "error");
    }
    const t = await res.json();
    if (!t.access_token || !t.refresh_token) return back(appUrl, "error");
    const { error } = await getServiceClient().from("integration_connections").upsert(
      {
        user_id: verified.userId,
        provider: "strava",
        access_token: t.access_token,
        refresh_token: t.refresh_token,
        expires_at: new Date((t.expires_at ?? Math.floor(Date.now() / 1000) + 21600) * 1000).toISOString(),
        status: "connected",
        last_synced_at: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,provider" }
    );
    if (error) {
      console.log(JSON.stringify({ event: "strava_upsert_failed", error: error.message }));
      return back(appUrl, "error");
    }
    return back(appUrl, "connected");
  } catch (err) {
    console.log(JSON.stringify({ event: "strava_callback_error", error: err instanceof Error ? err.message : String(err) }));
    return back(appUrl, "error");
  }
});
