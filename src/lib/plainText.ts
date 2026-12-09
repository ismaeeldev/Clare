// Display-safety helpers for AI text. The implementation lives in a
// dependency-free file shared with the Edge Functions
// (supabase/functions/_shared/briefText.ts) so the server cleaning and the
// client's defensive cleaning (older stored briefs) can never drift apart.
import { shortenText, stripMarkdown as stripMd } from "../../supabase/functions/_shared/briefText";
import { cleanAiText } from "../../supabase/functions/_shared/aiText";
import type { PrepDimancheBrief } from "@/features/prep-dimanche/types";

export { shortenText };
/** Markdown stripped AND ISO dates turned into French labels (old stored briefs may contain both). */
export const stripMarkdown = (t: string) => cleanAiText(stripMd(t));

/** Defensive clean-up of a brief before display/storage (server already cleans; this covers old data). */
export function sanitizeBrief(b: PrepDimancheBrief): PrepDimancheBrief {
  const list = (v?: string[]) => (v ?? []).map(stripMarkdown).filter(Boolean);
  return {
    ...b,
    resume: b.resume ? stripMarkdown(shortenText(b.resume, 420)) : b.resume,
    priorites: b.priorites ? list(b.priorites).slice(0, 3) : b.priorites,
    miroir_projets: b.miroir_projets ? stripMarkdown(b.miroir_projets) : b.miroir_projets,
    ne_pas_faire: b.ne_pas_faire ? list(b.ne_pas_faire) : b.ne_pas_faire,
    finances: b.finances ? stripMarkdown(b.finances) : b.finances,
    motivation: b.motivation ? stripMarkdown(shortenText(b.motivation, 300)) : b.motivation,
    courses: b.courses ? list(b.courses) : b.courses,
    jours: b.jours?.map((j) => ({
      ...j,
      alerte: j.alerte ? stripMarkdown(j.alerte) : j.alerte,
      conseil: j.conseil ? stripMarkdown(j.conseil) : j.conseil,
      tache_1: j.tache_1 ? stripMarkdown(j.tache_1) : j.tache_1,
      taches_3: j.taches_3 ? list(j.taches_3) : j.taches_3,
      taches_5: j.taches_5 ? list(j.taches_5) : j.taches_5,
      repasMidi: j.repasMidi ? stripMarkdown(j.repasMidi) : j.repasMidi,
      repasSoir: j.repasSoir ? stripMarkdown(j.repasSoir) : j.repasSoir,
    })),
  };
}
