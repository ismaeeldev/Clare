import { describe, it, expect } from "vitest";
import { buildShoppingList, groupByAisle, formatQuantity } from "../shoppingList";
import type { MealPlanRow } from "../nutritionRepo";

let id = 0;
const meal = (...ings: [string, number][]): MealPlanRow => ({
  id: String(++id), user_id: "u", week_start: "2026-11-30", day: "2026-12-01", meal_slot: "lunch", title: "t",
  ingredients: ings.map(([name, grams]) => ({ name, grams, nutrition_food_id: "f" })),
  calories: 1, protein_g: 1, carbs_g: 1, fat_g: 1, calculation_source: "ciqual", calculation_version: "v", generation_status: "ok", created_at: "",
});
const aisleOf = (items: ReturnType<typeof buildShoppingList>, name: string) => items.find((i) => i.name === name)?.aisle;

describe("shopping list - the client's report (Step 3)", () => {
  const items = buildShoppingList([
    meal(["Huile d'olive", 15], ["Lentilles corail", 100], ["Olives vertes", 30], ["Aubergine", 150], ["Épinards frais", 100], ["Fraises", 80]),
    meal(["Œufs", 300], ["Bouillon de légumes", 500], ["Semoule fine", 80]),
    meal(["Œufs", 300], ["Bouillon de légumes", 500], ["Semoule moyenne", 80], ["Semoule de blé fine", 40]),
  ]);

  it("aisles: oil/lentils/olives are pantry, not fruit & veg", () => {
    expect(aisleOf(items, "Huile d'olive")).toBe("Épicerie");
    expect(aisleOf(items, "Lentilles")).toBe("Épicerie");
    expect(aisleOf(items, "Olives")).toBe("Épicerie");
  });
  it("aubergine / spinach / strawberries are fruit & veg (not 'Autres')", () => {
    expect(aisleOf(items, "Aubergines")).toBe("Fruits & légumes");
    expect(aisleOf(items, "Épinards")).toBe("Fruits & légumes");
    expect(aisleOf(items, "Fruits rouges")).toBe("Fruits & légumes");
    expect(items.filter((i) => i.aisle === "Autres")).toHaveLength(0);
  });
  it("eggs are counted in pieces, not '600 g'", () => {
    expect(items.find((i) => i.name === "Œufs")?.quantityLabel).toBe("11 œufs");
  });
  it("liquid broth is shown in litres, not '1000 g'", () => {
    expect(items.find((i) => i.name === "Bouillon liquide")?.quantityLabel).toBe("1 L");
  });
  it("three semolinas are ONE line", () => {
    const sem = items.filter((i) => /semoule/i.test(i.name));
    expect(sem).toHaveLength(1);
    expect(sem[0].grams).toBe(200);
  });
});

describe("quantities", () => {
  it("multiplies by persons (meal quantities are per person)", () => {
    const one = buildShoppingList([meal(["Riz basmati", 90])], 1)[0];
    const two = buildShoppingList([meal(["Riz basmati", 90])], 2)[0];
    expect(one.grams).toBe(90);
    expect(two.grams).toBe(180);
  });
  it("buyable units", () => {
    expect(buildShoppingList([meal(["Ail", 32])])[0].quantityLabel).toBe("7 gousses");
    expect(buildShoppingList([meal(["Bouillon de légumes (cube)", 25])])[0].quantityLabel).toBe("3 cubes");
    expect(buildShoppingList([meal(["Avocat", 300])])[0].quantityLabel).toBe("2 avocats");
    expect(buildShoppingList([meal(["Citron", 100])])[0].quantityLabel).toBe("1 citron");
    expect(formatQuantity(1234, null)).toMatch(/^1,24 kg$/);
    expect(formatQuantity(42, null)).toBe("45 g");
  });
  it("water is never listed; spelling variants merge", () => {
    const items = buildShoppingList([meal(["Eau", 500], ["Tomate", 100]), meal(["tomates", 100], ["Tomate cerise", 50])]);
    expect(items.find((i) => /eau/i.test(i.name))).toBeUndefined();
    expect(items.find((i) => i.name === "Tomates")?.grams).toBe(200);
  });
  it("specific rules beat general ones (huile d'olive vs olive, lait de coco vs lait)", () => {
    const items = buildShoppingList([meal(["Huile d'olive", 10], ["Olives noires", 20], ["Lait de coco", 100], ["Lait demi-écrémé", 200], ["Jus de citron", 20])]);
    expect(aisleOf(items, "Huile d'olive")).toBe("Épicerie");
    expect(aisleOf(items, "Lait de coco")).toBe("Épicerie");
    expect(aisleOf(items, "Lait")).toBe("Produits laitiers & œufs");
    expect(items.find((i) => i.name === "Jus de citron")?.quantityLabel).toBe("20 ml");
  });
  it("unknown ingredients land in Autres with their own name; aisles are ordered", () => {
    const items = buildShoppingList([meal(["Truc inconnu", 50], ["Poulet", 100], ["Riz", 100])]);
    expect(items.find((i) => i.name === "Truc inconnu")?.aisle).toBe("Autres");
    expect(groupByAisle(items).map((g) => g.aisle)).toEqual(["Viandes & poissons", "Épicerie", "Autres"]);
  });
});

describe("aisle coverage across diets (final audit: dried apricots, coconut flakes, sprouts fell into 'Autres')", () => {
  const NAMES = [
    "Abricots secs", "Flocons de coco", "Pousses d'épinards", "Pousses de soja", "Beurre de cacahuète", "Beurre d'amande", "Purée d'amande",
    "Tofu ferme", "Tempeh", "Seitan", "Edamame", "Haricots noirs", "Haricots rouges", "Pois cassés", "Levure nutritionnelle", "Sauce tomate", "Concentré de tomate",
    "Harissa", "Pesto", "Moutarde à l'ancienne", "Sauce soja sans gluten", "Chapelure", "Cacao en poudre", "Chocolat noir 70%", "Compote de pommes",
    "Mozzarella", "Ricotta", "Skyr", "Kéfir", "Fromage de chèvre frais", "Merguez halal", "Saucisse de volaille", "Kefta d'agneau", "Truite", "Moules", "Calamars",
    "Cardamome", "Clous de girofle", "Safran", "Za'atar", "Baharat", "Persil séché", "Poudre d'ail", "Cerfeuil", "Estragon",
    "Kiwi", "Ananas", "Poires", "Pêches", "Melon", "Raisin", "Grenade", "Citron vert", "Figues", "Canneberges séchées", "Baies de goji",
    "Asperges", "Artichauts", "Petits pois", "Endives", "Mâche", "Cresson", "Panais", "Chou kale", "Blettes", "Radis",
    "Porc", "Œufs", "Huile d'olive", "Riz basmati", "Quinoa", "Lentilles corail", "Pois chiches", "Flocons d'avoine", "Pâtes complètes", "Semoule", "Pain pita",
    "Poulet", "Dinde hachée", "Bœuf haché", "Saumon", "Thon", "Cabillaud", "Crevettes", "Courgette", "Aubergine", "Poivron rouge", "Oignon", "Ail", "Tomates cerises",
    "Lait d'amande", "Lait de coco", "Yaourt grec", "Feta", "Beurre", "Crème fraîche", "Miel", "Sirop d'érable", "Amandes", "Noix", "Graines de chia", "Dattes",
  ];
  it("every typical ingredient lands in a real aisle (0 in 'Autres')", () => {
    const items = buildShoppingList([meal(...NAMES.map((n): [string, number] => [n, 50]))]);
    const autres = items.filter((i) => i.aisle === "Autres").map((i) => i.name);
    expect(autres).toEqual([]);
  });
  it("nut butter is not filed as dairy butter, dried apricots are dried fruit not fresh", () => {
    const items = buildShoppingList([meal(["Beurre de cacahuète", 30], ["Abricots secs", 80], ["Abricots", 200], ["Beurre", 20])]);
    expect(items.find((i) => /oléagineux/.test(i.name))?.aisle).toBe("Épicerie");
    expect(items.find((i) => i.name === "Fruits secs")?.aisle).toBe("Fruits secs & graines");
    expect(items.find((i) => i.name === "Fruits frais")?.aisle).toBe("Fruits & légumes");
    expect(items.find((i) => i.name === "Beurre")?.aisle).toBe("Produits laitiers & œufs");
  });
});

describe("look-alike words never mis-file an ingredient", () => {
  it.each([
    ["Semoule", "Épicerie"],
    ["Poireau", "Fruits & légumes"],
    ["Pruneaux", "Fruits secs & graines"],
    ["Poires", "Fruits & légumes"],
    ["Abricots secs", "Fruits secs & graines"],
    ["Pousses de bambou", "Fruits & légumes"],
    ["Pois chiches", "Épicerie"],
    ["Lentilles vertes", "Épicerie"],
    ["Lait de coco", "Épicerie"],
    ["Lait demi-écrémé", "Produits laitiers & œufs"],
    ["Bœuf haché", "Viandes & poissons"],
    ["Moules", "Viandes & poissons"],
    ["Beurre de cacahuète", "Épicerie"],
  ])("%s -> %s", (name, aisle) => {
    expect(buildShoppingList([meal([name, 100])])[0].aisle).toBe(aisle);
  });
});
