import type { MealPlanRow } from "@/lib/nutritionRepo";

/**
 * Computes a shopping list from a week's meal_plans — pure derivation, never
 * stored (see nutritionRepo.ts's doc comment). Same-product ingredients across
 * different meals are summed into ONE line so the list reflects the real total
 * to buy.
 *
 * Step 3 (client test 2026-11-27): the old list had olive oil / lentils / olives
 * under "Fruits & légumes", 19 items in "Autres", quantities like "Œufs (600g)"
 * and "Bouillon de légumes (2000g)", and three different semolinas. Now:
 *  - every ingredient is mapped to a canonical PRODUCT (ordered rules, specific
 *    before general: "huile d'olive" before "olive", "lait de coco" before "lait")
 *    which fixes aisle, display name and merges spelling variants;
 *  - quantities are shown in buyable units (pièces, gousses, cubes, ml/L, g/kg);
 *  - meal quantities are per person, so totals are multiplied by `persons`.
 */
export interface ShoppingItem {
  key: string; // canonical product slug (or normalized name) — stable identity for checked-state persistence
  name: string;
  grams: number; // total grams (≈ ml for liquids), already multiplied by persons
  quantityLabel: string; // buyable quantity, e.g. "11 œufs", "1,2 L", "350 g"
  aisle: string;
  unresolvedCount: number; // how many of the summed occurrences had no nutrition_food_id match
}

// Strips a trailing plural "s" per word (never 3-char-or-shorter words, to avoid
// over-stemming) — the AI spells the same ingredient inconsistently across meals.
function stemWord(word: string): string {
  return word.length > 3 && word.endsWith("s") ? word.slice(0, -1) : word;
}

function normalizeKey(name: string): string {
  return name
    .toLowerCase()
    // œ/æ are single ligature codepoints that NFD does not decompose.
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .trim()
    .split(/\s+/)
    .map(stemWord)
    .join(" ");
}

type Unit = "g" | "ml" | "piece" | "clove" | "cube";

interface Product {
  /** Tested against the normalized (accent-less, lowercase, singular-stemmed) name. */
  re: RegExp;
  name: string;
  aisle: string;
  unit?: Unit;
  /** grams of one piece/clove/cube (unit piece|clove|cube) */
  each?: number;
  /** plural label for pieces, e.g. "œufs" */
  plural?: string;
}

const FV = "Fruits & légumes";
const MEAT = "Viandes & poissons";
const DAIRY = "Produits laitiers & œufs";
const PANTRY = "Épicerie";
const SPICE = "Épices & condiments";
const BAKERY = "Pain & boulangerie";
const NUTS = "Fruits secs & graines";
const FROZEN = "Surgelés";

// ORDER MATTERS: first match wins. Specific before general.
const PRODUCTS: Product[] = [
  // --- ignore ---
  { re: /^eau( |$)/, name: "Eau", aisle: "Autres" },
  // --- frozen first (any "surgele"/"congele") ---
  { re: /surgele|congele/, name: "", aisle: FROZEN },
  // --- oils, vinegars, sauces (before olive / sesame / soja / coco) ---
  { re: /huile d olive/, name: "Huile d'olive", aisle: PANTRY, unit: "ml" },
  { re: /huile de coco/, name: "Huile de coco", aisle: PANTRY, unit: "ml" },
  { re: /huile de sesame/, name: "Huile de sésame", aisle: PANTRY, unit: "ml" },
  { re: /huile de tournesol/, name: "Huile de tournesol", aisle: PANTRY, unit: "ml" },
  { re: /^huile/, name: "Huile", aisle: PANTRY, unit: "ml" },
  { re: /vinaigre/, name: "Vinaigre balsamique", aisle: PANTRY, unit: "ml" },
  { re: /sauce soja/, name: "Sauce soja", aisle: PANTRY, unit: "ml" },
  { re: /moutarde/, name: "Moutarde", aisle: SPICE },
  { re: /sirop d erable|sirop/, name: "Sirop d'érable", aisle: PANTRY, unit: "ml" },
  { re: /confiture/, name: "Confiture", aisle: PANTRY },
  { re: /miel/, name: "Miel", aisle: PANTRY },
  { re: /^sucre/, name: "Sucre", aisle: PANTRY },
  { re: /tahini|puree de sesame/, name: "Tahini", aisle: PANTRY },
  { re: /houmou|hummus/, name: "Houmous", aisle: PANTRY },
  { re: /capre/, name: "Câpres", aisle: PANTRY },
  { re: /levure/, name: "Levure", aisle: PANTRY },
  // --- stock cubes / broth (before légumes / bœuf / volaille) ---
  { re: /bouillon.*cube|cube.*bouillon/, name: "Bouillon cube", aisle: PANTRY, unit: "cube", each: 10, plural: "cubes" },
  { re: /bouillon/, name: "Bouillon liquide", aisle: PANTRY, unit: "ml" },
  // --- plant drinks & coconut (before lait / crème / noix) ---
  { re: /lait de coco|creme de coco/, name: "Lait de coco", aisle: PANTRY, unit: "ml" },
  { re: /lait d amande|boisson.*amande/, name: "Lait d'amande", aisle: PANTRY, unit: "ml" },
  { re: /lait d avoine|boisson.*avoine/, name: "Lait d'avoine", aisle: PANTRY, unit: "ml" },
  { re: /lait de soja|boisson.*soja/, name: "Lait de soja", aisle: PANTRY, unit: "ml" },
  { re: /noix de coco/, name: "Noix de coco râpée", aisle: NUTS },
  // --- dairy & eggs ---
  { re: /^oeuf|\boeuf/, name: "Œufs", aisle: DAIRY, unit: "piece", each: 55, plural: "œufs" },
  { re: /fromage blanc/, name: "Fromage blanc", aisle: DAIRY },
  { re: /fromage frais/, name: "Fromage frais", aisle: DAIRY },
  { re: /fromage rape|emmental|gruyere|parmesan/, name: "Fromage râpé", aisle: DAIRY },
  { re: /feta/, name: "Feta", aisle: DAIRY },
  { re: /chevre/, name: "Fromage de chèvre", aisle: DAIRY },
  { re: /fromage|mozzarella|ricotta|mascarpone|burrata|halloumi|cheddar|comte|gruyere|reblochon|camembert|brie/, name: "Fromage", aisle: DAIRY },
  { re: /skyr|kefir|lait ribot|petit suisse/, name: "Skyr / kéfir", aisle: DAIRY },
  { re: /yaourt|yogourt/, name: "Yaourt", aisle: DAIRY },
  { re: /beurre de (cacahuete|amande|cajou|noix|sesame|noisette)|puree d amande|puree de cacahuete|pate a tartiner/, name: "Purée / beurre d'oléagineux", aisle: PANTRY },
  { re: /^beurre/, name: "Beurre", aisle: DAIRY },
  { re: /(^| )creme/, name: "Crème", aisle: DAIRY, unit: "ml" },
  { re: /^lait/, name: "Lait", aisle: DAIRY, unit: "ml" },
  // --- meat & fish ---
  { re: /poulet|volaille/, name: "Poulet", aisle: MEAT },
  { re: /dinde/, name: "Dinde", aisle: MEAT },
  { re: /boeuf|steak|viande hachee de boeuf/, name: "Bœuf", aisle: MEAT },
  { re: /agneau|mouton/, name: "Agneau", aisle: MEAT },
  { re: /viande/, name: "Viande hachée", aisle: MEAT },
  { re: /saumon/, name: "Saumon", aisle: MEAT },
  { re: /cabillaud|\bcolin\b|merlu|dorade|poisson|truite|\blieu\b|\bbar\b|\bsoles?\b|julienne|\blotte\b|\braie\b/, name: "Poisson blanc", aisle: MEAT },
  { re: /\bmoules?\b|calamar|calmar|poulpe|huitre|coquille|seiche|langoustine|homard|crabe/, name: "Fruits de mer", aisle: MEAT },
  { re: /\bporcs?\b|jambon|lardon|bacon|saucisson|chorizo|salami|pancetta|charcuterie/, name: "Porc / charcuterie", aisle: MEAT },
  { re: /merguez|saucisse|kefta|boulette|chipolata|\bfoie\b|rognon/, name: "Viande transformée / abats", aisle: MEAT },
  { re: /tofu|tempeh|seitan|steak vegetal|proteine de soja/, name: "Tofu / tempeh / seitan", aisle: MEAT },
  { re: /thon/, name: "Thon en conserve", aisle: PANTRY },
  { re: /sardine|maquereau/, name: "Sardines", aisle: PANTRY },
  { re: /crevette|gambas/, name: "Crevettes", aisle: MEAT },
  // --- bakery ---
  { re: /pain naan|^naan/, name: "Pain naan", aisle: BAKERY },
  { re: /pain pita|^pita/, name: "Pain pita", aisle: BAKERY },
  { re: /tortilla|galette de ble|wrap/, name: "Tortillas", aisle: BAKERY },
  { re: /feuille de brick|brick/, name: "Feuilles de brick", aisle: BAKERY },
  { re: /^pain|baguette|burger/, name: "Pain", aisle: BAKERY },
  // --- pantry staples ---
  { re: /semoule|couscou/, name: "Semoule / couscous", aisle: PANTRY },
  { re: /boulgour|bulgur/, name: "Boulgour", aisle: PANTRY },
  { re: /quinoa/, name: "Quinoa", aisle: PANTRY },
  { re: /riz complet/, name: "Riz complet", aisle: PANTRY },
  { re: /^riz|riz basmati|riz blanc|riz thai/, name: "Riz", aisle: PANTRY },
  { re: /nouille|vermicelle/, name: "Nouilles", aisle: PANTRY },
  { re: /^pate|pates/, name: "Pâtes", aisle: PANTRY },
  { re: /flocon d avoine|farine d avoine|avoine/, name: "Flocons d'avoine", aisle: PANTRY },
  { re: /granola|muesli/, name: "Granola", aisle: PANTRY },
  { re: /farine/, name: "Farine", aisle: PANTRY },
  { re: /lentille/, name: "Lentilles", aisle: PANTRY },
  { re: /pois? chiche/, name: "Pois chiches", aisle: PANTRY },
  { re: /haricot blanc|haricot rouge|flageolet/, name: "Haricots blancs", aisle: PANTRY },
  { re: /^mais? |^mais?$|mais en conserve|mai en conserve/, name: "Maïs en conserve", aisle: PANTRY },
  { re: /tomate.*(concasse|pele|conserve|boite)|(concasse|pele).*tomate|coulis/, name: "Tomates concassées", aisle: PANTRY },
  { re: /sauce tomate|passata|concentre de tomate|coulis/, name: "Sauce tomate / concentré", aisle: PANTRY },
  { re: /haricot noir|haricot rouge|pois casse|feve|haricot mungo/, name: "Légumineuses sèches", aisle: PANTRY },
  { re: /chapelure|fecule|maizena|amidon|bicarbonate|cacao|chocolat|compote|creme de marron|biscuit|cracker|galette de riz|galette de mais|tapioca|\bagar\b/, name: "Épicerie sucrée / divers", aisle: PANTRY },
  { re: /eau de coco|jus (de|d) (pomme|raisin|orange)/, name: "Boissons", aisle: PANTRY },
  { re: /sauce|harissa|pesto|ketchup|mayonnaise|tapenade|\bmiso\b|nuoc|worcester/, name: "Sauces & condiments", aisle: SPICE },
  { re: /olive/, name: "Olives", aisle: PANTRY },
  // --- spices & condiments ---
  { re: /^sel( |$)|sel fin|fleur de sel/, name: "Sel", aisle: SPICE },
  { re: /poivre/, name: "Poivre", aisle: SPICE },
  { re: /ras el hanout|ras el-hanout/, name: "Ras el hanout", aisle: SPICE },
  { re: /cumin/, name: "Cumin", aisle: SPICE },
  { re: /paprika/, name: "Paprika", aisle: SPICE },
  { re: /curcuma/, name: "Curcuma", aisle: SPICE },
  { re: /cannelle/, name: "Cannelle", aisle: SPICE },
  { re: /curry|tandoori|masala/, name: "Curry / masala", aisle: SPICE },
  { re: /gingembre.*(poudre|moulu)|(poudre|moulu).*gingembre/, name: "Gingembre en poudre", aisle: SPICE },
  { re: /coriandre.*(moulu|poudre|graine)/, name: "Coriandre moulue", aisle: SPICE },
  { re: /herbe de provence|origan|\bthym\b|romarin|laurier|aneth sec|sumac|muscade|piment|epice|cardamome|girofle|safran|fenugrec|badiane|\banis\b|zaatar|za atar|baharat|persil sec|basilic sec|cerfeuil|estragon|sauge|poudre d ail|poudre d oignon|ail en poudre|oignon en poudre|ail granule|levure nutritionnelle/, name: "Herbes & épices", aisle: SPICE },
  // --- nuts & seeds ---
  { re: /amande/, name: "Amandes", aisle: NUTS },
  { re: /noix de cajou|cajou/, name: "Noix de cajou", aisle: NUTS },
  { re: /^noix|noisette|pistache/, name: "Noix", aisle: NUTS },
  { re: /datte|figue/, name: "Dattes", aisle: NUTS },
  { re: /pruneau/, name: "Pruneaux", aisle: NUTS },
  { re: /abricot sec|canneberge|cranberr|goji|figue seche|mangue sechee|fruit sec|banane sechee|baie sechee/, name: "Fruits secs", aisle: NUTS },
  { re: /flocon de coco|coco rape|copeaux de coco/, name: "Noix de coco râpée", aisle: NUTS },
  { re: /raisin sec|raisin/, name: "Raisins secs", aisle: NUTS },
  { re: /graine|chia|sesame/, name: "Graines", aisle: NUTS },
  // --- fruit & veg ---
  { re: /(^| )ail( |$)/, name: "Ail", aisle: FV, unit: "clove", each: 5, plural: "gousses" },
  { re: /jus de citron/, name: "Jus de citron", aisle: FV, unit: "ml" },
  { re: /citron confit/, name: "Citron confit", aisle: FV },
  { re: /citron/, name: "Citron", aisle: FV, unit: "piece", each: 100, plural: "citrons" },
  { re: /oignon|echalote/, name: "Oignon", aisle: FV },
  { re: /tomate cerise/, name: "Tomates cerises", aisle: FV },
  { re: /tomate/, name: "Tomates", aisle: FV },
  { re: /pomme de terre/, name: "Pommes de terre", aisle: FV },
  { re: /patate douce/, name: "Patates douces", aisle: FV },
  { re: /butternut|courge|potiron|potimarron/, name: "Courge / potiron", aisle: FV },
  { re: /courgette/, name: "Courgettes", aisle: FV },
  { re: /aubergine/, name: "Aubergines", aisle: FV },
  { re: /carotte/, name: "Carottes", aisle: FV },
  { re: /poivron/, name: "Poivrons", aisle: FV },
  { re: /concombre/, name: "Concombre", aisle: FV },
  { re: /brocoli|chou/, name: "Brocoli / chou", aisle: FV },
  { re: /haricot vert/, name: "Haricots verts", aisle: FV },
  { re: /epinard/, name: "Épinards", aisle: FV },
  { re: /laitue|salade|roquette|mesclun/, name: "Salade", aisle: FV },
  { re: /champignon/, name: "Champignons", aisle: FV },
  { re: /pousse|cresson|\bmache\b|endive|asperge|artichaut|petit poi|blette|panai|topinambour|edamame|chou kale|\bkale\b|chou rave|rutabaga|celeri rave/, name: "Légumes verts & primeurs", aisle: FV },
  { re: /navet|poireau|celeri|radis|betterave|fenouil/, name: "Légumes racines & poireau", aisle: FV },
  { re: /persil|coriandre|menthe|ciboulette|basilic|aneth/, name: "Herbes fraîches", aisle: FV },
  { re: /gingembre/, name: "Gingembre frais", aisle: FV },
  { re: /avocat/, name: "Avocat", aisle: FV, unit: "piece", each: 150, plural: "avocats" },
  { re: /banane/, name: "Banane", aisle: FV, unit: "piece", each: 120, plural: "bananes" },
  { re: /orange|clementine|mandarine/, name: "Oranges", aisle: FV, unit: "piece", each: 150, plural: "oranges" },
  { re: /pomme/, name: "Pommes", aisle: FV, unit: "piece", each: 150, plural: "pommes" },
  { re: /mangue/, name: "Mangue", aisle: FV },
  { re: /melon|pasteque|kiwi|anana|\bpoires?\b|\bpeches?\b|nectarine|\bprunes?\b|abricot|raisin frais|grenade|papaye|fruit de la passion|figue fraiche/, name: "Fruits frais", aisle: FV },
  { re: /citron vert|\blimes?\b/, name: "Citron vert", aisle: FV },
  { re: /fraise|framboise|myrtille|fruit rouge|cerise/, name: "Fruits rouges", aisle: FV },
];

const AISLE_ORDER = [FV, MEAT, DAIRY, PANTRY, SPICE, BAKERY, NUTS, FROZEN, "Autres"];
function aisleRank(aisle: string): number {
  const i = AISLE_ORDER.indexOf(aisle);
  return i === -1 ? AISLE_ORDER.length : i;
}

function slug(s: string): string {
  return normalizeKey(s).replace(/\s+/g, "-");
}

function capitalize(s: string): string {
  const t = s.trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

interface Resolved {
  key: string;
  name: string;
  aisle: string;
  product: Product | null;
}

// Same normalisation WITHOUT the plural stemming: "ananas" -> "anana", "radis" -> "radi", "panais" -> "panai", "pois" -> "poi"
// break rules written with the natural spelling, so every rule is tested against both forms.
function normalizeLoose(name: string): string {
  return name
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function resolveProduct(rawName: string): Resolved | null {
  const norm = normalizeKey(rawName);
  if (!norm) return null;
  const loose = normalizeLoose(rawName);
  for (const p of PRODUCTS) {
    if (!p.re.test(norm) && !p.re.test(loose)) continue;
    if (p.name === "Eau") return null; // water is never on a shopping list
    if (p.aisle === FROZEN && p.name === "") {
      // Frozen item of any kind: keep its own (cleaned) name, file under Surgelés.
      return { key: slug(rawName), name: capitalize(rawName.replace(/\s*\(.*?\)\s*/g, " ").replace(/\s+/g, " ")), aisle: FROZEN, product: null };
    }
    return { key: slug(p.name), name: p.name, aisle: p.aisle, product: p };
  }
  return { key: norm.replace(/\s+/g, "-"), name: capitalize(rawName.replace(/\s*\(.*?\)\s*/g, " ").replace(/\s+/g, " ")), aisle: "Autres", product: null };
}

const fr = (n: number, digits = 1) => n.toLocaleString("fr-FR", { maximumFractionDigits: digits });

function roundUp(n: number, step: number): number {
  return Math.ceil(n / step - 1e-9) * step;
}

/** Buyable quantity label for a total in grams (≈ ml for liquids). */
export function formatQuantity(grams: number, product: Product | null): string {
  const g = Math.max(0, grams);
  const unit = product?.unit ?? "g";
  if ((unit === "piece" || unit === "clove" || unit === "cube") && product?.each && product.plural) {
    const n = Math.max(1, Math.ceil(g / product.each - 1e-9));
    return `${n} ${n === 1 ? product.plural.replace(/s$/, "") : product.plural}`;
  }
  if (unit === "ml") {
    const ml = g < 100 ? roundUp(g, 10) : roundUp(g, 50);
    return ml >= 1000 ? `${fr(ml / 1000, 2)} L` : `${ml} ml`;
  }
  // grams: small amounts to the nearest 5 g, larger to the nearest 10 g, kg from 1 kg
  const rounded = g < 100 ? roundUp(g, 5) : roundUp(g, 10);
  return rounded >= 1000 ? `${fr(rounded / 1000, 2)} kg` : `${rounded} g`;
}

/**
 * `persons`: meal quantities are stored PER PERSON (meal-plan-generate sizes
 * every portion for one person against the per-person calorie target), so the
 * shopping list multiplies by the household size.
 */
export function buildShoppingList(mealPlans: MealPlanRow[], persons = 1): ShoppingItem[] {
  const mult = Number.isFinite(persons) && persons >= 1 ? Math.round(persons) : 1;
  const byKey = new Map<string, ShoppingItem & { _product: Product | null }>();
  for (const plan of mealPlans) {
    for (const ing of plan.ingredients) {
      const r = resolveProduct(ing.name);
      if (!r) continue;
      const grams = ing.grams * mult;
      const existing = byKey.get(r.key);
      if (existing) {
        existing.grams += grams;
        if (!ing.nutrition_food_id) existing.unresolvedCount += 1;
      } else {
        byKey.set(r.key, { key: r.key, name: r.name, grams, quantityLabel: "", aisle: r.aisle, unresolvedCount: ing.nutrition_food_id ? 0 : 1, _product: r.product });
      }
    }
  }
  return [...byKey.values()]
    .map(({ _product, ...item }) => ({ ...item, quantityLabel: formatQuantity(item.grams, _product) }))
    .sort((a, b) => aisleRank(a.aisle) - aisleRank(b.aisle) || a.name.localeCompare(b.name, "fr"));
}

export function groupByAisle(items: ShoppingItem[]): { aisle: string; items: ShoppingItem[] }[] {
  const groups = new Map<string, ShoppingItem[]>();
  for (const item of items) {
    const list = groups.get(item.aisle) ?? [];
    list.push(item);
    groups.set(item.aisle, list);
  }
  return [...groups.entries()].map(([aisle, items]) => ({ aisle, items }));
}
