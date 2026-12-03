import { describe, expect, test } from "vitest";

import { dropIntent, listKey, type ListRef } from "./lists";

const day = (date: string): ListRef => ({ kind: "day", date });
const pool = (name: "unscheduled" | "idea"): ListRef => ({
  kind: "pool",
  pool: name,
});

describe("dropIntent：松手时做什么", () => {
  test("日程里的任务拖到另一天：挪日期", () => {
    expect(dropIntent(day("2026-11-13"), day("2026-11-15"))).toBe("move");
  });

  test("池子里的条目拖到某一天：排期", () => {
    expect(dropIntent(pool("idea"), day("2026-11-14"))).toBe("schedule");
  });

  test("池子里的条目拖到另一个池子：换池", () => {
    expect(dropIntent(pool("idea"), pool("unscheduled"))).toBe("move_pool");
  });

  test("日程里的任务拖到池子：不做（放回用“更多操作”）", () => {
    expect(dropIntent(day("2026-11-13"), pool("unscheduled"))).toBeNull();
  });

  test("周期事项拖到某一天：提前安排（v0.5 1.7）；拖到池子不做", () => {
    const recurring = { kind: "recurring" } as const;
    expect(dropIntent(recurring, day("2026-11-14"))).toBe("schedule_recurring");
    expect(dropIntent(recurring, pool("unscheduled"))).toBeNull();
  });

  test("在原来那一列里：排顺序", () => {
    expect(dropIntent(day("2026-11-13"), day("2026-11-13"))).toBe("reorder");
    expect(dropIntent(pool("idea"), pool("idea"))).toBe("reorder");
  });
});

test("listKey：每一列一个键，天和池子不会撞", () => {
  expect(listKey(day("2026-11-13"))).toBe("day:2026-11-13");
  expect(listKey({ kind: "pool", pool: "idea" })).toBe("pool:idea");
  expect(listKey({ kind: "recurring" })).toBe("recurring");
});
