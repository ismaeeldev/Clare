/**
 * Sport helpers shared by Home, Bilan, Préparation de semaine and the
 * coherence score.
 *
 * Client test C5: "Sport: 3/7, objectif atteint" on Home but "0/7, objectif : ?"
 * in the Bilan. Cause: Home mapped journal workout_status "done" -> "oui" while
 * the Bilan (and the Prep screen) passed the raw "done", so the Bilan counted
 * every session as 0 and its coherence score's sport axis was always 0; and the
 * Bilan never received the profile's sport days, hence "objectif : ?".
 */
export type SportLabel = "oui" | "léger" | "non";

export function workoutStatusToSport(status: string | null | undefined): SportLabel {
  return status === "done" ? "oui" : status === "light" ? "léger" : "non";
}

/** Number of sessions per week the user aims for = number of days listed in their profile ("lundi, jeudi" -> 2). 0 = no goal. */
export function sportGoalDays(sportText: string | null | undefined): number {
  return String(sportText ?? "")
    .split(/[,;]/)
    .map((s) => s.trim())
    .filter(Boolean).length;
}

/** The same "x/y" figure everywhere: y = the goal when defined, else 7. */
export function sportRatioLabel(count: number, goal: number): string {
  return `${count}/${goal > 0 ? goal : 7}`;
}
