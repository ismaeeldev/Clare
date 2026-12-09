import { describe, it, expect } from "vitest";
import { classifyError } from "../../../supabase/functions/_shared/errorClassify";

describe("classifyError never leaks provider text", () => {
  it.each([
    ['Anthropic API error (404): {"message":"model retired"}', "ai_unavailable", 502],
    ["Anthropic API error (529): overloaded", "rate_limited", 503],
    ["Anthropic API error (429): rate", "rate_limited", 503],
    ["Claude n'a pas répondu dans le délai imparti (75s) — réessaie.", "ai_timeout", 504],
    ["Claude n'a retourné aucune suggestion de repas valide", "ai_invalid", 502],
    ["Aucun repas n'a pu être calculé", "ai_invalid", 502],
    ["duplicate key value violates unique constraint", "internal", 500],
  ])("%s -> %s", (msg, code, status) => {
    const r = classifyError(new Error(msg));
    expect(r.code).toBe(code);
    expect(r.status).toBe(status);
    expect(r.message).not.toMatch(/Anthropic|constraint|model|claude-/i);
  });
  it("non-Error values are internal", () => {
    expect(classifyError({ code: "23505", message: "pg" }).code).toBe("internal");
  });
});

