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
