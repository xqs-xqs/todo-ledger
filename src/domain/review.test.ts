import { describe, expect, test } from "vitest";

import { needsMakeup, reviewQueue } from "./review";
import type { Item } from "./types";

// 今天是 2026-11-10
const TODAY = "2026-11-10";

type Row = Pick<
  Item,
  "id" | "state" | "planned_date" | "original_date" | "done_date" | "rank"
>;

const row = (id: string, fields: Partial<Row> = {}): Row => ({
  id,
  state: "scheduled",
  planned_date: TODAY,
  original_date: TODAY,
  done_date: "",
  rank: 0,
  ...fields,
});

const overdue = (id: string, date: string, original = date) =>
  row(id, { planned_date: date, original_date: original });

const ids = (rows: Row[]) => rows.map((item) => item.id);

describe("needsMakeup：要不要先补做", () => {
  test("还有计划在今天之前、没处理的任务，就要补做", () => {
    expect(
      needsMakeup([row("today"), overdue("old", "2026-11-09")], TODAY),
    ).toBe(true);
  });

  test("过期的都处理过了（完成、放弃、拆分），不用补做", () => {
    expect(
      needsMakeup(
        [
          row("today"),
          row("done", {
            state: "done",
            planned_date: "2026-11-09",
            done_date: "2026-11-09",
          }),
          row("abandoned", { state: "abandoned", planned_date: "2026-11-09" }),
          row("split", { state: "split", planned_date: "2026-11-09" }),
          row("pooled", {
            state: "pooled",
            planned_date: "",
            original_date: "",
          }),
        ],
        TODAY,
      ),
    ).toBe(false);
  });

  test("只有今天和以后的任务，不用补做；昨晚没剩下任务也就不用补做", () => {
    expect(
      needsMakeup([row("today"), overdue("later", "2026-11-12")], TODAY),
    ).toBe(false);
    expect(needsMakeup([], TODAY)).toBe(false);
  });
});

describe("reviewQueue：收尾要处理的任务", () => {
  test("平时：今天还没处理的，按原定日期排；做完的、以后的不在里面", () => {
    const queue = reviewQueue(
      [
        row("a", { original_date: "2026-11-08" }),
        row("b"),
        row("c", { original_date: "2026-11-05" }),
        row("done", { state: "done", done_date: TODAY }),
        overdue("later", "2026-11-12"),
      ],
      TODAY,
    );

    expect(ids(queue)).toEqual(["c", "a", "b"]);
  });

  test("补做：只有计划在今天之前的，多天没打开的也一起；今天的留到今天收尾", () => {
    const queue = reviewQueue(
      [
        row("today"),
        overdue("yesterday", "2026-11-09"),
        overdue("long-ago", "2026-11-06", "2026-11-03"),
      ],
      TODAY,
    );

    expect(ids(queue)).toEqual(["long-ago", "yesterday"]);
  });

  test("补完了就变回今天的", () => {
    expect(ids(reviewQueue([row("today")], TODAY))).toEqual(["today"]);
  });
});
