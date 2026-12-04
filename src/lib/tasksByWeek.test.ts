import { describe, expect, it } from "vitest";
import { groupTasksByWeek } from "./tasksByWeek";
import type { Task } from "./agendaRepo";

const t = (id: string, due: string | null, status = "open") => ({ id, title: id, due_date: due, status }) as unknown as Task;
const monday = new Date(2026, 11, 7); // Mon 7 Dec 2026

describe("groupTasksByWeek", () => {
  const tasks = [t("a", "2026-12-07"), t("b", "2026-12-13"), t("c", "2026-12-14"), t("d", "2026-12-01"), t("e", "2026-12-02", "done"), t("f", null)];
  it("keeps only the viewed week, boundaries inclusive", () => {
    const g = groupTasksByWeek(tasks, monday, true);
    expect(g.week.map((x) => x.id)).toEqual(["a", "b"]);
  });
  it("current week adds overdue open tasks and undated ones", () => {
    const g = groupTasksByWeek(tasks, monday, true);
    expect(g.overdue.map((x) => x.id)).toEqual(["d"]);
    expect(g.undated.map((x) => x.id)).toEqual(["f"]);
  });
  it("other weeks show no overdue/undated", () => {
    const g = groupTasksByWeek(tasks, monday, false);
    expect(g.overdue).toEqual([]);
    expect(g.undated).toEqual([]);
  });
});
