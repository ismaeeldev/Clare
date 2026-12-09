// Pure: turns profiles.preferences.saved_places into a safe, capped list for AI prompts (no table exists for places).
export interface SavedPlace {
  nom: string;
  categorie: string;
  ville: string;
  notes?: string;
}

export function extractLieux(preferences: unknown): SavedPlace[] {
  const raw = (preferences as Record<string, unknown> | null | undefined)?.saved_places;
  return (Array.isArray(raw) ? raw : [])
    .filter((l): l is Record<string, unknown> => !!l && typeof l === "object" && typeof (l as Record<string, unknown>).nom === "string" && String((l as Record<string, unknown>).nom).trim() !== "")
    .slice(0, 20)
    .map((l) => ({
      nom: String(l.nom).slice(0, 80),
      categorie: typeof l.categorie === "string" ? l.categorie.slice(0, 30) : "autre",
      ville: typeof l.ville === "string" ? l.ville.slice(0, 80) : "",
      ...(typeof l.notes === "string" && l.notes.trim() ? { notes: l.notes.slice(0, 120) } : {}),
    }));
}
