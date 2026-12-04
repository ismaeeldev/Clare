// Pure helpers for strava-sync (unit-testable): turn a day's activities into the journal "workout" fields.
export interface StravaDayActivity {
  name: string | null;
  sport_type: string | null;
  duration_seconds: number | null;
  distance_m: number | null;
}

export const STRAVA_LINE_PREFIX = "🏃 Strava";
const DONE_MIN_SECONDS = 20 * 60;

export function activityLine(a: StravaDayActivity): string {
  const parts = [a.sport_type || "Activité"];
  if (a.duration_seconds) parts.push(`${Math.round(a.duration_seconds / 60)} min`);
  if (a.distance_m && a.distance_m >= 100) parts.push(`${(a.distance_m / 1000).toFixed(1).replace(".", ",")} km`);
  const label = a.name ? `${a.name} — ` : "";
  return `${label}${parts.join(", ")}`;
}

/** Rebuilds the Strava line of a day. Never touches the user's own text (every line not starting with the Strava prefix). */
export function mergeWorkoutDetail(existing: string | null | undefined, activities: StravaDayActivity[]): string {
  const manual = (existing ?? "")
    .split("\n")
    .filter((l) => !l.startsWith(STRAVA_LINE_PREFIX))
    .join("\n")
    .trim();
  if (activities.length === 0) return manual;
  const line = `${STRAVA_LINE_PREFIX} : ${activities.map(activityLine).join(" ; ")}`;
  return manual ? `${manual}\n${line}` : line;
}

/** Strava ≥20 min of activity → "done" (never downgrades a manual "done"); shorter → "light" only when nothing was logged. */
export function mergeWorkoutStatus(existing: string | null | undefined, activities: StravaDayActivity[]): "done" | "light" | "none" | null {
  if (activities.length === 0) return (existing as "done" | "light" | "none" | null) ?? null;
  if (existing === "done") return "done";
  const total = activities.reduce((s, a) => s + (a.duration_seconds ?? 0), 0);
  return total >= DONE_MIN_SECONDS ? "done" : "light";
}
