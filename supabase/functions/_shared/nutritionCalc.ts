// Shared core of nutrition-calc's deterministic resolution logic — docs/06_
// AIPromptRegistry.md §2.9 / CLA-FR-014. Used both by nutrition-calc's own
// HTTP handler (client-facing) and by meal-plan-generate (in-process, same
// Deno isolate, to avoid an extra network hop for something that's already
// a same-runtime function call).
// @ts-ignore Deno "npm:" specifier; type-only import, erased at runtime (also imported by vitest)
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

export interface IngredientInput {
  name: string;
  grams: number;
}

export interface FoodRow {
  id: string;
  source: "ciqual" | "off";
  name: string;
  kcal_per_100g: number | null;
  protein_per_100g: number | null;
  carbs_per_100g: number | null;
  fat_per_100g: number | null;
  dataset_version: string;
}

export interface ResolvedLine {
  name: string;
  grams: number;
  matched_food_id: string;
  matched_name: string;
  source: "ciqual" | "off";
  kcal: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
}

export interface UnresolvedLine {
  name: string;
  grams: number;
  reason: "not_found" | "incomplete_data";
}

export interface MealTotals {
  totals: { kcal: number; protein_g: number; carbs_g: number; fat_g: number };
  resolved: ResolvedLine[];
  unresolved: UnresolvedLine[];
  generation_status: "ok" | "partial_unknown_items";
}

function normalize(s: string): string {
  return s
    .toLowerCase()
    // œ/æ are single ligature codepoints, not precomposed accented
    // letters — NFD decomposition below only splits accents off letters
    // like é→e+´, it does NOT decompose a ligature into its two letters.
    // Left unhandled, the tokenizer's later `[^a-z0-9\s]` strip treats œ
    // as punctuation and silently drops it, mangling "œufs" into "ufs"
    // and "bœuf" into just "uf" (losing the leading "b" too, since the
    // dropped œ splits the word in two) — neither can ever match
    // CIQUAL's real "Oeuf cru"/"Boeuf..." entries (spelled with plain
    // letters, not the ligature). Found live: every meal plan's eggs and
    // beef were showing as unresolved ("not_found") despite both being
    // common CIQUAL entries, contributing to entire days totaling 0 kcal
    // when every ingredient in every meal happened to be similarly
    // affected.
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim();
}

const STOPWORDS = new Set(["de", "la", "le", "les", "du", "des", "et", "au", "aux", "sans", "avec", "a"]);

/**
 * Strips a trailing plural "s" (never "es" endings like "des"/"tomates" if
 * that would leave under 3 chars — avoids over-stemming short words).
 * Found necessary after a real bug in hand-verification: "Amandes"
 * (ingredient, plural) didn't token-match "Amande, avec peau..." (CIQUAL,
 * singular) at all, so the matcher fell through to a wrong compound-name
 * candidate that happened to also contain the literal word "amandes"
 * ("Croissant aux amandes, artisanal"). Not full linguistic stemming, just
 * enough to cross the singular/plural gap that's extremely common between
 * a free-text ingredient name and CIQUAL's singular official naming.
 */
function stem(word: string): string {
  return word.length > 3 && word.endsWith("s") ? word.slice(0, -1) : word;
}

function tokenize(s: string): Set<string> {
  return new Set(
    normalize(s)
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 1 && !STOPWORDS.has(w))
      .map(stem)
  );
}

function scale(value: number | null, grams: number): number | null {
  if (value === null) return null;
  return (value * grams) / 100;
}

/**
 * Finds the best nutrition_foods match for a free-text ingredient name.
 * CIQUAL rows are preferred over OFF (lab-measured vs. community data).
 * Within a source: an exact normalized-name match wins outright; failing
 * that, every candidate whose full word set is contained in the
 * ingredient's word set (or vice versa) is a "full match", and among full
 * matches the one whose word count is CLOSEST to the ingredient's own word
 * count wins.
 *
 * That closest-length tiebreak is the important part, added after a real
 * bug found by hand-verifying a generated meal plan's calorie total
 * against CIQUAL (this session): a short ingredient like "Huile d'olive"
 * or "Amande" was matching a long compound product name that merely
 * happened to contain those words too — "Sardine, à l'huile d'olive,
 * appertisée, égouttée" (224 kcal/100g, wrong) instead of "Huile d'olive
 * vierge extra" (899 kcal/100g, correct); "Dessert au soja, aux amandes..."
 * (56 kcal/100g, wrong) instead of "Amande, avec peau, sans sel ajouté"
 * (615 kcal/100g, correct). Plain substring containment was tried even
 * earlier and rejected for a different reason: CIQUAL's long official
 * names never literally contain a plain phrase like "riz blanc cuit" as a
 * substring, so it matched nothing at all on real data.
 */
// PERF (client test B2): the original findBestMatch re-normalised and
// re-tokenised EVERY one of the ~3500-4500 food rows for EVERY ingredient
// (and twice: exact pass + token pass). A 7-day plan has ~150 ingredients,
// i.e. ~1M normalize/regex/Set operations in one request, which blows the
// Edge Function CPU budget (WORKER_RESOURCE_LIMIT, 546) and kills the
// request with no useful error. The food table is now indexed ONCE per
// request (per foods array) and each ingredient name is memoised. The
// matching RULES below are unchanged.
interface IndexedFood {
  row: FoodRow;
  norm: string;
  tokens: Set<string>;
  headToken: string | undefined;
}
interface FoodIndex {
  bySource: Record<"ciqual" | "off", IndexedFood[]>;
  memo: Map<string, FoodRow | null>;
}
const INDEX_CACHE = new WeakMap<FoodRow[], FoodIndex>();

function getIndex(foods: FoodRow[]): FoodIndex {
  let idx = INDEX_CACHE.get(foods);
  if (idx) return idx;
  idx = { bySource: { ciqual: [], off: [] }, memo: new Map() };
  for (const row of foods) {
    const tokens = tokenize(row.name);
    idx.bySource[row.source === "off" ? "off" : "ciqual"].push({ row, norm: normalize(row.name), tokens, headToken: [...tokens][0] });
  }
  INDEX_CACHE.set(foods, idx);
  return idx;
}

function findBestMatch(name: string, candidates: FoodRow[]): FoodRow | null {
  const idx = getIndex(candidates);
  const memoKey = name;
  if (idx.memo.has(memoKey)) return idx.memo.get(memoKey) ?? null;
  const result = findBestMatchUncached(name, idx);
  idx.memo.set(memoKey, result);
  return result;
}

// FALLBACKS (client test: 18-20% of real ingredient lines matched no food, or
// matched a null-kcal row, so their kcal were silently counted as 0 and daily
// totals were under-reported). The ORIGINAL matching rules above are tried
// first and are never overridden when they find a row with a kcal value, so
// nothing that already resolved can change. Only when they fail (no match, or
// a null-kcal row) do these run, in order:
//   1. ALIASES: explicit, verified CIQUAL names for ingredient phrasings the
//      AI uses constantly but CIQUAL words differently.
//   2. Noise-stripped retry: drop words CIQUAL never uses ("halal", "frais",
//      "moulu", "en boîte", "émincé"...) from the INGREDIENT's tokens, accept
//      only a candidate whose head word is in the ingredient, that has a kcal
//      value, and that is not a prepared dish/dessert/sauce.
const NOISE_TOKENS = new Set(
  [
    "halal", "bio", "frais", "fraiche", "surgele", "congele", "boite", "conserve", "moulu", "moulue", "cube", "maison", "entier", "entiere",
    "grand", "petit", "gros", "moyen", "environ", "piece", "portion", "en", "fume", "fumee", "effile", "denoyaute", "emince", "desosse",
    "rape", "hache", "concasse", "melange", "pave", "filet", "tranche", "tranchee", "coupe", "decortique", "pele", "lave", "nature",
  ].map(stem)
);
const PREPARED_DISH = /\b(tarte|creme de|farci|omelette|gratin|salade de|sauce|pizza|quiche|soupe|plat|dessert|glace|sorbet|confiture|jus|boisson|biscuit|gateau|cake|petit pot|prepare|fromage de tete|pate)\b/;

const ALIASES: { when: RegExp; row: string | ((n: string) => string) }[] = [
  { when: /^tomates?( concassees?| pelees?)?( en boite| en conserve)$|^tomates? (concassees?|pelees?)$/, row: "Tomate, pelée, appertisée, égouttée" },
  { when: /^tomates?$/, row: "Tomate ronde, crue" },
  { when: /^pois chiches? (en conserve|en boite|cuits?)/, row: "Pois chiche, appertisé, égoutté" },
  { when: /^thon (en conserve|en boite)/, row: "Thon, au naturel, appertisé, égoutté" },
  { when: /^(filet|pave) de saumon|^saumon frais/, row: "Saumon, élevage, cru" },
  { when: /^creme fraiche (legere|allegee)|^creme (liquide )?legere/, row: "Crème 12 à 25% MG, légère, épaisse, rayon frais" },
  { when: /^creme fraiche|^creme epaisse/, row: "Crème 30% MG, épaisse, rayon frais" },
  { when: /^amandes? (effilees?|emondees?)/, row: "Amande, émondée, sans sel ajouté" },
  { when: /^boeuf (a sauter|a bourguignon|en des|en cubes)/, row: "Boeuf, à bourguignon ou pot-au-feu, cru" },
  { when: /^semoule (moyenne|fine|grosse)/, row: "Semoule de blé dur, crue" },
  { when: /^boeuf hachee?\b/, row: (n) => (/\b5 ?%/.test(n) ? "Boeuf, steak haché 5% MG cuit" : /\b10 ?%/.test(n) ? "Boeuf, steak haché 10% MG cuit" : "Boeuf, steak haché 15% MG cuit") },
  { when: /^yaourt grec/, row: "Yaourt à la grecque nature" },
  { when: /^mais( doux)?( en conserve| en boite)?$/, row: "Maïs doux, appertisé, égoutté" },
  { when: /^granola|^muesli/, row: "Muesli (aliment moyen)" },
  { when: /^dinde hachee?/, row: "Dinde, viande crue" },
];

// OVERRIDES run BEFORE the generic matcher because the generic matcher gets
// them badly WRONG with a real kcal value: "Lait d'amande" matched "Chocolat
// au lait aux fruits secs" (559 kcal/100 g instead of ~36), which inflated a
// porridge to 1238 kcal. Plant milks are exactly what a lactose-free profile
// uses all week, so they must be exact.
const OVERRIDES: { when: RegExp; row: string }[] = [
  { when: /^(lait|boisson) (d |de |a l |a la |au )?(l )?amande/, row: "Boisson à l'amande, nature, sans sucres ajoutés, non enrichie, préemballée" },
  { when: /^(lait|boisson) (d |de |a l |a la |au )?(l )?avoine/, row: "Boisson à l'avoine, nature, sans sucres ajoutés, non enrichie, préemballée" },
  { when: /^(lait|boisson) (d |de |au |a l )?(l )?soja/, row: "Boisson au soja, préemballée (aliment moyen)" },
  { when: /^(lait|boisson) (de |au |a l )?(l )?riz/, row: "Boisson au riz, nature, préemballée" },
  { when: /^(sauce )?tahini?\b|^puree de sesame/, row: "Tahin ou purée de sésame" },
  { when: /^creme de (lait de )?coco/, row: "Lait de coco" },
  { when: /^fruits rouges?/, row: "Framboise, crue" },
];
// A generic match that is a prepared dish / sweet when the ingredient is a
// plain food is never trusted (e.g. "Chocolat au lait..." for a milk).
const DISH_HEAD = /^(chocolat|biscuit|tarte|gateau|glace|dessert|creme dessert|barre|bonbon|confiserie|sauce|salade|plat|soupe|quiche|pizza|sandwich|burger|boisson|cocktail|viennoiserie|pate a)\b/;

function findOverride(name: string, idx: FoodIndex): FoodRow | null {
  const n = normalize(name).replace(/[^a-z0-9%\s]/g, " ").replace(/\s+/g, " ").trim();
  for (const o of OVERRIDES) {
    if (!o.when.test(n)) continue;
    const wanted = normalize(o.row);
    const hit = idx.bySource.ciqual.find((c) => c.norm === wanted && c.row.kcal_per_100g !== null);
    if (hit) return hit.row;
  }
  return null;
}

function findFallback(name: string, idx: FoodIndex): FoodRow | null {
  const n = normalize(name).replace(/[^a-z0-9%\s]/g, " ").replace(/\s+/g, " ").trim();
  for (const al of ALIASES) {
    if (!al.when.test(n)) continue;
    const wanted = normalize(typeof al.row === "function" ? al.row(n) : al.row);
    const hit = idx.bySource.ciqual.find((c) => c.norm === wanted && c.row.kcal_per_100g !== null);
    if (hit) return hit.row;
  }
  const cleaned = new Set([...tokenize(name)].filter((t) => !NOISE_TOKENS.has(t)));
  if (cleaned.size === 0) return null;
  let best: { row: FoodRow; extra: number } | null = null;
  for (const c of idx.bySource.ciqual) {
    if (c.row.kcal_per_100g === null || c.tokens.size === 0 || c.headToken === undefined || !cleaned.has(c.headToken)) continue;
    if (PREPARED_DISH.test(c.norm)) continue;
    let contained = 0;
    for (const t of cleaned) if (c.tokens.has(t)) contained++;
    if (contained !== cleaned.size) continue; // every remaining ingredient word must be in the food name
    const extra = c.tokens.size - cleaned.size;
    if (!best || extra < best.extra) best = { row: c.row, extra };
  }
  return best?.row ?? null;
}

function findBestMatchUncached(name: string, idx: FoodIndex): FoodRow | null {
  const override = findOverride(name, idx);
  if (override) return override;
  const primary = findPrimary(name, idx);
  const ingredientNorm = normalize(name);
  const primaryIsWrongKind = primary ? DISH_HEAD.test(primary.name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")) && !DISH_HEAD.test(ingredientNorm) : false;
  if (primary && primary.kcal_per_100g !== null && !primaryIsWrongKind) return primary;
  return findFallback(name, idx) ?? (primaryIsWrongKind ? null : primary);
}

function findPrimary(name: string, idx: FoodIndex): FoodRow | null {
  const targetTokens = tokenize(name);
  if (targetTokens.size === 0) return null;
  const target = normalize(name);

  for (const source of ["ciqual", "off"] as const) {
    const exact = idx.bySource[source].find((c) => c.norm === target);
    if (exact) return exact.row;
  }

  for (const source of ["ciqual", "off"] as const) {
    const fullMatches: { candidate: FoodRow; headMatches: boolean; lengthDiff: number; hasKcal: boolean }[] = [];
    for (const c of idx.bySource[source]) {
      const candidateTokens = c.tokens;
      if (candidateTokens.size === 0) continue;
      const smaller = candidateTokens.size <= targetTokens.size ? candidateTokens : targetTokens;
      const larger = candidateTokens.size <= targetTokens.size ? targetTokens : candidateTokens;
      let containedCount = 0;
      for (const t of smaller) if (larger.has(t)) containedCount++;
      if (containedCount !== smaller.size) continue;
      fullMatches.push({
        candidate: c.row,
        headMatches: c.headToken !== undefined && targetTokens.has(c.headToken),
        lengthDiff: Math.abs(candidateTokens.size - targetTokens.size),
        hasKcal: c.row.kcal_per_100g !== null,
      });
    }
    if (fullMatches.length === 0) continue;
    // Original tiers, unchanged (see git history for the live bug each fixed):
    // 1. headMatches, 2. closest word count, 3. a real kcal value beats null.
    fullMatches.sort((a, b) => {
      if (a.headMatches !== b.headMatches) return a.headMatches ? -1 : 1;
      if (a.lengthDiff !== b.lengthDiff) return a.lengthDiff - b.lengthDiff;
      if (a.hasKcal !== b.hasKcal) return a.hasKcal ? -1 : 1;
      return 0;
    });
    return fullMatches[0].candidate;
  }
  return null;
}

/**
 * Fetches the full nutrition_foods table, paginated. PostgREST caps a
 * single select at 1000 rows by default — with 3484+ CIQUAL rows alone, an
 * unpaginated select silently truncates the table (caught live in this
 * session: real foods came back "not found" purely because of row-order
 * luck against the cap). Always page through explicitly.
 */
async function fetchAllFoods(client: SupabaseClient): Promise<FoodRow[]> {
  const PAGE_SIZE = 1000;
  const foods: FoodRow[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data: page, error } = await client
      .from("nutrition_foods")
      .select("id, source, name, kcal_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g, dataset_version")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    foods.push(...((page ?? []) as FoodRow[]));
    if (!page || page.length < PAGE_SIZE) break;
  }
  return foods;
}

/**
 * Fetches nutrition_foods once — expose separately so a caller resolving
 * MANY meals in one request (meal-plan-generate: up to 15 meals per plan)
 * can fetch the table exactly once instead of once per meal. The original
 * version of meal-plan-generate called calcMealTotals (which fetches
 * internally) inside its per-meal loop — 15 full paginated re-fetches of
 * the same 3484+-row table for one plan generation, a real performance/
 * timeout risk found in this session's own adversarial review, not live-
 * observed as a failure yet but clearly wrong on inspection.
 */
export { fetchAllFoods };

export async function calcMealTotals(client: SupabaseClient, ingredients: IngredientInput[]): Promise<MealTotals> {
  const foods = await fetchAllFoods(client);
  return calcMealTotalsWithFoods(foods, ingredients);
}

export function calcMealTotalsWithFoods(foods: FoodRow[], ingredients: IngredientInput[]): MealTotals {
  const resolved: ResolvedLine[] = [];
  const unresolved: UnresolvedLine[] = [];

  for (const ing of ingredients) {
    const match = findBestMatch(ing.name, foods);
    if (!match) {
      unresolved.push({ name: ing.name, grams: ing.grams, reason: "not_found" });
      continue;
    }
    if (match.kcal_per_100g === null) {
      unresolved.push({ name: ing.name, grams: ing.grams, reason: "incomplete_data" });
      continue;
    }
    resolved.push({
      name: ing.name,
      grams: ing.grams,
      matched_food_id: match.id,
      matched_name: match.name,
      source: match.source,
      kcal: scale(match.kcal_per_100g, ing.grams),
      protein_g: scale(match.protein_per_100g, ing.grams),
      carbs_g: scale(match.carbs_per_100g, ing.grams),
      fat_g: scale(match.fat_per_100g, ing.grams),
    });
  }

  const totals = resolved.reduce(
    (acc, line) => ({
      kcal: acc.kcal + (line.kcal ?? 0),
      protein_g: acc.protein_g + (line.protein_g ?? 0),
      carbs_g: acc.carbs_g + (line.carbs_g ?? 0),
      fat_g: acc.fat_g + (line.fat_g ?? 0),
    }),
    { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }
  );

  return {
    totals: {
      kcal: Math.round(totals.kcal),
      protein_g: Math.round(totals.protein_g * 10) / 10,
      carbs_g: Math.round(totals.carbs_g * 10) / 10,
      fat_g: Math.round(totals.fat_g * 10) / 10,
    },
    resolved,
    unresolved,
    generation_status: unresolved.length === 0 ? "ok" : "partial_unknown_items",
  };
}
