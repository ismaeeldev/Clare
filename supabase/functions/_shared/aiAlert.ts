// Operator alert when the AI provider is unusable for a reason only the owner can fix (credit exhausted,
// invalid key, retired model). One e-mail per kind per hour at most; never throws; no user data in the mail.
import { getServiceClient } from "./serviceClient.ts";

export type OutageKind = "credit" | "auth" | "model";

/** Classifies a raw error message. Busy/timeout/overload errors are NOT alert-worthy (no mail spam). */
export function outageKind(raw: string): OutageKind | null {
  if (/credit balance is too low|purchase credits|plans & billing|billing/i.test(raw) && /Anthropic API error \(4\d\d\)/.test(raw)) return "credit";
  if (/Anthropic API error \((401|403)\)/.test(raw)) return "auth";
  if (/Anthropic API error \(404\)/.test(raw)) return "model";
  return null;
}

const SUBJECT: Record<OutageKind, string> = {
  credit: "Clare : IA indisponible (crédit Anthropic épuisé)",
  auth: "Clare : IA indisponible (clé API refusée)",
  model: "Clare : IA indisponible (modèle introuvable ou retiré)",
};

export async function notifyAiOutage(fn: string, raw: string): Promise<void> {
  try {
    if (Deno.env.get("AI_ALERT_ENABLED") === "false") return;
    const kind = outageKind(raw);
    if (!kind) return;
    const apiKey = Deno.env.get("RESEND_API_KEY");
    if (!apiKey) {
      console.log(JSON.stringify({ event: "ai_alert_unconfigured", kind, function: fn }));
      return;
    }
    // Atomic claim: only ONE concurrent caller wins the hour.
    const svc = getServiceClient();
    const { data, error } = await svc
      .from("ai_alerts")
      .update({ last_sent_at: new Date().toISOString() })
      .eq("kind", kind)
      .lt("last_sent_at", new Date(Date.now() - 3600_000).toISOString())
      .select("kind");
    if (error || !data || data.length === 0) return;
    const to = Deno.env.get("ALERT_EMAIL_TO") || "said.chiki0602@gmail.com";
    const from = Deno.env.get("ALERT_EMAIL_FROM") || "Clare <onboarding@resend.dev>";
    const url = Deno.env.get("RESEND_API_URL") || "https://api.resend.com/emails";
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        from,
        to: [to],
        subject: SUBJECT[kind],
        text: `L'IA de Claré ne répond plus pour une raison à corriger côté compte.\n\nCause : ${kind}\nFonction touchée : ${fn}\nHeure : ${new Date().toISOString()}\nDétail technique : ${raw.slice(0, 200)}\n\nTant que ce n'est pas corrigé, tous les écrans IA affichent « Claré est momentanément indisponible ». Au plus un e-mail par heure.`,
      }),
    });
    if (!res.ok) console.log(JSON.stringify({ event: "ai_alert_send_failed", status: res.status }));
    else console.log(JSON.stringify({ event: "ai_alert_sent", kind }));
  } catch (e) {
    console.log(JSON.stringify({ event: "ai_alert_error", error: e instanceof Error ? e.message : String(e) }));
  }
}
