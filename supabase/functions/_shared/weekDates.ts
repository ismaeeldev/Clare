// Shared Monday-of-current-week helper — used by meal-plan-generate and
// disruption-replan, both of which need to key off the same week_start
// convention as weeklyPlanRepo.ts's client-side getWeekStart() (Monday,
// per docs/05_DataModel.md's week_start date convention for weekly_plans/
// meal_plans).
//
// Previously computed the Monday boundary from UTC day-of-week/UTC
// midnight — Europe/Paris is UTC+1/+2, so for the ~1-2 hours after Paris
// midnight each day, the UTC calendar date is still "yesterday." On a
// Monday, that meant this function's own boundary (UTC-midnight-Monday)
// was 1-2 hours AFTER the real Paris-midnight-Monday, so a calendar item
// or meal plan edit made in the first hour or two of Monday (Paris time)
// would still carry a Sunday-UTC timestamp and fall OUTSIDE the "this
// week" range query — silently attributed to the previous week instead,
// directly matching a client report of "7-day stats are wrong."
import { parisDateParts, parisMidnightInstant } from "./dateContext.ts";

export function getWeekStart(): Date {
  const { iso: todayParis, weekdayIndex } = parisDateParts();
  // weekdayIndex: 0=Sunday..6=Saturday (Europe/Paris)
  const diffToMonday = weekdayIndex === 0 ? -6 : 1 - weekdayIndex;
  // Compute the target Monday's Y-M-D via calendar-date arithmetic (on
  // UTC-constructed date components, used only as a date-math scratch
  // value, never as the final instant) rather than adding raw
  // milliseconds to a Paris-midnight instant — the latter would be off
  // by an hour if diffToMonday's span crosses Europe/Paris's DST
  // transition, since a flat 24h/day addition doesn't know the Paris UTC
  // offset changed partway through. Re-deriving the correct Paris
  // midnight instant from the resulting calendar date (like
  // buildDateContextText's own 7-day table already does) keeps each
  // day's offset independently correct.
  const [y, m, d] = todayParis.split("-").map(Number);
  const mondayScratch = new Date(Date.UTC(y, m - 1, d + diffToMonday));
  const mondayDateKey = mondayScratch.toISOString().split("T")[0];
  return parisMidnightInstant(mondayDateKey);
}

export function getWeekStartKey(): string {
  return parisDateParts(getWeekStart()).iso;
}

// ---------------------------------------------------------------------------
// Calendar-date-key helpers (YYYY-MM-DD, Europe/Paris). Pure string/date
// arithmetic — NEVER derive a date key from `instant.toISOString()`: a Paris
// midnight instant is 22:00/23:00 UTC of the PREVIOUS day, so that slice is
// off by one day (the root cause of meal plans being saved under Sunday,
// invisible to the Monday-keyed client query).
// ---------------------------------------------------------------------------

/** Adds `n` calendar days to a YYYY-MM-DD key. DST-safe (works on UTC scratch dates, only the Y-M-D is read back). */
export function addDaysToKey(key: string, n: number): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().split("T")[0];
}

/** Monday (YYYY-MM-DD, Paris) of the week `offsetWeeks` away from the current Paris week. */
export function weekStartKeyFor(offsetWeeks = 0): string {
  return addDaysToKey(getWeekStartKey(), offsetWeeks * 7);
}

/** Today's Paris calendar date key. */
export function todayParisKey(): string {
  return parisDateParts().iso;
}

const WEEKDAY_FR = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];

/** "lundi 30 novembre" for a YYYY-MM-DD key (calendar date, no timezone involved). */
export function frenchDateLabel(key: string, withYear = false): string {
  return new Date(`${key}T12:00:00Z`).toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(withYear ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });
}

/**
 * The week a "préparation de semaine" brief is FOR. Friday, Saturday and
 * Sunday prepare the UPCOMING week (the client's "1-7 déc" brief was made on
 * a Friday); Monday-Thursday prepare the current one. Dates are computed here
 * in code and handed to the model — it must never invent the week title.
 */
export function briefWeek(): { offset: 0 | 1; startKey: string; endKey: string; days: { key: string; weekday: string }[]; label: string } {
  const { weekdayIndex } = parisDateParts(); // 0 = Sunday ... 6 = Saturday
  const offset: 0 | 1 = weekdayIndex === 0 || weekdayIndex >= 5 ? 1 : 0;
  const startKey = weekStartKeyFor(offset);
  const days = Array.from({ length: 7 }, (_, i) => ({ key: addDaysToKey(startKey, i), weekday: WEEKDAY_FR[i] }));
  const endKey = days[6].key;
  return { offset, startKey, endKey, days, label: `du ${frenchDateLabel(startKey)} au ${frenchDateLabel(endKey, true)}` };
}

/** First day of the current Paris month, YYYY-MM-DD. */
export function monthStartKeyParis(): string {
  return `${todayParisKey().slice(0, 8)}01`;
}

/** HH:MM in Europe/Paris for an instant (the Edge runtime is UTC, so a bare toLocaleTimeString shows UTC). */
export function parisTimeLabel(instant: Date | string): string {
  return new Date(instant).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });
}
