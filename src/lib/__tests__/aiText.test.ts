import { describe, expect, it } from "vitest";
import { cleanAiText, cleanStringsDeep, frenchDayLabel, looksTruncated, replaceIsoDates, toBoundedInt } from "../../../supabase/functions/_shared/aiText";

describe("aiText", () => {
  it("formats ISO dates in French, ranges included", () => {
    expect(frenchDayLabel("2026-12-07")).toBe("lundi 7 décembre");
    expect(replaceIsoDates("Semaine 2026-12-07 – 2026-12-13 !")).toBe("Semaine lundi 7 décembre – dimanche 13 décembre !");
    expect(replaceIsoDates("version 2026-13-45 et 12026-12-07")).toContain("2026-13-45");
  });
  it("strips markdown from the real Focus sample and keeps text", () => {
    expect(cleanAiText("**Mode focus lancé** : respire.")).toBe("Mode focus lancé : respire.");
    expect(cleanAiText("## Titre\n- point un\n- point deux")).toBe("Titre\npoint un\npoint deux");
  });
  it("coerces the real messy bilan/recipe values", () => {
    expect(toBoundedInt("78/100 | Sport 100/100 · Finances 50/100", 0, 100)).toBe(78);
    expect(toBoundedInt("~2250 (portion 2 : poulet 450g cuit + légumes 250g)", 0, 5000)).toBe(2250);
    expect(toBoundedInt(250, 0, 100)).toBe(100);
    expect(toBoundedInt("n/a", 0, 100)).toBeUndefined();
    expect(toBoundedInt("7,5", 0, 100)).toBe(8);
  });
  it("cleans nested strings but keeps machine dates", () => {
    const out = cleanStringsDeep({ message: "Décalé au 2026-12-08 **ok**", moved: [{ date: "2026-12-08", titre: "RDV **x**" }] });
    expect(out.message).toBe("Décalé au mardi 8 décembre ok");
    expect(out.moved[0].date).toBe("2026-12-08");
    expect(out.moved[0].titre).toBe("RDV x");
  });
  it("detects cut-off text", () => {
    expect(looksTruncated("Belle journée, continue")).toBe(true);
    expect(looksTruncated("Belle journée, continue ainsi.")).toBe(false);
    expect(looksTruncated("Bravo 💪")).toBe(false);
    expect(looksTruncated("")).toBe(true);
  });
});

import { extractLieux } from "../../../supabase/functions/_shared/lieux";
describe("extractLieux", () => {
  it("keeps valid places, trims, caps at 20 and ignores junk", () => {
    const prefs = { saved_places: [{ id: 1, nom: "Maison", categorie: "domicile", ville: "Rennes" }, { nom: "Bureau", categorie: "travail", ville: "Nantes", notes: "x".repeat(300) }, { categorie: "x" }, null, "str", { nom: "  " }] };
    const out = extractLieux(prefs);
    expect(out.map((l) => l.nom)).toEqual(["Maison", "Bureau"]);
    expect(out[1].notes?.length).toBe(120);
    expect(extractLieux({ saved_places: Array.from({ length: 40 }, (_, i) => ({ nom: "L" + i })) })).toHaveLength(20);
    expect(extractLieux(null)).toEqual([]);
    expect(extractLieux({})).toEqual([]);
  });
});
