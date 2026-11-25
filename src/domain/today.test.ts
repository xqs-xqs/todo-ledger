import { describe, expect, test } from "vitest";

import {
  dayList,
  dueSoonList,
  isDueSoon,
  todayList,
  upcomingByDate,
} from "./today";
import type { Item } from "./types";

const TODAY = "2026-11-10";

type Row = Pick<
  Item,
  | "id"
  | "state"
  | "planned_date"
  | "original_date"
  | "done_date"
  | "rank"
  | "recurring"
>;

const row = (id: string, fields: Partial<Row> = {}): Row => ({
  id,
  state: "scheduled",
  planned_date: TODAY,
  original_date: TODAY,
  done_date: "",
  rank: 0,
  recurring: "",
  ...fields,
});

const ids = (rows: Row[]) => rows.map((item) => item.id);

describe("todayList", () => {
  test("要做的：计划日期不晚于今天、还没处理；过期没处理的也在", () => {
    const { pending } = todayList(
      [
        row("today"),
        row("overdue", {
          planned_date: "2026-11-08",
          original_date: "2026-11-08",
        }),
        row("tomorrow", {
          planned_date: "2026-11-11",
          original_date: "2026-11-11",
        }),
        row("pooled", { state: "pooled", planned_date: "", original_date: "" }),
        row("abandoned", { state: "abandoned" }),
        row("split", { state: "split" }),
      ],
      TODAY,
    );

    expect(ids(pending).sort()).toEqual(["overdue", "today"]);
  });

  test("做完的：只列今天完成的，不管计划在哪天；池子里直接完成的不算日程", () => {
    const { pending, done } = todayList(
      [
        row("doneToday", { state: "done", done_date: TODAY }),
        row("overdueDoneToday", {
          state: "done",
          planned_date: "2026-11-07",
          original_date: "2026-11-07",
          done_date: TODAY,
        }),
        row("doneYesterday", { state: "done", done_date: "2026-11-09" }),
        row("doneInPool", {
          state: "done",
          planned_date: "",
          original_date: "",
          done_date: TODAY,
        }),
      ],
      TODAY,
    );

    expect(pending).toEqual([]);
    expect(ids(done).sort()).toEqual(["doneToday", "overdueDoneToday"]);
  });

  test("按原定日期排，早的在前；同一天的保持传进来的顺序", () => {
    const { pending } = todayList(
      [
        row("b1"),
        row("a", { planned_date: "2026-11-09", original_date: "2026-11-03" }),
        row("b2"),
        row("c", { original_date: "2026-11-09" }),
      ],
      TODAY,
    );

    expect(ids(pending)).toEqual(["a", "c", "b1", "b2"]);
  });
});

describe("upcomingByDate：以后的", () => {
  test("计划在今天之后、还没处理的，按日期分组，早的在前；组内按原定日期排", () => {
    const groups = upcomingByDate(
      [
        row("today"),
        row("d13", { planned_date: "2026-11-13", original_date: "2026-11-13" }),
        row("d11b", {
          planned_date: "2026-11-11",
          original_date: "2026-11-11",
        }),
        row("d11a", {
          planned_date: "2026-11-11",
          original_date: "2026-11-02",
        }),
        row("d12done", {
          state: "done",
          planned_date: "2026-11-12",
          done_date: TODAY,
        }),
      ],
      TODAY,
    );

    expect(groups.map((group) => [group.date, ids(group.items)])).toEqual([
      ["2026-11-11", ["d11a", "d11b"]],
      ["2026-11-13", ["d13"]],
    ]);
  });
});

describe("dayList：某一天", () => {
  test("计划在那天、还没处理的，按原定日期排；做完的、别的日子的不在", () => {
    const day = "2026-11-12";
    const list = dayList(
      [
        row("late", { planned_date: day, original_date: day }),
        row("early", { planned_date: day, original_date: "2026-11-05" }),
        row("done", { state: "done", planned_date: day, done_date: TODAY }),
        row("other", { planned_date: "2026-11-13" }),
        row("late2", { planned_date: day, original_date: day }),
      ],
      day,
    );

    expect(ids(list)).toEqual(["early", "late", "late2"]);
  });
});

describe("快到期：周期事项进了日程、还没到期的那一期", () => {
  /** 11/13 到期的房租，提前 3 天进了日程 */
  const rent = (fields: Partial<Row> = {}) =>
    row("rent", {
      planned_date: "2026-11-13",
      original_date: "2026-11-13",
      recurring: "r1",
      ...fields,
    });

  test("计划日期在以后的周期事项算；今天到期的、普通任务、做完的不算", () => {
    expect(isDueSoon(rent(), TODAY)).toBe(true);
    expect(isDueSoon(rent({ planned_date: TODAY }), TODAY)).toBe(false);
    expect(isDueSoon(rent({ recurring: "" }), TODAY)).toBe(false);
    expect(isDueSoon(rent({ state: "done" }), TODAY)).toBe(false);
  });

  test("不算今天要做的：今天列表的“要做的”里没有它，收尾也就不管它", () => {
    expect(todayList([rent()], TODAY).pending).toEqual([]);
  });

  test("先到期的在前", () => {
    const list = [
      rent({
        id: "b",
        planned_date: "2026-11-15",
        original_date: "2026-11-15",
      }),
      rent({ id: "a" }),
      row("plain", { planned_date: "2026-11-12" }),
    ];
    expect(ids(dueSoonList(list, TODAY))).toEqual(["a", "b"]);
  });
});
