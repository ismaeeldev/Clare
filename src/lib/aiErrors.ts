import { ApiTimeoutError, EdgeFunctionError } from "@/lib/edgeFunctions";

/** True when the AI provider is down for us (credit/key/model) or overloaded — the screens then show the shared message. */
export function isAiOutage(err: unknown): boolean {
  return err instanceof EdgeFunctionError && (err.code === "ai_unavailable" || err.code === "rate_limited");
}

/**
 * The text a screen shows when an AI call failed. Outage / overload / daily cap / timeout get the exact shared
 * French message (the server already sends it); anything else keeps the screen's own fallback.
 */
export function aiErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiTimeoutError) return "Claré met trop de temps à répondre. Réessaie dans un instant.";
  if (err instanceof EdgeFunctionError && (err.code === "ai_unavailable" || err.code === "rate_limited" || err.code === "daily_cap") && err.message) return err.message;
  return fallback;
}
