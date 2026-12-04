import type { Task } from "@/lib/agendaRepo";
import { dateKey } from "@/lib/dateUtils";

export interface TaskGroups {
  /** Tasks due inside the viewed week (open + done). */
  week: Task[];
  /** OPEN tasks due before the viewed week (only for the current week view). */
  overdue: Task[];
  /** Tasks with no date (only for the current week view). */
  undated: Task[];
}

/**
 * Splits tasks for the Agenda week view. All comparisons are on bare YYYY-MM-DD
 * strings (never Date parsing, which shifts by a day around UTC).
 */
export function groupTasksByWeek(tasks: Task[], weekStart: Date, isCurrentWeek: boolean): TaskGroups {
  const startKey = dateKey(weekStart);
  const endDate = new Date(weekStart);
  endDate.setDate(endDate.getDate() + 6);
  const endKey = dateKey(endDate);
  const dated = (t: Task) => (t.due_date ? t.due_date.slice(0, 10) : null);
  const week = tasks.filter((t) => { const d = dated(t); return d !== null && d >= startKey && d <= endKey; });
  const overdue = isCurrentWeek ? tasks.filter((t) => { const d = dated(t); return t.status === "open" && d !== null && d < startKey; }) : [];
  const undated = isCurrentWeek ? tasks.filter((t) => dated(t) === null && t.status !== "dropped") : [];
  return { week, overdue, undated };
}
