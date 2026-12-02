// Pure helpers that make the weekly-brief output safe to display and
// consistent with the real calendar. Unit-tested from vitest
// (src/lib/__tests__/briefText.test.ts); no Deno/Supabase APIs here.
//
// Client test 2026-11-27 (B4/C5/C7): the brief arrived as one block of text
// with "**" and "-" visible, "Tes 3 priorités" listed five, and a week title
// ("1-7 décembre") that did not match the real planning week.

/** Removes markdown syntax a plain-text UI would show literally. */
export function stripMarkdown(input: string): string {
  return String(input ?? "")
    .replace(/\r/g, "")
    .replace(/```[a-z]*\n?/gi, "")
    .replace(/\*\*(.+?)\*\*/gs, "$1")
    .replace(/__(.+?)__/gs, "$1")
    .replace(/(^|[\s(])\*(?!\s)(.+?)\*(?=[\s).,;:!?]|$)/gs, "$1$2")
    .replace(/\*\*|__/g, "")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*[-•*]\s+/gm, "")
    .replace(/^\s*\d+[.)]\s+(?=\S)/gm, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Keeps at most `max` characters, cutting at a sentence end when possible. */
export function shortenText(input: string, max = 420): string {
  const s = stripMarkdown(input);
  if (s.length <= max) return s;
  const cut = s.slice(0, max);
  const lastEnd = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "), cut.lastIndexOf(".\n"));
  if (lastEnd > max * 0.4) return cut.slice(0, lastEnd + 1).trim();
  return cut.replace(/\s+\S*$/, "").trim() + "…";
}

export interface BriefDay {
  jour: string;
  date: string;
  alerte?: string | null;
  conseil?: string;
  tache_1?: string;
  taches_3?: string[];
  taches_5?: string[];
  repasMidi?: string;
  repasSoir?: string;
}

function fold(s: string): string {
  return String(s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function cleanDay(d: BriefDay, key: string, weekday: string): BriefDay {
  const out: BriefDay = { jour: capitalize(weekday), date: key };
  if (d.alerte) out.alerte = stripMarkdown(d.alerte);
  else if (d.alerte === null) out.alerte = null;
  if (d.conseil) out.conseil = stripMarkdown(d.conseil);
  if (d.tache_1) out.tache_1 = stripMarkdown(d.tache_1);
  if (d.taches_3) out.taches_3 = d.taches_3.map(stripMarkdown).filter(Boolean);
  if (d.taches_5) out.taches_5 = d.taches_5.map(stripMarkdown).filter(Boolean);
  if (d.repasMidi) out.repasMidi = stripMarkdown(d.repasMidi);
  if (d.repasSoir) out.repasSoir = stripMarkdown(d.repasSoir);
  return out;
}

/**
 * Forces the model's days onto the real week: exactly one entry per calendar
 * day, `date` = YYYY-MM-DD from code, `jour` = real weekday name. Each model
 * entry is matched to its day by date text, then by weekday name, then (only
 * when exactly 7 came back) by position. Days the model skipped are returned
 * as empty shells (never invented).
 */
export function normalizeBriefDays(jours: BriefDay[], week: { key: string; weekday: string }[]): BriefDay[] {
  const byKey = new Map<string, BriefDay>();
  jours.forEach((d, i) => {
    const text = `${d.date} ${d.jour}`;
    let idx = week.findIndex((w) => text.includes(w.key));
    if (idx === -1) {
      const j = fold(d.jour);
      idx = week.findIndex((w) => j.startsWith(w.weekday.slice(0, 3)));
    }
    if (idx === -1 && jours.length === 7) idx = i;
    if (idx >= 0 && idx < week.length && !byKey.has(week[idx].key)) byKey.set(week[idx].key, d);
  });
  return week.map((w) => {
    const src = byKey.get(w.key);
    return src ? cleanDay(src, w.key, w.weekday) : { jour: capitalize(w.weekday), date: w.key };
  });
}
