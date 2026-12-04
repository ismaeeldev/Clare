// strava-oauth-start — returns the Strava consent URL (same pattern as google-oauth-start).
import { corsHeaders } from "../_shared/cors.ts";
import { getUserId } from "../_shared/auth.ts";
import { signOAuthState } from "../_shared/oauthState.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "content-type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const userId = await getUserId(req);
    if (!userId) return json({ error: "Unauthorized" }, 401);
    const clientId = Deno.env.get("STRAVA_CLIENT_ID");
    const redirectUri = Deno.env.get("STRAVA_OAUTH_REDIRECT_URI");
    if (!clientId || !redirectUri) return json({ error: "Strava n'est pas encore activé sur ce service." }, 503);
    const url = new URL("https://www.strava.com/oauth/authorize");
    url.searchParams.set("client_id", clientId);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("approval_prompt", "auto");
    url.searchParams.set("scope", "read,activity:read_all");
    url.searchParams.set("state", await signOAuthState(userId));
    return json({ url: url.toString() });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : "Unknown error" }, 500);
  }
});
