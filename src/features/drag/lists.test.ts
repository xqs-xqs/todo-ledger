import { describe, expect, test } from "vitest";

import { dropIntent, listKey, type ListRef } from "./lists";

const day = (date: string): ListRef => ({ kind: "day", date });

describe("dropIntent：松手时做什么", () => {
  test("日程里的任务拖到另一天：挪日期", () => {
    expect(dropIntent(day("2026-11-13"), day("2026-11-15"))).toBe("move");
  });

  test("放回原来那一列：什么都不做", () => {
    expect(dropIntent(day("2026-11-13"), day("2026-11-13"))).toBeNull();
  });
});

test("listKey：每一列一个键，天和池子不会撞", () => {
  expect(listKey(day("2026-11-13"))).toBe("day:2026-11-13");
  expect(listKey({ kind: "pool", pool: "idea" })).toBe("pool:idea");
});
