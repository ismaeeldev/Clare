// Maps any thrown error to a safe, user-facing JSON response. Provider
// details (Anthropic error bodies, stack traces, SQL messages) are logged
// server-side only — they must never reach the browser verbatim.

export type ErrorCode = "ai_unavailable" | "ai_timeout" | "ai_invalid" | "rate_limited" | "daily_cap" | "internal";

export function classifyError(err: unknown): { code: ErrorCode; status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (/délai imparti|timeout|aborted/i.test(raw)) {
    return { code: "ai_timeout", status: 504, message: "Claré met trop de temps à répondre. Réessaie dans un instant." };
  }
  if (/Anthropic API error \((429|529)\)/.test(raw)) {
    return { code: "rate_limited", status: 503, message: "Le service est très sollicité. Réessaie dans une minute." };
  }
  if (/Anthropic API error|ANTHROPIC_API_KEY|did not return a tool_use/i.test(raw)) {
    return { code: "ai_unavailable", status: 502, message: "Claré est momentanément indisponible, réessaie dans quelques minutes." };
  }
  // Output cut at max_tokens (even after one retry) or an empty answer: never shown, never stored.
  if (err instanceof Error && (err.name === "AiTruncatedError" || err.name === "AiEmptyError")) {
    return { code: "ai_invalid", status: 502, message: "Claré n'a pas réussi à terminer sa réponse. Réessaie." };
  }
  if (err instanceof Error && (err.name === "ZodError" || /expected .* received|Aucune suggestion|aucune suggestion|Aucun repas/i.test(raw))) {
    return { code: "ai_invalid", status: 502, message: "Claré n'a pas réussi à construire un plan complet. Réessaie." };
  }
  return { code: "internal", status: 500, message: "Une erreur est survenue. Réessaie." };
}

