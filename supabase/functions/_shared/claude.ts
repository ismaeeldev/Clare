// Server-side Claude client for Edge Functions. Uses tool-use (forced
// tool_choice) to get real structured JSON output, per
// docs/06_AIPromptRegistry.md §1 rule 2 — never free-text parsing.
//
// Deliberately does NOT accept a caller-supplied system prompt or
// max_tokens override — every Edge Function that uses this builds its own
// system prompt server-side and passes a fixed max_tokens constant, per
// CLA-FR-005's hard requirement (docs/03_MasterPrompts.md Step 4.2 task 3).

import { getServiceClient } from "./serviceClient.ts";
import { CACHE_BREAK } from "./cacheMark.ts";
import { todayParisKey } from "./weekDates.ts";

// Test seam: the local harness points this at a fake Anthropic server (credit error, truncation, malformed values…).
const ANTHROPIC_API_URL = Deno.env.get("ANTHROPIC_API_URL") || "https://api.anthropic.com/v1/messages";
const ANTHROPIC_VERSION = "2023-06-01";
// claude-sonnet-4-5 was retired by Anthropic on 2026-11-30 (every AI call
// returned a 404 not_found_error). claude-sonnet-4-6 is the drop-in
// replacement: it still supports the forced tool_choice this module relies
// on (claude-sonnet-5-5 does NOT: "tool_choice type tool/any not supported").
// Overridable without a code change via the CLAUDE_MODEL function secret.
export const CLAUDE_MODEL = Deno.env.get("CLAUDE_MODEL") || "claude-sonnet-4-6";
const MODEL_NAME_OK = /^claude-[a-z0-9.-]{3,60}$/;

/**
 * Model for one edge function: CLAUDE_MODEL_<FUNCTION_NAME_UPPER_SNAKE> (e.g. CLAUDE_MODEL_FOCUS_ASSIST),
 * falling back to CLAUDE_MODEL, then the code default. A malformed value is ignored (a typo in a secret must
 * never reach the API).
 */
export function modelFor(functionName?: string): string {
  if (functionName) {
    const v = Deno.env.get(`CLAUDE_MODEL_${functionName.toUpperCase().replace(/[^A-Z0-9]/g, "_")}`);
    if (v && MODEL_NAME_OK.test(v)) return v;
  }
  return MODEL_NAME_OK.test(CLAUDE_MODEL) ? CLAUDE_MODEL : "claude-sonnet-4-6";
}

// Every client-side call into an edge function that uses this module has
// its own timeout (e.g. chat-respond's 45s in ChatScreen.tsx) — but until
// now this fetch had none, relying only on the Supabase platform's own
// (much longer) function timeout. That gap is exactly what let a chat
// message get saved, the client give up and let the user hit "Retry", and
// the ORIGINAL call still complete afterward and save a second time: the
// server-side Claude call could still be running well past the point the
// client had already moved on. 35s keeps ~10s of margin under chat-
// respond's 45s client timeout for the rest of the function's own work
// (DB reads/writes) to still finish and return a clean response/error
// before the client's timeout fires — closing the race window rather than
// papering over it with the idempotency key alone.
const CLAUDE_FETCH_TIMEOUT_MS = 35_000;

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(`Claude n'a pas répondu dans le délai imparti (${Math.round(timeoutMs / 1000)}s) — réessaie.`, { cause: err });
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export interface ClaudeMessage {
  role: "user" | "assistant";
  content: string;
}

interface JsonSchema {
  type: "object";
  properties: Record<string, unknown>;
  required?: string[];
}

// Claude 5.x models think by default and the thinking tokens are billed against max_tokens: a 400-token journal
// answer then arrives cut or empty (client test 7 Dec, measured with haiku-5-5). Short UI answers need no thinking.
function thinkingOff(model: string): Record<string, unknown> {
  return /^claude-[a-z]+-5/.test(model) ? { thinking: { type: "disabled" } } : {};
}

/** Either a plain prompt, or a stable part (instructions + profile: cacheable) followed by the per-call data. */
export type SystemPrompt = string | { stable: string; dynamic: string };

function buildSystem(system: SystemPrompt): string | Array<Record<string, unknown>> {
  if (typeof system === "string") {
    const at = system.indexOf(CACHE_BREAK);
    if (at < 0) return system;
    return buildSystem({ stable: system.slice(0, at), dynamic: system.slice(at + CACHE_BREAK.length) });
  }
  const blocks: Array<Record<string, unknown>> = [{ type: "text", text: system.stable, cache_control: { type: "ephemeral" } }];
  if (system.dynamic.trim()) blocks.push({ type: "text", text: system.dynamic });
  return blocks;
}

export interface TokenUsage {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number;
  cache_creation_input_tokens?: number;
  /** Set by this module: the model that actually answered. */
  model?: string;
}

/** The model stopped because it hit max_tokens: the output is cut and must never be shown or stored. */
export class AiTruncatedError extends Error {
  maxTokens: number;
  constructor(maxTokens: number) {
    super(`Claude output truncated at max_tokens (${maxTokens}) — réponse coupée`);
    this.name = "AiTruncatedError";
    this.maxTokens = maxTokens;
  }
}

/** The model answered with no usable text. */
export class AiEmptyError extends Error {
  constructor() {
    super("Claude n'a retourné aucune réponse exploitable");
    this.name = "AiEmptyError";
  }
}

/**
 * Token-usage logging + durable usage row (ai_usage: model, tokens, Paris day). The row is what the daily
 * cap counts, so it is written ONLY after a successful call. Never logs prompt/response content (NFR-02).
 */
export function logTokenUsage(functionName: string, userId: string, usage: TokenUsage | undefined): void {
  if (!usage) return;
  console.log(
    JSON.stringify({
      event: "claude_token_usage",
      function: functionName,
      user_id: userId,
      model: usage.model ?? null,
      input_tokens: usage.input_tokens,
      output_tokens: usage.output_tokens,
      cache_read_input_tokens: usage.cache_read_input_tokens ?? 0,
      cache_creation_input_tokens: usage.cache_creation_input_tokens ?? 0,
      at: new Date().toISOString(),
    })
  );
  const p = recordAiUsage(functionName, userId, usage);
  // deno-lint-ignore no-explicit-any
  const rt = (globalThis as any).EdgeRuntime;
  if (rt?.waitUntil) rt.waitUntil(p);
}

async function recordAiUsage(functionName: string, userId: string, usage: TokenUsage): Promise<void> {
  try {
    const { error } = await getServiceClient().from("ai_usage").insert({
      user_id: userId,
      function_name: functionName,
      model: usage.model ?? null,
      input_tokens: usage.input_tokens ?? null,
      output_tokens: usage.output_tokens ?? null,
      cache_read_tokens: usage.cache_read_input_tokens ?? 0,
      cache_creation_tokens: usage.cache_creation_input_tokens ?? 0,
      day: todayParisKey(),
    });
    if (error) console.log(JSON.stringify({ event: "ai_usage_insert_failed", function: functionName, error: error.message }));
  } catch (e) {
    console.log(JSON.stringify({ event: "ai_usage_insert_failed", function: functionName, error: e instanceof Error ? e.message : String(e) }));
  }
}

interface RawCall {
  functionName?: string;
  systemPrompt: SystemPrompt;
  messages: ClaudeMessage[];
  maxTokens: number;
  timeoutMs: number;
  tool?: { name: string; description: string; schema: JsonSchema };
}

// One Anthropic request. Truncation (stop_reason = max_tokens) is retried ONCE with a 1.5x budget, then raised:
// a cut text/object is never returned to the caller.
// deno-lint-ignore no-explicit-any
async function callAnthropic(c: RawCall): Promise<{ data: any; model: string }> {
  const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY not configured on the server");
  const model = modelFor(c.functionName);
  let maxTokens = c.maxTokens;
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetchWithTimeout(
      ANTHROPIC_API_URL,
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": ANTHROPIC_VERSION },
        body: JSON.stringify({
          model,
          max_tokens: maxTokens,
          ...thinkingOff(model),
          system: buildSystem(c.systemPrompt),
          messages: c.messages,
          ...(c.tool
            ? { tools: [{ name: c.tool.name, description: c.tool.description, input_schema: c.tool.schema }], tool_choice: { type: "tool", name: c.tool.name } }
            : {}),
        }),
      },
      c.timeoutMs
    );
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Anthropic API error (${res.status}): ${errText.slice(0, 300)}`);
    }
    const data = await res.json();
    if (data.stop_reason === "max_tokens") {
      if (attempt === 0) {
        console.log(JSON.stringify({ event: "claude_truncated_retry", function: c.functionName ?? null, model, max_tokens: maxTokens }));
        maxTokens = Math.ceil(maxTokens * 1.5);
        continue;
      }
      throw new AiTruncatedError(maxTokens);
    }
    return { data, model };
  }
  throw new AiTruncatedError(maxTokens);
}

/**
 * Calls Claude with a forced tool_choice so the response is guaranteed to
 * be the tool's structured input, not free text — the caller then still
 * runs the actual Zod schema over it.
 */
export async function callClaudeStructured({
  functionName,
  systemPrompt,
  messages,
  toolName,
  toolDescription,
  outputSchema,
  maxTokens,
  timeoutMs = CLAUDE_FETCH_TIMEOUT_MS,
}: {
  functionName?: string;
  systemPrompt: SystemPrompt;
  messages: ClaudeMessage[];
  toolName: string;
  toolDescription: string;
  outputSchema: JsonSchema;
  maxTokens: number;
  // Per-call override of CLAUDE_FETCH_TIMEOUT_MS (prep-dimanche-brief legitimately needs 20-40 s per call).
  timeoutMs?: number;
}): Promise<{ result: unknown; usage: TokenUsage | undefined }> {
  const { data, model } = await callAnthropic({ functionName, systemPrompt, messages, maxTokens, timeoutMs, tool: { name: toolName, description: toolDescription, schema: outputSchema } });
  const toolUse = data.content?.find((block: { type: string }) => block.type === "tool_use");
  if (!toolUse) throw new Error("Claude did not return a tool_use block");
  return { result: toolUse.input, usage: data.usage ? { ...data.usage, model } : undefined };
}

/** Plain free-text Claude call (short natural-language replies). Empty text is a failure, never a result. */
export async function callClaudeText({
  functionName,
  systemPrompt,
  messages,
  maxTokens,
}: {
  functionName?: string;
  systemPrompt: SystemPrompt;
  messages: ClaudeMessage[];
  maxTokens: number;
}): Promise<{ result: string; usage: TokenUsage | undefined }> {
  const { data, model } = await callAnthropic({ functionName, systemPrompt, messages, maxTokens, timeoutMs: CLAUDE_FETCH_TIMEOUT_MS });
  const textBlock = data.content?.find((block: { type: string }) => block.type === "text");
  const text: string = textBlock?.text ?? "";
  if (!text.trim()) throw new AiEmptyError();
  return { result: text, usage: data.usage ? { ...data.usage, model } : undefined };
}
