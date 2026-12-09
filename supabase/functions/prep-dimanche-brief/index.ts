// prep-dimanche-brief — server-side replacement for PrepDimancheScreen's
// 2-call weekly brief generation, mapping to
// docs/06_AIPromptRegistry.md §2.5 (weekly-summary) + §2.6
// (weekly-plan-generate) combined into one function since the original
// client-side flow always calls both together and merges their output.
//
// coherence score and "projets négligés" are deterministic calculations
// (registry §2.10 — coherence-score is explicitly "pure calculation, no
// AI") — computed client-side (calculerCoherence.ts, unchanged) and passed
// in as request body fields, never recomputed or invented here.
//
// Guardrail per §2.6: failure at this step must not overwrite the
// previously accepted weekly_plans row — this function still only returns
// the generated brief and never writes weekly_plans itself; the explicit
// user Accept action in PrepDimancheScreen.tsx (via weeklyPlanRepo.ts,
// Step 6) is what persists it, so a failed/retried generation here can
// never touch the previously accepted row.
import { corsHeaders } from "../_shared/cors.ts";
import { getUserClient, getUserId } from "../_shared/auth.ts";
import { buildFullContext } from "../_shared/fullContext.ts";
import { buildSystemPrompt } from "../_shared/buildSystemPrompt.ts";
import { callClaudeStructured, logTokenUsage } from "../_shared/claude.ts";
import { capResponse, checkDailyMessageLimit } from "../_shared/rateLimit.ts";
import { checkEntitlement } from "../_shared/entitlement.ts";
import { prepDimancheSummarySchema, prepDimanchePlanSchema } from "../_shared/schemas.ts";
import { briefWeek } from "../_shared/weekDates.ts";
import { normalizeBriefDays, shortenText, type BriefDay } from "../_shared/briefText.ts";
import { errorResponse } from "../_shared/errors.ts";
import { cleanAiText, cleanStringsDeep, frenchDayLabel } from "../_shared/aiText.ts";

// Was 2000/2500 — a 2nd round of diagnostic logging (client still
// reported failures after the first 48s-timeout fix) showed BOTH calls
// repeatedly hitting their max_tokens cap: weekly_plan stopped at exactly
// 2500 output tokens with stop_reason "max_tokens" and an EMPTY input
// (truncated before even starting the "jours" key — the exact reported
// "jours: expected array, received undefined"), and weekly_summary hit
// its 2000-token cap mid-generation, sometimes truncating "courses"
// mid-array into a malformed partial value ("courses: expected array,
// received string"). weekly_plan generates 7 days of richer content than
// meal-plan-generate's per-meal ingredient lists (jour/date/alerte/
// conseil/tache_1/taches_3[]/taches_5[]/repasMidi/repasSoir each) and
// needed a correspondingly bigger budget once actually measured.
const MAX_TOKENS_SUMMARY = 4000;
const MAX_TOKENS_PLAN = 8000;
// Larger token budgets mean longer real generation time, so the per-call
// timeout needs enough room too — diagnostic data showed calls already
// taking 46-52s wall-clock even at the OLD (truncated) token budgets,
// and one genuine 48s timeout was observed. 90s gives real headroom for
// the bigger generations above; the two calls run in parallel via
// Promise.all, so total added latency is the slower of the two, not
// their sum. Client-side timeout bumped to match (PrepDimancheScreen.tsx).
const CLAUDE_TIMEOUT_MS = 90_000;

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

    const { allowed, count } = await checkDailyMessageLimit(client, userId);
    if (!allowed) {
      return capResponse(count);
    }

    // The real meal plan of the planned week (Nutrition) is the ONLY source of
    // meals shown in the brief; the model no longer invents a second,
    // contradictory one (client test B5).
    const week0 = briefWeek();
    const { data: mealRows } = await client.from("meal_plans").select("day, meal_slot, title").eq("user_id", userId).eq("week_start", week0.startKey);
    const mealByDay = new Map<string, { lunch?: string; dinner?: string }>();
    for (const m of mealRows ?? []) {
      const entry = mealByDay.get(String(m.day)) ?? {};
      if (m.meal_slot === "lunch") entry.lunch = String(m.title);
      if (m.meal_slot === "dinner") entry.dinner = String(m.title);
      mealByDay.set(String(m.day), entry);
    }

    const body = await req.json().catch(() => ({}));
    const form = (body.form ?? {}) as { chargeSemaine?: string; objectifPrincipal?: string; contraintes?: string; sportPrevu?: string };
    const projetsNegliges: { projet: string; joursDepuis: number }[] = Array.isArray(body.projetsNegliges) ? body.projetsNegliges : [];
    const coherenceGlobal: number = Number.isFinite(body.coherenceGlobal) ? body.coherenceGlobal : 0;
    const routineInput = (body.routine ?? {}) as { quotidien?: string[]; hebdo?: string[] };

    const ctx = await buildFullContext(client, userId);
    // The week this brief is FOR is computed in code (Fri/Sat/Sun -> next
    // week) and handed to the model; it must never invent dates or the title.
    const week = briefWeek();
    const weekText = `Semaine à planifier : ${week.label}. Jours : ${week.days.map((d) => frenchDayLabel(d.key)).join(", ")}. Dans tous tes textes, écris les dates en français (« lundi 7 décembre »), JAMAIS au format AAAA-MM-JJ.`;
    // Sport days typed by the user: the brief must use exactly these days (client correction 7 Dec).
    const DAY_NAMES = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
    const sportText = String(form.sportPrevu || "").toLowerCase();
    const sportDays = DAY_NAMES.filter((d) => new RegExp(`(?<![a-zà-ÿ])${d}(?![a-zà-ÿ])`).test(sportText));
    const sportRule = sportDays.length > 0 ? ` SPORT : uniquement ${sportDays.join(", ")} — n'ajoute aucune séance de sport un autre jour.` : "";
    const contexte = `${weekText} Charge : ${form.chargeSemaine || "normale"}. Objectif : ${form.objectifPrincipal || "non précisé"}. Contraintes : ${form.contraintes || "aucune"}. Sport prévu : ${form.sportPrevu || ctx.profile.sport || "non précisé"}. Agenda : ${ctx.agenda.map((e) => `${frenchDayLabel(e.date)} ${e.heure} ${e.titre}`).join(", ") || "vide"}. Équipements : ${ctx.profile.equipements || "four"}. Temps cuisine : ${ctx.profile.tempsCuisine || "normal"}. Routine hebdo active : ${routineInput.hebdo?.join(", ") || "aucune"}. Routine quotidienne : ${routineInput.quotidien?.join(", ") || "aucune"}.${sportRule}`;

    const basePrompt = buildSystemPrompt(ctx.profile, ctx.journal, ctx.agenda, ctx.finances, ctx.lieux);

    const summaryPrompt =
      basePrompt +
      `\nMIROIR : ${projetsNegliges.map((p) => `${p.projet} il y a ${p.joursDepuis}j`).join(", ") || "aucun"}. Score cohérence : ${coherenceGlobal}/100.\nRéponds via l'outil fourni. FORMAT : texte simple, aucun markdown (pas de ** ni de # ni de tirets en début de ligne). Le champ "resume" fait 2 à 3 phrases maximum (moins de 350 caractères) et ne détaille PAS le planning jour par jour ni les repas : tout cela a son propre champ. "priorites" contient exactement 3 éléments courts. Ne cite aucun auteur et n'invente aucune citation. Ne suppose aucun secteur d'activité qui n'est pas dans le profil. REPAS : ne propose AUCUN repas ni liste de courses et ne mentionne pas de plan repas : ils viennent du plan repas Nutrition de l'application.`;

    const planPrompt =
      basePrompt +
      `\nRÈGLE : utilise exactement ces 7 dates, une entrée par jour, du lundi au dimanche : ${week.days.map((d) => `${d.weekday} ${d.key}`).join(", ")} (champ "date" au format AAAA-MM-JJ, champ "jour" = nom du jour). Texte simple sans markdown ; dans les textes (conseil, alerte, tâches) jamais de date AAAA-MM-JJ, écris « mardi 8 décembre ». REPAS : ne propose AUCUN repas ni liste de courses et ne mentionne pas de plan repas : ils viennent du plan repas Nutrition de l'application. 1 grande tâche + 3 moyennes + 5 petites (tague (2min) si moins de 2 minutes) par jour, 7 jours exactement. Intègre la routine quotidienne (${routineInput.quotidien?.join(", ") || "aucune"}) dans les taches_5. Répartis la routine hebdo (${routineInput.hebdo?.join(", ") || "aucune"}) sur les bons jours.`;

    // The two Claude calls are fully independent (different prompts/tools/
    // outputs, neither depends on the other's result) — they MUST run via
    // Promise.all, not sequential awaits. The UI's own copy ("2 analyses en
    // parallèle — 20 à 40 secondes", PrepDimancheScreen.tsx) already
    // promises this; a prior sequential version silently doubled real
    // latency (each call independently takes ~20-40s, confirmed live) to
    // 60-80s+, which blew past the client's 60s callEdgeFunction timeout
    // and made this screen fail on every real attempt. Caught live in this
    // session: 3 consecutive manual generations all hit the client timeout
    // before this fix; none did after.
    const [summaryCall, planCall] = await Promise.all([
      callClaudeStructured({
      functionName: "prep-dimanche-brief",
        systemPrompt: summaryPrompt,
        messages: [{ role: "user", content: `Prépare ma semaine. ${contexte}` }],
        toolName: "weekly_summary",
        toolDescription: "Renvoie le résumé de préparation de semaine.",
        outputSchema: {
          type: "object",
          properties: {
            resume: { type: "string", description: "2 à 3 phrases maximum, texte simple, sans markdown, sans détail jour par jour" },
            priorites: { type: "array", items: { type: "string" }, maxItems: 3 },
            miroir_projets: { type: "string" },
            ne_pas_faire: { type: "array", items: { type: "string" } },
            finances: { type: "string" },
            motivation: { type: "string" },
          },
          required: ["resume"],
        },
        maxTokens: MAX_TOKENS_SUMMARY,
        timeoutMs: CLAUDE_TIMEOUT_MS,
      }),
      callClaudeStructured({
      functionName: "prep-dimanche-brief",
        systemPrompt: planPrompt,
        messages: [{ role: "user", content: `Génère le planning 1-3-5 pour ma semaine. ${contexte}` }],
        toolName: "weekly_plan",
        toolDescription: "Renvoie le planning 1-3-5 jour par jour pour la semaine.",
        outputSchema: {
          type: "object",
          properties: {
            jours: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  jour: { type: "string" },
                  date: { type: "string" },
                  alerte: { type: ["string", "null"] },
                  conseil: { type: "string" },
                  tache_1: { type: "string" },
                  taches_3: { type: "array", items: { type: "string" } },
                  taches_5: { type: "array", items: { type: "string" } },
                },
                required: ["jour", "date"],
              },
            },
          },
          required: ["jours"],
        },
        maxTokens: MAX_TOKENS_PLAN,
        timeoutMs: CLAUDE_TIMEOUT_MS,
      }),
    ]);
    logTokenUsage("prep-dimanche-brief:summary", userId, summaryCall.usage);
    logTokenUsage("prep-dimanche-brief:plan", userId, planCall.usage);
    const summaryOutput = prepDimancheSummarySchema.parse(summaryCall.result);
    const planOutput = prepDimanchePlanSchema.parse(planCall.result);

    // Deterministic clean-up (never trust the model for display-critical
    // fields): plain text, short resume, exactly 3 priorities, and days forced
    // onto the real calendar week.
    const cleanList = (v?: string[]) => (v ?? []).map(cleanAiText).filter(Boolean);
    const cleaned = {
      ...summaryOutput,
      resume: cleanAiText(shortenText(summaryOutput.resume, 420)),
      priorites: cleanList(summaryOutput.priorites).slice(0, 3),
      miroir_projets: summaryOutput.miroir_projets ? cleanAiText(summaryOutput.miroir_projets) : summaryOutput.miroir_projets,
      ne_pas_faire: cleanList(summaryOutput.ne_pas_faire),
      finances: summaryOutput.finances ? cleanAiText(summaryOutput.finances) : summaryOutput.finances,
      motivation: summaryOutput.motivation ? cleanAiText(shortenText(summaryOutput.motivation, 300)) : summaryOutput.motivation,
      courses: [] as string[], // shopping list now comes from the real meal plan (client)
    };
    // Free text of every day cleaned (markdown, ISO dates); the machine `date` field stays AAAA-MM-JJ (the UI formats it).
    const SPORT_WORDS = /(?<![\p{L}])(sport|séance|musculation|running|course à pied|footing|salle de sport|entra[iî]nement|natation|yoga|vélo)(?![\p{L}])/iu;
    const dropOffDaySport = (d: BriefDay): BriefDay => {
      if (sportDays.length === 0 || sportDays.includes(String(d.jour).toLowerCase())) return d;
      const keep = (t: string) => !SPORT_WORDS.test(t);
      return { ...d, taches_3: (d.taches_3 ?? []).filter(keep), taches_5: (d.taches_5 ?? []).filter(keep), ...(d.tache_1 && !keep(d.tache_1) ? { tache_1: "" } : {}) };
    };
    const jours = cleanStringsDeep(normalizeBriefDays(planOutput.jours as BriefDay[], week.days).map(dropOffDaySport)).map((d) => {
      const meals = mealByDay.get(d.date);
      const { repasMidi: _m, repasSoir: _s, ...rest } = d;
      void _m;
      void _s;
      return { ...rest, ...(meals?.lunch ? { repasMidi: meals.lunch } : {}), ...(meals?.dinner ? { repasSoir: meals.dinner } : {}) };
    });

    return new Response(JSON.stringify({ ...cleaned, jours, week_start: week.startKey, week_end: week.endKey, week_label: week.label, meals_planned: mealByDay.size > 0 }), {
      headers: { ...corsHeaders, "content-type": "application/json" },
    });
  } catch (err) {
    return errorResponse("prep-dimanche-brief", err);
  }
});
