// Pure helpers that make AI output safe to display: no Deno/Supabase APIs, importable by the client too.
// Rule (client corrections of 7 Dec): a number is a number in the schema, text is cleaned before display,
// dates are formatted by CODE – the model never gets to write an ISO date the user can see.
import { stripMarkdown } from "./briefText.ts";

const WEEKDAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** "2026-12-07" -> "lundi 7 décembre" (pure calendar maths, no timezone involved). */
export function frenchDayLabel(isoKey: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoKey);
  if (!m) return isoKey;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const wd = new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
  return `${WEEKDAYS[wd]} ${d} ${MONTHS[mo - 1]}`;
}

/** Replaces any ISO date (AAAA-MM-JJ) inside free text by its French label. */
export function replaceIsoDates(text: string): string {
  return String(text ?? "").replace(/\b(20\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/g, (iso) => frenchDayLabel(iso));
}

/** Markdown removed + ISO dates made human. Use on every AI text shown to the user. */
export function cleanAiText(text: unknown): string {
  return replaceIsoDates(stripMarkdown(String(text ?? "")));
}

/** First number found in v (number or messy string such as "78/100 | Sport 100/100"), clamped. */
export function toBoundedInt(v: unknown, min: number, max: number): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return Math.min(max, Math.max(min, Math.round(v)));
  const m = /-?\d+(?:[.,]\d+)?/.exec(String(v ?? ""));
  if (!m) return undefined;
  const n = Math.round(Number(m[0].replace(",", ".")));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : undefined;
}

/** Cleans every string leaf of an object/array, except values under the given keys (machine fields such as dates). */
export function cleanStringsDeep<T>(value: T, keepKeys: string[] = ["date", "id", "key", "type", "titre_id"]): T {
  const walk = (v: unknown, key?: string): unknown => {
    if (typeof v === "string") return key && keepKeys.includes(key) ? v : cleanAiText(v);
    if (Array.isArray(v)) return v.map((x) => walk(x, key));
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, walk(x, k)]));
    return v;
  };
  return walk(value) as T;
}

/** True when the text looks cut in the middle of a sentence (no terminal punctuation). */
export function looksTruncated(text: string): boolean {
  const t = String(text ?? "").trim();
  if (!t) return true;
  return !/[.!?…»)"”\u{1F300}-\u{1FAFF}\u2600-\u27BF]$/u.test(t);
}
