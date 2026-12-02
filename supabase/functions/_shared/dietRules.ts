// Deterministic diet / allergy enforcement for generated meal plans.
//
// Client test 2026-11-27 (B3): a profile with "halal" + "sans lactose"
// produced feta, yaourt, fromage and 850 g of milk, because (1) the
// meal-plan prompt never received `aliments_eviter` and (2) nothing checked
// the model's ingredients afterwards. A prompt alone is not a guarantee, so
// every ingredient the model returns is checked HERE against the user's
// restrictions, in code, before anything is saved.
//
// Pure functions only (no Deno/Supabase APIs) so they are unit-tested from
// vitest (src/lib/__tests__/dietRules.test.ts).

export interface Exclusion {
  /** Human label shown in the UI / logs, e.g. "lactose". */
  label: string;
  /** Normalised keyword/phrase patterns (regex source strings) that flag an ingredient. */
  patterns: RegExp[];
  /** If any of these match, the ingredient is explicitly fine (e.g. plant milk for lactose). */
  allow?: RegExp[];
}

function norm(s: string): string {
  return String(s ?? "")
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s,;/+-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}


const DAIRY: Exclusion = {
  label: "lactose / produits laitiers",
  patterns: [
    /\blait\b/, /\blaits\b/, /\bfromage/, /\byaourt/, /\byogourt/, /\byoghourt/, /\bbeurre\b/, /\bcreme\b/, /\bcremes\b/, /\bfeta\b/,
    /\bmozzarella/, /\bparmesan/, /\bemmental/, /\bgruyere/, /\bcomte\b/, /\bricotta/, /\bmascarpone/, /\bkefir/, /\bskyr\b/,
    /\bfromage blanc/, /\bpetit[- ]suisse/, /\bcheddar/, /\bcamembert/, /\bbrie\b/, /\bchevre\b/, /\bgouda/, /\braclette/,
    /\bcottage/, /\bburrata/, /\bhalloumi/, /\blactos/, /\bcaseine/, /\bwhey/, /\bglace\b/, /\bchantilly/,
  ],
  // "lait de coco", "yaourt au soja", "beurre de cacahuete" (not dairy), "sans lactose", "creme de coco"...
  allow: [
    /\b(lait|laits|yaourt|yogourt|yoghourt|creme|cremes|fromage|beurre|glace)\b.*\b(de |d |au |aux |a la |vegetal)?\s*(coco|amande|avoine|soja|riz|noisette|vegetal|vegetale|vegan|cacahuete|cacao|karite|sesame)\b/,
    /\bsans lactose\b/, /\bdelactose/, /\bvegetal/, /\bvegan\b/, /\bbeurre de (cacahuete|amande|noix|noisette|cajou|sesame|karite|cacao)\b/,
    /\bnoix de coco\b/, /\bcreme de coco\b/,
  ],
};

const GLUTEN: Exclusion = {
  label: "gluten",
  patterns: [
    /\bble\b/, /\bfarine\b/, /\bpates?\b/, /\bpain\b/, /\bsemoule/, /\bcouscous/, /\borge\b/, /\bseigle/, /\bboulgour/, /\bseitan/, /\btortilla/,
    /\bpita\b/, /\bbrick/, /\bbiscotte/, /\bbaguette/, /\bcroissant/, /\bpanure/, /\bchapelure/, /\bspaghetti/, /\bpenne/, /\btagliatelle/,
    /\bnouilles?\b/, /\bepeautre/, /\bkamut/, /\bpancake/, /\bcrepe/, /\bgnocchi/, /\bwrap/, /\bburger/, /\bbulgur/, /\bvermicelle/,
  ],
  allow: [/\bsans gluten\b/, /\bfarine de (riz|mais|sarrasin|pois chiche|coco|amande|chataigne|manioc|quinoa)\b/, /\bpates? (de |au |aux )?(riz|mais|sarrasin|lentilles?|pois chiches?)\b/, /\bpain sans gluten\b/, /\bsarrasin\b/],
};

const PORK_ALCOHOL: Exclusion = {
  label: "porc / alcool (halal)",
  patterns: [
    /\bporc\b/, /\bjambon/, /\blardon/, /\bbacon\b/, /\bsaucisson/, /\bchorizo/, /\bcharcuterie/, /\bsalami\b/, /\bpancetta/, /\bpate de campagne/,
    /\brillettes?\b/, /\bgelatine\b/, /\bsaindoux/, /\balcool/, /\bvin\b/, /\bvins\b/, /\bbiere/, /\brhum\b/, /\bporto\b/, /\bwhisky/, /\bvodka/, /\bmirin/,
    /\bkirsch/, /\bcognac/, /\bcalvados/, /\bchampagne/, /\bsake\b/, /\bcidre/, /\bmerguez de porc/,
  ],
  allow: [/\bvinaigre\b/, /\bsans alcool\b/, /\bjambon de (dinde|poulet|volaille|boeuf)\b/, /\bdinde fumee\b/, /\bbacon de (dinde|boeuf)\b/, /\bgelatine (de )?(boeuf|halal|vegetale)\b/],
};

const MEAT_FISH_WORDS = [
  /\bpoulet/, /\bdinde/, /\bboeuf/, /\bveau\b/, /\bagneau/, /\bmouton/, /\bviande/, /\bsteak/, /\bhache/, /\bkefta/, /\bmerguez/, /\bcanard/, /\blapin/,
  /\bjambon/, /\blardon/, /\bsaucisse/, /\bporc\b/, /\bescalope/, /\bblanc de/, /\bcuisse/, /\bfilet de (poulet|dinde|boeuf)\b/,
];
const FISH_WORDS = [
  /\bpoisson/, /\bsaumon/, /\bthon\b/, /\bcabillaud/, /\bsardine/, /\bmaquereau/, /\btruite/, /\bcrevette/, /\bgambas?\b/, /\bcrabe/, /\bmoule/, /\bhomard/,
  /\blangoustine/, /\bcalmar/, /\bpoulpe/, /\bfruits de mer/, /\banchois/, /\bmerlu/, /\bdorade/, /\bbar\b/, /\bsole\b/, /\bcolin/, /\bhareng/, /\bsurimi/, /\bcoquille/, /\bhuitre/,
];
const VEGETARIAN: Exclusion = { label: "végétarien (ni viande ni poisson)", patterns: [...MEAT_FISH_WORDS, ...FISH_WORDS], allow: [/\bbouillon de legumes\b/, /\bsauce soja\b/, /\bpoivron/, /\bboeuf?\s?vegetal/] };
const VEGAN_EXTRA: Exclusion = {
  label: "végétalien (aucun produit animal)",
  patterns: [...MEAT_FISH_WORDS, ...FISH_WORDS, ...DAIRY.patterns, /\boeuf/, /\bmiel\b/, /\bgelatine/, /\bmayonnaise/],
  allow: DAIRY.allow,
};

const SHELLFISH: Exclusion = { label: "fruits de mer", patterns: [/\bcrevette/, /\bgambas?\b/, /\bcrabe/, /\bmoule/, /\bhomard/, /\blangoustine/, /\bcalmar/, /\bpoulpe/, /\bhuitre/, /\bcoquille/, /\bfruits de mer/, /\bsurimi/, /\bseiche/] };
const PEANUT: Exclusion = { label: "arachides", patterns: [/\barachide/, /\bcacahuete/, /\bcacahouete/, /\bbeurre de cacahuete/] };
const TREE_NUTS: Exclusion = { label: "fruits à coque", patterns: [/\bnoix\b/, /\bnoisette/, /\bamande/, /\bcajou/, /\bpistache/, /\bpecan/, /\bnoix de (cajou|pecan|macadamia)/, /\bpraline/, /\bnougat/], allow: [/\bnoix de coco\b/, /\bnoix de muscade\b/] };
const EGGS: Exclusion = { label: "œufs", patterns: [/\boeuf/, /\bomelette/, /\bmayonnaise/, /\bmeringue/], allow: [/\bboeuf\b/] };
const FISH: Exclusion = { label: "poisson", patterns: FISH_WORDS.filter((r) => !/crevette|gambas|crabe|moule|homard|langoustine|calmar|poulpe|huitre|coquille|fruits de mer/.test(r.source)) };
const SOY: Exclusion = { label: "soja", patterns: [/\bsoja\b/, /\btofu\b/, /\btempeh/, /\bedamame/, /\bsauce soja/, /\bmiso\b/] };
const SESAME: Exclusion = { label: "sésame", patterns: [/\bsesame/, /\btahini/, /\btahin/] };

/** [trigger regex on the user's normalised text] → exclusion. */
const TRIGGERS: { when: RegExp; rule: Exclusion }[] = [
  { when: /lactose|laitage|produits? laitiers?|laiterie|dairy|sans lait|allergie au lait/, rule: DAIRY },
  { when: /gluten|coeliaque|celiaque/, rule: GLUTEN },
  { when: /\bhalal\b|\bporc\b|sans porc|\bcasher\b|\bkasher\b|\bkosher\b/, rule: PORK_ALCOHOL },
  { when: /vegetalien|vegan/, rule: VEGAN_EXTRA },
  { when: /vegetarien|\bvege\b|\bveggie\b/, rule: VEGETARIAN },
  { when: /fruits? de mer|crustaces?|coquillages?/, rule: SHELLFISH },
  { when: /arachide|cacahuete|cacahouete/, rule: PEANUT },
  { when: /fruits? a coque|\bnoix\b|noisette|amande|cajou/, rule: TREE_NUTS },
  { when: /\boeufs?\b|allergie aux oeufs/, rule: EGGS },
  { when: /\bpoissons?\b/, rule: FISH },
  { when: /\bsoja\b/, rule: SOY },
  { when: /sesame/, rule: SESAME },
];

/**
 * Builds the active exclusions from the profile's diet + "foods to avoid".
 * Anything in `avoid` (comma/;/newline separated) that does not map to a
 * known rule becomes a literal keyword exclusion, so "fraises, coriandre"
 * works with no code change. Pass extra one-off constraints through `avoid`.
 */
export function buildExclusions(alimentation: unknown, avoid: unknown): Exclusion[] {
  const dietText = norm(String(alimentation ?? ""));
  const avoidText = norm(String(avoid ?? ""));
  const all = `${dietText} , ${avoidText}`;
  const rules: Exclusion[] = [];
  for (const t of TRIGGERS) {
    if (t.when.test(all) && !rules.includes(t.rule)) rules.push(t.rule);
  }
  // Literal items the user listed that no rule already covers.
  const covered = (word: string) => rules.some((r) => r.patterns.some((p) => p.test(word)));
  for (const raw of avoidText.split(/[,;\n/+]/)) {
    const word = raw.replace(/-\d+$/, "").trim(); // tolerate QA suffixes like "lactose-20572"
    if (word.length < 3) continue;
    if (TRIGGERS.some((t) => t.when.test(word))) continue;
    if (covered(word)) continue;
    const stem = word.replace(/s$/, "");
    rules.push({ label: word, patterns: [new RegExp(`\\b${stem.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}s?\\b`)] });
  }
  return rules;
}

/** Returns the violated exclusion's label, or null if the ingredient is fine. */
export function violates(ingredientName: string, exclusions: Exclusion[]): string | null {
  const n = norm(ingredientName);
  for (const ex of exclusions) {
    if (!ex.patterns.some((p) => p.test(n))) continue;
    if (ex.allow?.some((a) => a.test(n))) continue;
    return ex.label;
  }
  return null;
}

/** Short French summary for the prompt/UI, e.g. "halal, sans lactose / produits laitiers". */
export function describeExclusions(exclusions: Exclusion[]): string {
  return exclusions.map((e) => e.label).join(", ");
}
