import { describe, expect, test } from "vitest";

import {
  entryRank,
  inRuleOrder,
  moveWithin,
  orderedList,
  sortByRule,
  type ListRef,
} from "./order";
import type { Item } from "./types";

const DAY = "2026-11-10";
const TODAY_LIST: ListRef = { kind: "day", date: DAY };
const IDEAS: ListRef = { kind: "pool", pool: "idea" };

type Row = Pick<
  Item,
  | "id"
  | "state"
  | "pool"
  | "planned_date"
  | "original_date"
  | "pooled_at"
  | "rank"
  | "version"
>;

/** 那天的一条任务 */
const task = (id: string, fields: Partial<Row> = {}): Row => ({
  id,
  state: "scheduled",
  pool: "unscheduled",
  planned_date: DAY,
  original_date: DAY,
  pooled_at: "",
  rank: 0,
  version: 1,
  ...fields,
});

/** 灵感池里的一条，入池时间是 11 月几号 */
const idea = (id: string, day: number, fields: Partial<Row> = {}): Row => ({
  id,
  state: "pooled",
  pool: "idea",
  planned_date: "",
  original_date: "",
  pooled_at: `2026-11-${String(day).padStart(2, "0")} 09:00:00.000Z`,
  rank: 0,
  version: 1,
  ...fields,
});

const ids = (rows: readonly Row[]) => rows.map((row) => row.id);

describe("orderedList：显示的顺序", () => {
  test("按顺序值从小到大", () => {
    const items = [
      task("c", { rank: 3 }),
      task("a", { rank: -1 }),
      task("b", { rank: 1.5 }),
    ];
    expect(ids(orderedList(items, TODAY_LIST))).toEqual(["a", "b", "c"]);
  });

  test("没排过的（顺序值一样）按规则：日程按原定日期，早的在前；再一样的保持传进来的顺序", () => {
    const items = [
      task("new1"),
      task("old", { original_date: "2026-11-03" }),
      task("new2"),
    ];
    expect(ids(orderedList(items, TODAY_LIST))).toEqual([
      "old",
      "new1",
      "new2",
    ]);
  });

  test("池子按入池时间，新的在上；服务器和本机两种时间写法都认", () => {
    const items = [
      idea("d5", 5),
      idea("d9", 9),
      idea("d7", 7, { pooled_at: "2026-11-07T09:00:00.000Z" }),
    ];
    expect(ids(orderedList(items, IDEAS))).toEqual(["d9", "d7", "d5"]);
  });

  test("只列这个列表里的：那天还没处理的任务、还在这个池子里的条目", () => {
    const items = [
      task("today"),
      task("tomorrow", { planned_date: "2026-11-11" }),
      task("done", { state: "done" }),
      idea("idea", 5),
      idea("question", 5, { pool: "question" }),
      idea("scheduled", 5, {
        state: "scheduled",
        planned_date: DAY,
        original_date: DAY,
      }),
    ];
    expect(ids(orderedList(items, TODAY_LIST))).toEqual(["today", "scheduled"]);
    expect(ids(orderedList(items, IDEAS))).toEqual(["idea"]);
  });
});

describe("entryRank：新进入列表的按规则插进去", () => {
  test("空列表：0", () => {
    expect(entryRank([], TODAY_LIST, task("new"))).toBe(0);
  });

  test("日程：原定日期最晚的（比如今天新建的）放在最后", () => {
    const items = [task("a", { rank: 1 }), task("b", { rank: 2 })];
    expect(entryRank(items, TODAY_LIST, task("new"))).toBe(3);
  });

  test("日程：原定日期早的插到第一条比它晚的前面，取两条中间的值", () => {
    const items = [
      task("old", { original_date: "2026-11-01", rank: 1 }),
      task("today", { rank: 2 }),
    ];
    const entering = task("new", { original_date: "2026-11-05" });
    expect(entryRank(items, TODAY_LIST, entering)).toBe(1.5);
  });

  test("池子：刚进来的（入池时间最新）放在最上面", () => {
    const items = [idea("d5", 5, { rank: 1 }), idea("d3", 3, { rank: 2 })];
    expect(entryRank(items, IDEAS, idea("new", 12))).toBe(0);
  });

  test("池子：入池时间早的（换池进来的）插到第一条比它旧的前面", () => {
    const items = [idea("d9", 9, { rank: 1 }), idea("d3", 3, { rank: 2 })];
    expect(entryRank(items, IDEAS, idea("moved", 5))).toBe(1.5);
  });

  test("手动排过的列表：只给它自己算，插到第一条按规则该在它后面的前面", () => {
    // 原定 11/5 的 b 被手动拖到了 a 后面
    const items = [
      task("a", { original_date: "2026-11-09", rank: 1 }),
      task("b", { original_date: "2026-11-05", rank: 2 }),
    ];
    const entering = task("new", { original_date: "2026-11-07" });

    const rank = entryRank(items, TODAY_LIST, entering);

    expect(rank).toBe(0);
    expect(
      ids(orderedList([...items, { ...entering, rank }], TODAY_LIST)),
    ).toEqual(["new", "a", "b"]);
  });

  test("中间没有空了：和后面那条一样，一样的按规则排，正好在它前面", () => {
    const tight = 1 + Number.EPSILON;
    const items = [
      task("a", { original_date: "2026-11-01", rank: 1 }),
      task("b", { rank: tight }),
    ];
    const entering = task("new", { original_date: "2026-11-05" });

    const rank = entryRank(items, TODAY_LIST, entering);

    expect(rank).toBe(tight);
    expect(
      ids(orderedList([...items, { ...entering, rank }], TODAY_LIST)),
    ).toEqual(["a", "new", "b"]);
  });

  test("不算它自己（挪日期、换池时它可能已经在传进来的条目里）", () => {
    const items = [task("a", { rank: 1 }), task("self", { rank: 5 })];
    expect(entryRank(items, TODAY_LIST, task("self"))).toBe(2);
  });
});

describe("moveWithin：列表里拖动一条", () => {
  const list = [
    task("a", { rank: 1 }),
    task("b", { rank: 2, version: 4 }),
    task("c", { rank: 3 }),
  ];

  test("拖到两条中间：取中间值，只改这一条", () => {
    expect(moveWithin(list, TODAY_LIST, "a", 1)).toEqual([
      { id: "a", version: 1, changes: { rank: 2.5 } },
    ]);
    expect(moveWithin(list, TODAY_LIST, "c", 1)).toEqual([
      { id: "c", version: 1, changes: { rank: 1.5 } },
    ]);
  });

  test("拖到最上面、最下面：往外走 1；带上读到的版本号", () => {
    expect(moveWithin(list, TODAY_LIST, "b", 0)).toEqual([
      { id: "b", version: 4, changes: { rank: 0 } },
    ]);
    expect(moveWithin(list, TODAY_LIST, "a", 2)).toEqual([
      { id: "a", version: 1, changes: { rank: 4 } },
    ]);
  });

  test("位置没变、不在这个列表里：什么都不改", () => {
    expect(moveWithin(list, TODAY_LIST, "b", 1)).toEqual([]);
    expect(moveWithin(list, TODAY_LIST, "missing", 0)).toEqual([]);
    expect(moveWithin(list, IDEAS, "a", 0)).toEqual([]);
  });

  test("没排过的列表（顺序值都是 0）：整列按新的顺序编成 1、2、3", () => {
    const fresh = [task("a"), task("b"), task("c")];
    expect(moveWithin(fresh, TODAY_LIST, "c", 1)).toEqual([
      { id: "a", version: 1, changes: { rank: 1 } },
      { id: "c", version: 1, changes: { rank: 2 } },
      { id: "b", version: 1, changes: { rank: 3 } },
    ]);
  });

  test("中间的空用完了：整列重新编号，已经对的不改", () => {
    const tight = [
      task("a", { rank: 1 }),
      task("b", { rank: 2 }),
      task("c", { rank: 2 + Number.EPSILON * 2 }),
      task("d", { rank: 4 }),
    ];
    expect(moveWithin(tight, TODAY_LIST, "d", 2)).toEqual([
      { id: "d", version: 1, changes: { rank: 3 } },
      { id: "c", version: 1, changes: { rank: 4 } },
    ]);
  });

  test("一直往同一个地方插也不会乱：间隔用尽后重新编号，顺序始终对", () => {
    let items = [task("top", { rank: 1 }), task("bottom", { rank: 2 })];
    for (let round = 0; round < 80; round += 1) {
      const id = `n${round}`;
      items = [...items, task(id, { rank: 99 })];
      // 每次都拖到 top 的正下方
      for (const update of moveWithin(items, TODAY_LIST, id, 1)) {
        items = items.map((item) =>
          item.id === update.id ? { ...item, ...update.changes } : item,
        );
      }
      const order = ids(orderedList(items, TODAY_LIST));
      expect(order.slice(0, 2)).toEqual(["top", id]);
      expect(order.at(-1)).toBe("bottom");
    }
  });
});

describe("按规则重排", () => {
  test("手动排过的：整列按规则重新编号，只改变了的", () => {
    const items = [
      task("b", { original_date: "2026-11-08", rank: 1 }),
      task("a", { original_date: "2026-11-02", rank: 2 }),
      task("c", { rank: 3 }),
    ];
    expect(inRuleOrder(items, TODAY_LIST)).toBe(false);
    expect(sortByRule(items, TODAY_LIST)).toEqual([
      { id: "a", version: 1, changes: { rank: 1 } },
      { id: "b", version: 1, changes: { rank: 2 } },
    ]);
  });

  test("池子：按入池时间，新的在上", () => {
    const items = [idea("d3", 3, { rank: 1 }), idea("d9", 9, { rank: 2 })];
    expect(sortByRule(items, IDEAS)).toEqual([
      { id: "d9", version: 1, changes: { rank: 1 } },
      { id: "d3", version: 1, changes: { rank: 2 } },
    ]);
  });

  test("已经是规则的顺序（包括从没排过的）：什么都不改", () => {
    const fresh = [task("a", { original_date: "2026-11-02" }), task("b")];
    expect(inRuleOrder(fresh, TODAY_LIST)).toBe(true);
    expect(sortByRule(fresh, TODAY_LIST)).toEqual([]);
  });
});
