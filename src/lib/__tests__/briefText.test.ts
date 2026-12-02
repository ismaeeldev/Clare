import { describe, it, expect, afterEach, vi } from "vitest";
import { stripMarkdown, shortenText, normalizeBriefDays } from "../../../supabase/functions/_shared/briefText";
import { briefWeek, parisTimeLabel, monthStartKeyParis } from "../../../supabase/functions/_shared/weekDates";
import { sanitizeBrief } from "../plainText";

afterEach(() => vi.useRealTimers());

const CLIENT_BLOB =
  "**SEMAINE DU 1-7 DÉCEMBRE 2026** *Objectif : Signer 2 nouveaux clients* | Charge : normale - **LUNDI 30/11** — Sport + Prospection - Matin : Session sport - **MARDI 1/12** — Offensive commerciale. " +
  "- **PLAN REPAS SEMAINE** (objectif perte, 2300 kcal/j, halal) - **COURSES** (budget 175€) - **ALERTE COHÉRENCE** : Ton score miroir est bas. Adapté de Jim Rohn. " +
  "Une longue suite de détails qui ne devrait jamais être dans le résumé. ".repeat(10);

describe("stripMarkdown / shortenText (client's unreadable brief, B4)", () => {
  it("removes ** and list dashes and headings", () => {
    const out = stripMarkdown("**Gras** et *italique*\n- point un\n- point deux\n## Titre\n1. premier");
    expect(out).not.toMatch(/\*|^-|#/m);
    expect(out).toContain("Gras et italique");
    expect(out).toContain("point un");
  });
  it("keeps emoji, euros, apostrophes and normal hyphens", () => {
    expect(stripMarkdown("🎯 Objectif 5 500 € — l'important : rendez-vous à 10 h")).toBe("🎯 Objectif 5 500 € — l'important : rendez-vous à 10 h");
  });
  it("a whole-week dump is cut to a short plain resume", () => {
    const out = shortenText(CLIENT_BLOB, 420);
    expect(out.length).toBeLessThanOrEqual(425);
    expect(out).not.toContain("**");
    expect(out.trim().length).toBeGreaterThan(50);
  });
});

describe("normalizeBriefDays (week title / dates come from code)", () => {
  const week = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"].map((weekday, i) => ({ weekday, key: `2026-11-${30 + i > 30 ? "" : ""}${["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"][i]}`.replace("2026-11-2026", "2026") }));
  const keys = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"];
  const w = week.map((x, i) => ({ weekday: x.weekday, key: keys[i] }));

  it("forces real dates and weekday names, one entry per day, in order", () => {
    const model = [
      { jour: "Mardi", date: "01/12", conseil: "**Prospecte**" },
      { jour: "lundi", date: "30 novembre", tache_1: "- Appeler" },
      { jour: "Mercredi", date: "2026-12-02" },
    ];
    const out = normalizeBriefDays(model, w);
    expect(out).toHaveLength(7);
    expect(out.map((d) => d.date)).toEqual(keys);
    expect(out[0]).toMatchObject({ jour: "Lundi", tache_1: "Appeler" });
    expect(out[1]).toMatchObject({ jour: "Mardi", conseil: "Prospecte" });
    expect(out[3]).toEqual({ jour: "Jeudi", date: "2026-12-03" }); // skipped day = empty shell, never invented
  });
  it("positional fallback only when exactly 7 came back", () => {
    const seven = keys.map((_, i) => ({ jour: `Day ${i}`, date: `x${i}`, conseil: `c${i}` }));
    expect(normalizeBriefDays(seven, w).map((d) => d.conseil)).toEqual(["c0", "c1", "c2", "c3", "c4", "c5", "c6"]);
    expect(normalizeBriefDays(seven.slice(0, 4), w)[0].conseil).toBeUndefined();
  });
});

describe("briefWeek: Fri/Sat/Sun plan next week (the client's 1-7 Dec brief)", () => {
  it.each([
    ["2026-11-27T09:30:00Z", "2026-11-30", 1], // Friday
    ["2026-11-28T12:00:00Z", "2026-11-30", 1], // Saturday
    ["2026-11-29T12:00:00Z", "2026-11-30", 1], // Sunday
    ["2026-11-30T10:00:00Z", "2026-11-30", 0], // Monday
    ["2026-12-03T10:00:00Z", "2026-11-30", 0], // Thursday
  ])("%s -> week starting %s (offset %i)", (iso, start, offset) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(iso));
    const b = briefWeek();
    expect(b.startKey).toBe(start);
    expect(b.offset).toBe(offset);
    expect(b.days).toHaveLength(7);
    expect(b.endKey).toBe("2026-12-06");
    expect(b.label).toBe("du lundi 30 novembre au dimanche 6 décembre 2026");
  });
});

describe("Paris time helpers (Edge runtime is UTC)", () => {
  it("shows Paris clock time, not UTC", () => {
    expect(parisTimeLabel("2026-12-01T07:00:00Z")).toBe("08:00"); // winter UTC+1
    expect(parisTimeLabel("2026-07-01T07:00:00Z")).toBe("09:00"); // summer UTC+2
  });
  it("month start is the Paris month, even in the last Paris hour of the previous month", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-30T23:30:00Z")); // 00:30 on 1 Dec in Paris
    expect(monthStartKeyParis()).toBe("2026-12-01");
  });
});

describe("sanitizeBrief (older stored briefs)", () => {
  it("cleans resume, caps priorities at 3, cleans days", () => {
    const b = sanitizeBrief({ resume: CLIENT_BLOB, priorites: ["**a**", "b", "c", "d", "e"], jours: [{ jour: "Lundi", date: "2026-11-30", conseil: "**x**" }] });
    expect(b.resume).not.toContain("**");
    expect(b.priorites).toEqual(["a", "b", "c"]);
    expect(b.jours?.[0].conseil).toBe("x");
  });
});
