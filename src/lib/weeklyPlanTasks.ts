/**
 * Pure mapping from an accepted weekly plan ("1-3-5" days) to `tasks` rows.
 * Step 5 (client test B6): accepting a plan used to write only `weekly_plans`,
 * so the agenda stayed empty, Mode focus had nothing to pick and the plan
 * "went nowhere". The big task (1) and the medium tasks (3) of each day become
 * real tasks (source 'weekly_plan', due_date = that day). The 5 small tasks
 * stay in the plan view only (63 rows a week would drown the agenda).
 */
export interface PlanDayInput {
  jour?: string;
  date?: string;
  tache_1?: string;
  taches_3?: string[];
}

export interface PlanTaskRow {
  title: string;
  due_date: string;
  priority: "big" | "medium";
}

const KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function addDays(key: string, n: number): string {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().split("T")[0];
}

export function planToTasks(jours: PlanDayInput[], weekStartKey: string): PlanTaskRow[] {
  const weekKeys = Array.from({ length: 7 }, (_, i) => addDays(weekStartKey, i));
  const seen = new Set<string>();
  const rows: PlanTaskRow[] = [];
  jours.forEach((day, idx) => {
    // Trust the day's own date only if it is a real date inside the week;
    // otherwise (older plans / model formats) fall back to its position when
    // a full 7-day plan came back.
    let due = day.date && KEY_RE.test(day.date) && weekKeys.includes(day.date) ? day.date : null;
    if (!due && jours.length === 7) due = weekKeys[idx];
    if (!due) return;
    const add = (raw: string | undefined, priority: PlanTaskRow["priority"]) => {
      const title = String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, 140);
      if (!title) return;
      const k = `${due}|${title.toLowerCase()}`;
      if (seen.has(k)) return;
      seen.add(k);
      rows.push({ title, due_date: due as string, priority });
    };
    add(day.tache_1, "big");
    (day.taches_3 ?? []).forEach((t) => add(t, "medium"));
  });
  return rows;
}
