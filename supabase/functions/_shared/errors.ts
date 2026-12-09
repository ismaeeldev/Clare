// Maps any thrown error to a safe, user-facing JSON response (classification lives in errorClassify.ts, which is pure
// and unit-tested). Provider details are logged server-side only.
import { corsHeaders } from "./cors.ts";
import { notifyAiOutage } from "./aiAlert.ts";
import { classifyError } from "./errorClassify.ts";

export { classifyError };
export type { ErrorCode } from "./errorClassify.ts";

export function errorResponse(fn: string, err: unknown): Response {
  const { code, status, message } = classifyError(err);
  const raw = err instanceof Error ? err.message : String(err);
  // Owner-only causes (credit/key/model): e-mail the operator, fire-and-forget (never delays or breaks the response).
  // deno-lint-ignore no-explicit-any
  const rt = (globalThis as any).EdgeRuntime;
  const alertP = notifyAiOutage(fn, raw);
  if (rt?.waitUntil) rt.waitUntil(alertP);
  console.error(JSON.stringify({ event: "edge_error", function: fn, code, detail: err instanceof Error ? err.message.slice(0, 500) : String(err).slice(0, 500) }));
  return new Response(JSON.stringify({ error: message, code }), { status, headers: { ...corsHeaders, "content-type": "application/json" } });
}
