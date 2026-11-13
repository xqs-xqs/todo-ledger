import { describe, expect, test } from "vitest";

import { searchSections, searchTerms } from "./search";
import type { Item } from "./types";

describe("searchTerms", () => {
  test("按空白拆成几个词，全角空格、换行也算", () => {
    expect(searchTerms("  周报  草稿　老板\n下周 ")).toEqual([
      "周报",
      "草稿",
      "老板",
      "下周",
    ]);
  });

  test("重复的词只留第一个，英文不分大小写", () => {
    expect(searchTerms("PR pr 周报 周报 Pr")).toEqual(["PR", "周报"]);
  });

  test("只有空白：没有词，不搜", () => {
    expect(searchTerms("")).toEqual([]);
    expect(searchTerms(" 　 ")).toEqual([]);
  });
});

type Row = Pick<
  Item,
  | "id"
  | "state"
  | "pool"
  | "planned_date"
  | "original_date"
  | "pooled_at"
  | "rank"
>;

const scheduled = (id: string, date: string, fields: Partial<Row> = {}) =>
  ({
    id,
    state: "scheduled",
    pool: "unscheduled",
    planned_date: date,
    original_date: date,
    pooled_at: "",
    rank: 0,
    ...fields,
  }) satisfies Row;

const pooled = (id: string, fields: Partial<Row> = {}) =>
  ({
    id,
    state: "pooled",
    pool: "unscheduled",
    planned_date: "",
    original_date: "",
    pooled_at: "2026-11-01 08:00:00.000Z",
    rank: 0,
    ...fields,
  }) satisfies Row;

const shape = (rows: Row[]) =>
  searchSections(rows).map((section) => ({
    ...section,
    items: section.items.map((item) => item.id),
  }));

describe("searchSections", () => {
  test("日程里的按天分组，早的在前；再是池子里的，按池子的顺序；最后是已处理的", () => {
    expect(
      shape([
        pooled("buy", { pool: "buy" }),
        scheduled("nov14", "2026-11-14"),
        { ...scheduled("done", "2026-11-03"), state: "done" },
        pooled("idea", { pool: "idea" }),
        scheduled("nov12", "2026-11-12"),
        { ...pooled("abandoned"), state: "abandoned" },
        pooled("unscheduled"),
      ]),
    ).toEqual([
      { kind: "day", date: "2026-11-12", items: ["nov12"] },
      { kind: "day", date: "2026-11-14", items: ["nov14"] },
      { kind: "pool", pool: "idea", items: ["idea"] },
      { kind: "pool", pool: "unscheduled", items: ["unscheduled"] },
      { kind: "pool", pool: "buy", items: ["buy"] },
      { kind: "closed", items: ["done", "abandoned"] },
    ]);
  });

  test("组里的先后和日程、池子里看到的一样：先看 rank，日程再按原定日期，池子再按入池时间（新的在上）", () => {
    expect(
      shape([
        scheduled("late", "2026-11-12", { original_date: "2026-11-10" }),
        scheduled("early", "2026-11-12", { original_date: "2026-11-05" }),
        scheduled("ranked", "2026-11-12", { rank: -1 }),
        pooled("older", { pooled_at: "2026-11-01 08:00:00.000Z" }),
        pooled("newer", { pooled_at: "2026-11-02 08:00:00.000Z" }),
      ]),
    ).toEqual([
      { kind: "day", date: "2026-11-12", items: ["ranked", "early", "late"] },
      { kind: "pool", pool: "unscheduled", items: ["newer", "older"] },
    ]);
  });

  test("已处理的：完成、放弃、拆分、归档都算，保持传进来的顺序（服务器按最近改动排）", () => {
    expect(
      shape([
        { ...pooled("archived", { pool: "idea" }), state: "archived" },
        { ...scheduled("split", "2026-11-01"), state: "split" },
        { ...pooled("doneInPool"), state: "done" },
        { ...scheduled("abandoned", "2026-11-02"), state: "abandoned" },
      ]),
    ).toEqual([
      {
        kind: "closed",
        items: ["archived", "split", "doneInPool", "abandoned"],
      },
    ]);
  });

  test("什么都没搜到：没有组", () => {
    expect(searchSections([])).toEqual([]);
  });
});
