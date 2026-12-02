// meal-plan-generate — docs/03_MasterPrompts.md §5.3 task 1.
// Claude suggests meal ideas/recipes in natural language, constrained by
// the user's diet/equipment/time/budget/allergies (from their profile) and
// this week's agenda — but the kcal/macro totals shown to the user are
// ALWAYS computed by nutrition-calc against real nutrition_foods rows,
// never trusted from Claude's own text (CLA-FR-014, docs/06_AIPromptRegistry.md
// §2.9). This function calls Claude for the meal plan (names + ingredient
// lists only, no numbers), then computes the real, traceable totals per meal,
// then persists everything into meal_plans.
//
// Step 1 (client test 2026-11-27, B1/B2/G1/G3): week_start/day keys are Paris
// calendar dates (never toISOString of a Paris-midnight instant, which is the
// previous UTC day); the plan covers the remaining days of the chosen week up
// to Sunday (week_offset 0|1); generation is split into parallel chunks so up
// to 7 days fit the time budget; errors are mapped to safe messages.
//
// Rules from docs/01_ScopeDocument.md §4.10: +200 kcal target on a day
// that has a sport-related agenda item; a day with 3+ appointments gets a
// "quick meals" instruction in the prompt for that day specifically.
import { corsHeaders } from "../_shared/cors.ts";
import { getUserClient, getUserId } from "../_shared/auth.ts";
import { callClaudeStructured, logTokenUsage } from "../_shared/claude.ts";
import { checkDailyMessageLimit } from "../_shared/rateLimit.ts";
import { checkEntitlement } from "../_shared/entitlement.ts";
import { calcMealTotalsWithFoods, fetchAllFoods } from "../_shared/nutritionCalc.ts";
import { addDaysToKey, todayParisKey, weekStartKeyFor } from "../_shared/weekDates.ts";
import { parisDateParts, parisMidnightInstant } from "../_shared/dateContext.ts";
import { errorResponse } from "../_shared/errors.ts";
import { buildExclusions, describeExclusions, violates } from "../_shared/dietRules.ts";
import { mealPlanGenerateOutputSchema } from "../_shared/schemas.ts";

// Per chunk (<= CHUNK_DAYS days x 3 meals). Earlier diagnostics: 5 days used
// 2790-2863 output tokens against a 3000 cap (truncation => "days: expected
// array"), so each chunk gets generous headroom.
const MAX_TOKENS = 5000;
// Each chunk is its own Claude call, run in parallel, so total latency is the
// slowest chunk (~35-40s), not the sum. Client timeout is 100s.
const CLAUDE_TIMEOUT_MS = 75_000;
const CHUNK_DAYS = 4;
const MEAL_SLOTS = ["breakfast", "lunch", "dinner"] as const;
const DAY_NAMES = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
// "course" deliberately excluded despite meaning "running" in a sport
// context — in French it much more commonly means "errand"/"grocery run"
// ("faire des courses"), and a false-positive sport-day here silently
// inflates someone's calorie target for no reason. "footing"/"jogging" are
// the safer, unambiguous French terms for a run.
const SPORT_KEYWORDS = ["sport", "muscu", "footing", "jogging", "running", "gym", "fitness", "yoga", "piscine", "vélo", "velo", "entraînement", "entrainement"];

type MealDay = ReturnType<typeof mealPlanGenerateOutputSchema.parse>["days"][number];

interface DayInfo {
  dayOffset: number; // 0 = Monday ... 6 = Sunday
  dateKey: string; // Paris calendar date YYYY-MM-DD
  isBusy: boolean;
  isSportDay: boolean;
  appointmentCount: number;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const userId = await getUserId(req);
    if (!userId) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "content-type": "application/json" } });
    }
    const client = getUserClient(req)!;

    const { entitled } = await checkEntitlement(client, userId);
    if (!entitled) {
      return new Response(JSON.stringify({ error: "Un abonnement actif est requis pour utiliser cette fonctionnalité." }), {
        status: 402,
        headers: { ...corsHeaders, "content-type": "application/json" },
      });
    }

    const { allowed } = await checkDailyMessageLimit(client, userId);
    if (!allowed) {
      return new Response(JSON.stringify({ error: "Limite quotidienne atteinte." }), { status: 429, headers: { ...corsHeaders, "content-type": "application/json" } });
    }

    const startedAt = Date.now();
    const reqBody = await req.json().catch(() => ({}));
    const weekOffset = reqBody?.week_offset === 1 ? 1 : 0;

    const { data: profileRow } = await client.from("profiles").select("nutrition").eq("user_id", userId).maybeSingle();
    const nutrition = (profileRow?.nutrition as Record<string, unknown> | null) ?? {};

    // Monday of the chosen Paris week, as a plain calendar key — the SAME
    // convention the client uses to read (dateKey(getWeekStart())).
    const weekStartKey = weekStartKeyFor(weekOffset);
    const weekEndKey = addDaysToKey(weekStartKey, 7); // exclusive
    const todayKey = todayParisKey();

    const { data: agendaRows, error: agendaError } = await client
      .from("calendar_items")
      .select("title, starts_at")
      .eq("user_id", userId)
      .gte("starts_at", parisMidnightInstant(weekStartKey).toISOString())
      .lt("starts_at", parisMidnightInstant(weekEndKey).toISOString())
      .neq("status", "cancelled");
    if (agendaError) throw agendaError;

    // Group agenda items by their PARIS calendar day (not by the UTC prefix
    // of starts_at, which misfiles items near Paris midnight).
    const itemsByDay = new Map<string, string[]>();
    for (const r of agendaRows ?? []) {
      const k = parisDateParts(new Date(String(r.starts_at))).iso;
      const list = itemsByDay.get(k) ?? [];
      list.push(String(r.title));
      itemsByDay.set(k, list);
    }

    // The accepted weekly plan of this week (Prep) also informs the meals:
    // a day whose plan tasks mention sport gets the sport-day calorie bump.
    const { data: planRow } = await client.from("weekly_plans").select("plan").eq("user_id", userId).eq("week_start", weekStartKey).eq("status", "accepted").maybeSingle();
    const planTitlesByDay = new Map<string, string[]>();
    for (const j of ((planRow?.plan as { jours?: { date?: string; tache_1?: string; taches_3?: string[] }[] } | null)?.jours ?? [])) {
      if (j.date) planTitlesByDay.set(j.date, [j.tache_1, ...(j.taches_3 ?? [])].filter((t): t is string => typeof t === "string" && t.length > 0));
    }

    // Per-day agenda signal: count of appointments (busy-day rule) and
    // whether any item looks sport-related (sport-day +200kcal rule) —
    // both deterministic, computed here in code, never left for the model
    // to infer. Days already past (current week only) are not planned.
    const allDays: DayInfo[] = Array.from({ length: 7 }, (_, i) => {
      const dateKey = addDaysToKey(weekStartKey, i);
      const titles = itemsByDay.get(dateKey) ?? [];
      return {
        dayOffset: i,
        dateKey,
        isBusy: titles.length >= 3,
        isSportDay: [...titles, ...(planTitlesByDay.get(dateKey) ?? [])].some((t) => SPORT_KEYWORDS.some((kw) => t.toLowerCase().includes(kw))),
        appointmentCount: titles.length,
      };
    });
    const dayInfo = allDays.filter((d) => d.dateKey >= todayKey);
    if (dayInfo.length === 0) {
      return new Response(JSON.stringify({ error: "Cette semaine est terminée — génère le plan de la semaine prochaine.", code: "week_over" }), {
        status: 400,
        headers: { ...corsHeaders, "content-type": "application/json" },
      });
    }

    // The user's own target is respected (it is their profile), but a value
    // outside a physiologically sane 1200-5000 kcal/day (typo such as "23" or
    // "23000") falls back to the default instead of producing absurd portions.
    const rawTarget = Number(nutrition.caloriesCible);
    const baseCalories = rawTarget >= 1200 && rawTarget <= 5000 ? rawTarget : 2200;
    // Hard exclusions come from BOTH the diet and the "foods to avoid" field
    // (previously only the diet reached this prompt, so "sans lactose" was
    // ignored). They are also enforced in code after generation.
    const exclusions = buildExclusions(nutrition.alimentation, nutrition.aliments_eviter);
    const avoidText = String(nutrition.aliments_eviter ?? "").trim();
    const persons = Math.max(1, Math.round(Number(nutrition.personnes) || 1));
    const systemPrompt = `Tu es un nutritionniste IA pour Claré. Réponds via l'outil fourni, jamais en texte libre.

Profil : régime ${nutrition.alimentation || "standard"}${avoidText ? `, à éviter absolument : ${avoidText}` : ""}, équipements : ${nutrition.equipements || "four, plaques"}, temps cuisine : ${nutrition.tempsCuisine || "normal"}, objectif : ${nutrition.objectifNutrition || "maintien"}, budget courses : ${nutrition.budget || "80"}€/semaine.

QUANTITÉS PAR PERSONNE : toutes les quantités en grammes sont pour UNE SEULE personne (le foyer compte ${persons} personne(s), mais la liste de courses multipliera elle-même). Cible : ${baseCalories} kcal par personne et par jour, répartis environ 25 % au petit-déjeuner, 40 % au déjeuner, 35 % au dîner. Dimensionne les portions pour atteindre cette cible (ex. féculents crus ≈ 60-90 g, viande/poisson ≈ 120-150 g par repas, huile ≈ 10 g).

RÈGLE ABSOLUE — respecte strictement le régime alimentaire et les aliments à éviter indiqués (ex: si "halal", aucun porc/alcool/produit non-halal ; si "végétarien", aucune viande/poisson ; si "sans gluten", aucun ingrédient contenant du gluten ; "lactose" = aucun lait, fromage, yaourt, beurre, crème, feta, etc. ; seules les alternatives végétales sont permises).${exclusions.length ? ` Exclusions actives : ${describeExclusions(exclusions)}.` : ""} Une violation de cette règle est inacceptable.

Pour chaque repas, donne uniquement le nom du plat et la liste des ingrédients avec leur quantité en grammes — NE calcule et N'invente AUCUN chiffre de calories/macros toi-même, un système déterministe s'en charge séparément à partir de tes ingrédients. Écris les noms d'ingrédients simples (ex. "Blanc de poulet", "Riz basmati", "Huile d'olive") sans marque ni mention halal.`;

    const mealSchema = {
      type: "object",
      properties: {
        title: { type: "string" },
        ingredients: {
          type: "array",
          items: {
            type: "object",
            properties: { name: { type: "string" }, grams: { type: "number", exclusiveMinimum: 0 } },
            required: ["name", "grams"],
          },
        },
      },
      required: ["title", "ingredients"],
    };
    const daySchema = {
      type: "object",
      properties: {
        day_offset: { type: "number" },
        breakfast: mealSchema,
        lunch: mealSchema,
        dinner: mealSchema,
      },
      required: ["day_offset", "breakfast", "lunch", "dinner"],
    };

    // One Claude call for a slice of the days. Retries once if the answer
    // has no usable day (observed intermittent empty/invalid tool input).
    const generateChunk = async (chunk: DayInfo[]) => {
      const dayRulesText = chunk
        .map((d) => {
          const notes: string[] = [];
          if (d.isSportDay) notes.push(`jour de sport détecté dans l'agenda → cible +200 kcal (soit ~${baseCalories + 200} kcal)`);
          if (d.isBusy) notes.push(`journée chargée (${d.appointmentCount} rendez-vous) → repas rapides à préparer uniquement`);
          return `day_offset ${d.dayOffset} = ${DAY_NAMES[d.dayOffset]} (${d.dateKey})${notes.length ? " — " + notes.join(", ") : ""}`;
        })
        .join("\n");
      const msg = `Génère les 3 repas du jour (petit-déjeuner, déjeuner, dîner) pour chacun de ces jours, avec ingrédients précis en grammes. Utilise exactement les valeurs day_offset indiquées.

Jours à planifier :
${dayRulesText}`;
      const wanted = new Set(chunk.map((d) => d.dayOffset));
      // Keep the best answer across attempts, one entry per day_offset (the
      // model occasionally repeats or skips a day; meal_plans has no unique
      // constraint, so a repeated day would create duplicate rows). A retry
      // only happens while some requested day is still missing.
      const got = new Map<number, MealDay>();
      let lastError: unknown = null;
      for (let attempt = 0; attempt < 2 && got.size < wanted.size; attempt++) {
        let result: unknown;
        try {
          const call = await callClaudeStructured({
            systemPrompt,
            messages: [{ role: "user", content: msg }],
            toolName: "meal_plan_suggestions",
            toolDescription: "Génère les suggestions de repas (noms + ingrédients, sans chiffres calculés) pour les jours demandés.",
            outputSchema: {
              type: "object",
              properties: { days: { type: "array", items: daySchema } },
              required: ["days"],
            },
            maxTokens: MAX_TOKENS,
            timeoutMs: CLAUDE_TIMEOUT_MS,
          });
          logTokenUsage("meal-plan-generate", userId, call.usage);
          result = call.result;
        } catch (e) {
          // A provider/timeout error on a retry must not discard days we
          // already have from the first attempt.
          lastError = e;
          if (got.size > 0) break;
          throw e;
        }
        const parsed = mealPlanGenerateOutputSchema.safeParse(result);
        if (parsed.success) {
          for (const d of parsed.data.days) {
            if (wanted.has(d.day_offset) && !got.has(d.day_offset)) got.set(d.day_offset, d);
          }
        } else {
          console.error(
            JSON.stringify({
              event: "meal_plan_chunk_invalid",
              attempt,
              issues: parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`),
            })
          );
        }
      }
      if (got.size === 0) throw lastError ?? new Error("Claude n'a retourné aucune suggestion de repas valide");

      // Diet/allergy enforcement: if any ingredient breaks an exclusion, ask
      // once more for ONLY the offending days, naming the offending items.
      // A replacement is kept only if it has fewer violations than before.
      if (exclusions.length > 0) {
        const countViolations = (d: MealDay) => MEAL_SLOTS.reduce((n, slot) => n + (d[slot]?.ingredients ?? []).filter((i) => violates(i.name, exclusions)).length, 0);
        const bad = [...got.values()].filter((d) => countViolations(d) > 0);
        // Time budget: the client gives up at 100s, so the repair call is skipped when generation already took long (offending lines are still dropped below).
        if (bad.length > 0 && Date.now() - startedAt < 55_000) {
          const listing = bad
            .map((d) => `day_offset ${d.day_offset} : ${MEAL_SLOTS.flatMap((slot) => (d[slot]?.ingredients ?? []).filter((i) => violates(i.name, exclusions)).map((i) => i.name)).join(", ")}`)
            .join("\n");
          console.error(JSON.stringify({ event: "meal_plan_diet_violation", days: bad.map((d) => d.day_offset), exclusions: describeExclusions(exclusions) }));
          try {
            const call = await callClaudeStructured({
              systemPrompt,
              messages: [
                {
                  role: "user",
                  content: `${msg}\n\nCORRECTION OBLIGATOIRE : ta proposition précédente contenait des ingrédients INTERDITS pour ce profil (${describeExclusions(exclusions)}). Régénère UNIQUEMENT ces jours, sans aucun de ces ingrédients ni équivalent :\n${listing}`,
                },
              ],
              toolName: "meal_plan_suggestions",
              toolDescription: "Génère les suggestions de repas corrigées pour les jours demandés.",
              outputSchema: { type: "object", properties: { days: { type: "array", items: daySchema } }, required: ["days"] },
              maxTokens: MAX_TOKENS,
              timeoutMs: 40_000,
            });
            logTokenUsage("meal-plan-generate", userId, call.usage);
            const fixed = mealPlanGenerateOutputSchema.safeParse(call.result);
            if (fixed.success) {
              for (const nd of fixed.data.days) {
                const old = got.get(nd.day_offset);
                if (old && countViolations(nd) < countViolations(old)) got.set(nd.day_offset, nd);
              }
            }
          } catch (e) {
            console.error(JSON.stringify({ event: "meal_plan_diet_repair_failed", detail: e instanceof Error ? e.message.slice(0, 200) : String(e) }));
          }
        }
      }
      if (got.size < wanted.size) {
        console.error(JSON.stringify({ event: "meal_plan_chunk_partial", wanted: [...wanted], got: [...got.keys()] }));
      }
      return [...got.values()];
    };

    const chunks: DayInfo[][] = [];
    for (let i = 0; i < dayInfo.length; i += CHUNK_DAYS) chunks.push(dayInfo.slice(i, i + CHUNK_DAYS));
    const days = (await Promise.all(chunks.map(generateChunk))).flat();

    // Every meal's real numbers come from nutrition-calc's shared core,
    // called in-process rather than trusting anything from the Claude
    // response above. nutrition_foods is fetched ONCE for the whole plan.
    const foods = await fetchAllFoods(client);

    const mealPlanRows: {
      user_id: string;
      week_start: string;
      day: string;
      meal_slot: string;
      title: string;
      ingredients: unknown;
      calories: number | null;
      protein_g: number | null;
      carbs_g: number | null;
      fat_g: number | null;
      calculation_source: string | null;
      calculation_version: string;
      generation_status: string;
    }[] = [];

    const infoByOffset = new Map(dayInfo.map((d) => [d.dayOffset, d]));
    const SLOT_SHARE = { breakfast: 0.25, lunch: 0.4, dinner: 0.35 } as const;
    const roundGrams = (g: number) => (g < 20 ? Math.max(1, Math.round(g)) : Math.round(g / 5) * 5);
    for (const day of days) {
      const info = infoByOffset.get(day.day_offset);
      if (!info) continue;

      // 1. Collect the day's meals with only valid, permitted ingredient lines.
      const meals: { slot: (typeof MEAL_SLOTS)[number]; title: string; ingredients: { name: string; grams: number }[] }[] = [];
      for (const slot of MEAL_SLOTS) {
        const meal = day[slot];
        if (!meal || !meal.ingredients?.length) continue;
        // Defense-in-depth: drop bad quantity lines (0/negative/non-finite grams) ...
        let ingredients = meal.ingredients.filter((ing) => typeof ing.name === "string" && ing.name.trim() && Number.isFinite(ing.grams) && ing.grams > 0);
        // ... and, as the last line of defence after the repair call, any line
        // that still breaks the user's diet/allergy (never save a forbidden food).
        if (exclusions.length > 0) {
          const kept = ingredients.filter((ing) => !violates(ing.name, exclusions));
          if (kept.length < ingredients.length) {
            console.error(JSON.stringify({ event: "meal_plan_diet_line_dropped", day: info.dateKey, slot, dropped: ingredients.filter((i) => violates(i.name, exclusions)).map((i) => i.name) }));
          }
          ingredients = kept;
        }
        if (ingredients.length === 0) continue;
        meals.push({ slot, title: meal.title, ingredients });
      }
      if (meals.length === 0) continue;

      // 2. Deterministic calorie targeting. The model sizes portions freely
      // (client saw 2378 / 3385 / 3662 kcal against a 2300 target), so if the
      // computed day total is outside +/-10% of the target (+200 on sport
      // days) every quantity of that day is scaled by one factor (clamped to
      // 0.6-1.6 so a bad estimate can never produce absurd portions).
      const fullDayTarget = baseCalories + (info.isSportDay ? 200 : 0);
      const scaleMeal = (m: (typeof meals)[number], factor: number) => {
        m.ingredients = m.ingredients.map((i) => ({ name: i.name, grams: roundGrams(i.grams * factor) }));
      };
      let calcs = meals.map((m) => calcMealTotalsWithFoods(foods, m.ingredients));
      const before = calcs.reduce((acc, c) => acc + c.totals.kcal, 0);
      // 2a. Per-meal: a 1200 kcal porridge is wrong even if the day adds up.
      // A meal outside +/-30% of its slot's share (25/40/35 %) is rescaled.
      meals.forEach((m, idx) => {
        const slotTarget = fullDayTarget * SLOT_SHARE[m.slot];
        const k = calcs[idx].totals.kcal;
        if (k > 0 && (k < slotTarget * 0.7 || k > slotTarget * 1.3)) scaleMeal(m, Math.min(1.6, Math.max(0.5, slotTarget / k)));
      });
      calcs = meals.map((m) => calcMealTotalsWithFoods(foods, m.ingredients));
      // 2b. Day total: up to two passes to land within +/-8% of the target.
      const dayTarget = fullDayTarget * meals.reduce((acc, m) => acc + SLOT_SHARE[m.slot], 0);
      for (let pass = 0; pass < 2; pass++) {
        const total = calcs.reduce((acc, c) => acc + c.totals.kcal, 0);
        if (total <= 0 || (total >= dayTarget * 0.92 && total <= dayTarget * 1.08)) break;
        const factor = Math.min(1.6, Math.max(0.6, dayTarget / total));
        for (const m of meals) scaleMeal(m, factor);
        calcs = meals.map((m) => calcMealTotalsWithFoods(foods, m.ingredients));
      }
      const after = calcs.reduce((acc, c) => acc + c.totals.kcal, 0);
      if (Math.abs(after - before) > 1) {
        console.log(JSON.stringify({ event: "meal_plan_day_scaled", day: info.dateKey, before_kcal: Math.round(before), after_kcal: Math.round(after), target_kcal: Math.round(dayTarget) }));
      }

      // 3. Persist rows.
      meals.forEach((m, idx) => {
        const calc = calcs[idx];
        const sources = new Set(calc.resolved.map((r) => r.source));
        const calculationSource = sources.size === 0 ? null : sources.size > 1 ? "mixed" : [...sources][0];
        const allUnresolved = calc.unresolved.length === m.ingredients.length;
        mealPlanRows.push({
          user_id: userId,
          week_start: weekStartKey,
          day: info.dateKey,
          meal_slot: m.slot,
          title: m.title,
          ingredients: m.ingredients.map((ing) => {
            const match = calc.resolved.find((r) => r.name === ing.name);
            return { name: ing.name, grams: ing.grams, nutrition_food_id: match?.matched_food_id ?? null };
          }),
          calories: allUnresolved ? null : calc.totals.kcal,
          protein_g: allUnresolved ? null : calc.totals.protein_g,
          carbs_g: allUnresolved ? null : calc.totals.carbs_g,
          fat_g: allUnresolved ? null : calc.totals.fat_g,
          calculation_source: calculationSource,
          calculation_version: "nutrition-calc-v1",
          generation_status: calc.unresolved.length === 0 ? "ok" : "partial_unknown_items",
        });
      });
    }

    if (mealPlanRows.length === 0) throw new Error("Aucun repas n'a pu être calculé");

    // A new plan supersedes any prior rows for this exact week. Runs via the
    // replace_week_meal_plans RPC (migration 0015) so delete+insert is one
    // atomic transaction.
    const { data: inserted, error: replaceError } = await client.rpc("replace_week_meal_plans", {
      p_user_id: userId,
      p_week_start: weekStartKey,
      p_rows: mealPlanRows,
    });
    if (replaceError) throw replaceError;

    return new Response(JSON.stringify({ meal_plans: inserted, week_start: weekStartKey }), {
      headers: { ...corsHeaders, "content-type": "application/json" },
    });
  } catch (err) {
    return errorResponse("meal-plan-generate", err);
  }
});
