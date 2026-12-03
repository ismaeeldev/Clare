import { supabase } from "@/lib/supabase";

/**
 * exportAllData — GDPR portability (CLA-FR-023). The first version only
 * exported journal + finances while the privacy policy promises "all your
 * data": it now covers EVERY table that holds the user's personal data.
 * Client-side JSON download (RLS already restricts each read to the signed-in
 * user). Secrets are never exported: integration tokens and push endpoints are
 * left out (only provider / status / last sync are included).
 */
const TABLES: { name: string; select: string; orderBy?: string }[] = [
  { name: "profiles", select: "*" },
  { name: "journal_entries", select: "*", orderBy: "entry_date" },
  { name: "finance_entries", select: "*", orderBy: "entry_date" },
  { name: "tasks", select: "*", orderBy: "created_at" },
  { name: "calendar_items", select: "*", orderBy: "starts_at" },
  { name: "weekly_plans", select: "*", orderBy: "created_at" },
  { name: "meal_plans", select: "*", orderBy: "day" },
  { name: "shopping_list_checks", select: "*" },
  { name: "ideas", select: "*", orderBy: "created_at" },
  { name: "focus_sessions", select: "*", orderBy: "created_at" },
  { name: "conversations", select: "*", orderBy: "created_at" },
  { name: "messages", select: "*", orderBy: "created_at" },
  { name: "action_proposals", select: "*", orderBy: "created_at" },
  { name: "notifications", select: "*", orderBy: "created_at" },
  { name: "subscriptions", select: "status, current_period_end, plan_id, created_at, updated_at" },
  { name: "integration_connections", select: "provider, status, last_synced_at, created_at, updated_at" },
];

export interface FullExport {
  exported_at: string;
  account: { id: string; email: string | null };
  note: string;
  tables: Record<string, unknown[]>;
  /** Tables that could not be read (so the file never silently pretends to be complete). */
  errors: Record<string, string>;
}

export async function buildFullExport(userId: string, email: string | null = null): Promise<FullExport> {
  const tables: Record<string, unknown[]> = {};
  const errors: Record<string, string> = {};
  await Promise.all(
    TABLES.map(async (t) => {
      try {
        let q = supabase.from(t.name).select(t.select).eq("user_id", userId).limit(20000);
        if (t.orderBy) q = q.order(t.orderBy, { ascending: true });
        const { data, error } = await q;
        if (error) errors[t.name] = error.message;
        else tables[t.name] = (data ?? []) as unknown[];
      } catch (e) {
        errors[t.name] = e instanceof Error ? e.message : "erreur";
      }
    })
  );
  return {
    exported_at: new Date().toISOString(),
    account: { id: userId, email },
    note: "Export complet de tes données Claré (profil, journal, finances, tâches, agenda, plans, repas, idées, sessions focus, conversations, notifications, abonnement). Les jetons de connexion ne sont jamais exportés.",
    tables,
    errors,
  };
}

function download(payload: unknown): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `clare-export-${new Date().toISOString().split("T")[0]}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function exportAllData(userId: string): Promise<FullExport> {
  const { data } = await supabase.auth.getUser();
  const payload = await buildFullExport(userId, data.user?.email ?? null);
  download(payload);
  return payload;
}

/** Kept for the Historique screen's existing import; now exports everything. */
export const exportJournalAndFinanceData = async (userId: string): Promise<void> => {
  await exportAllData(userId);
};
