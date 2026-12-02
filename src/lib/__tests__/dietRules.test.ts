import { describe, it, expect } from "vitest";
import { buildExclusions, violates } from "../../../supabase/functions/_shared/dietRules";

const flagged = (diet: string, avoid: string, names: string[]) => {
  const ex = buildExclusions(diet, avoid);
  return names.filter((n) => violates(n, ex));
};

describe("dietRules - the client's profile (halal + lactose)", () => {
  const diet = "halal-20572", avoid = "lactose-20572";
  it("flags every dairy / pork / alcohol item the client saw or could see", () => {
    const bad = ["Feta", "Yaourt nature", "Fromage frais", "Fromage râpé", "Lait demi-écrémé", "Beurre", "Crème fraîche", "Mozzarella", "Parmesan", "Fromage blanc", "Jambon de porc", "Lardons", "Vin rouge", "Gélatine"];
    expect(flagged(diet, avoid, bad)).toEqual(bad);
  });
  it("does NOT flag legitimate foods", () => {
    const ok = ["Lait de coco", "Lait d'amande", "Yaourt au soja", "Crème de coco", "Beurre de cacahuète", "Blanc de poulet halal", "Œufs", "Bœuf haché halal", "Riz basmati", "Lentilles corail", "Vinaigre balsamique", "Jambon de dinde halal", "Noix de coco râpée", "Huile d'olive", "Pain pita", "Saumon", "Flocons d'avoine"];
    expect(flagged(diet, avoid, ok)).toEqual([]);
  });
});

describe("dietRules - other diets", () => {
  it("gluten", () => {
    expect(flagged("standard", "gluten", ["Pâtes", "Farine de blé", "Pain complet", "Couscous", "Boulgour"]).length).toBe(5);
    expect(flagged("standard", "gluten", ["Riz", "Farine de riz", "Sarrasin", "Pâtes de lentilles", "Quinoa"])).toEqual([]);
  });
  it("vegetarian and vegan", () => {
    expect(flagged("végétarien", "", ["Poulet", "Saumon", "Thon", "Jambon", "Bouillon de bœuf"]).length).toBe(5);
    expect(flagged("végétarien", "", ["Tofu", "Œufs", "Fromage", "Lentilles", "Bouillon de légumes"])).toEqual([]);
    expect(flagged("vegan", "", ["Œufs", "Miel", "Lait", "Poulet", "Fromage"]).length).toBe(5);
  });
  it("allergies and literal items", () => {
    expect(flagged("standard", "arachides", ["Cacahuètes", "Beurre de cacahuète"]).length).toBe(2);
    expect(flagged("standard", "fruits de mer", ["Crevettes", "Moules"]).length).toBe(2);
    expect(flagged("standard", "fraises, coriandre", ["Fraises", "Coriandre fraîche", "Pommes"])).toEqual(["Fraises", "Coriandre fraîche"]);
  });
  it("no restriction -> nothing flagged", () => {
    expect(flagged("standard", "", ["Porc", "Lait", "Vin"])).toEqual([]);
  });
});
