import { describe, it, expect } from "vitest";
import { calcMealTotalsWithFoods } from "../../../supabase/functions/_shared/nutritionCalc";

let n = 0;
const f = (name: string, kcal: number | null) => ({
  id: String(++n), source: "ciqual" as const, name, kcal_per_100g: kcal, protein_per_100g: 1, carbs_per_100g: 1, fat_per_100g: 1, dataset_version: "t",
});
const FOODS = [
  f("Boisson à l'amande, nature, sans sucres ajoutés, non enrichie, préemballée", 36),
  f("Chocolat au lait aux fruits secs (noisettes, amandes, raisins, praline), tablette", 559),
  f("Amande, avec peau, sans sel ajouté", 615),
  f("Tomate ronde, crue", 17.5),
  f("Tomate farcie, préemballée", 127),
  f("Poulet blanc, viande et peau crues", 120),
  f("Pois chiche, appertisé, égoutté", 122),
  f("Pois chiche, sec", 350),
  f("Citron, zeste, cru", null),
  f("Citron, chair sans peau, sans pépins, cru", 24),
  f("Paprika, poudre", 318),
  f("Riz basmati, cru", 350),
];
const kcal100 = (name: string) => {
  const r = calcMealTotalsWithFoods(FOODS, [{ name, grams: 100 }]);
  return r.resolved[0] ? Math.round(r.resolved[0].kcal ?? 0) : null;
};

describe("nutrition matching (fallbacks never override a good match)", () => {
  it("plant milk is the drink, not chocolate or almonds", () => {
    expect(kcal100("Lait d'amande")).toBe(36);
  });
  it("noise words ('halal', 'frais', 'fumé') are ignored only when nothing matched", () => {
    expect(kcal100("Blanc de poulet halal")).toBe(120);
    expect(kcal100("Paprika fumé")).toBe(318);
  });
  it("aliases beat wrong-kind or wrong-state matches", () => {
    expect(kcal100("Tomate")).toBe(18); // not 'Tomate farcie'
    expect(kcal100("Pois chiches en conserve")).toBe(122); // not the dry 350
  });
  it("a null-kcal best match falls back to a sibling with a value", () => {
    expect(kcal100("Citron")).toBe(24);
  });
  it("exact matches are untouched", () => {
    expect(kcal100("Riz basmati, cru")).toBe(350);
  });
  it("unknown food stays unresolved (never invented)", () => {
    expect(kcal100("Ras el hanout")).toBeNull();
  });
});
