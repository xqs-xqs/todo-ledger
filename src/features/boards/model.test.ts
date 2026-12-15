import { expect, test } from "vitest";
import { POOLS, type Pool } from "@/domain/types";
import {
  DEFAULT_LAYOUT,
  moveColumn,
  toggleColumn,
} from "@/features/pools/boardColumns";
import { weekDays } from "@/features/today/week";

import { daySections, poolSections, describe, isFull, ratio } from "./model";

const today = "2026-12-30";
const settings = {
  daily_limit: 8,
  pool_limits: Object.fromEntries(POOLS.map((pool) => [pool, 10])) as Record<
    Pool,
    number
  >,
};

test("日程跨年时仍是连续七天，只给已排的任务计名额", () => {
  const days = daySections(weekDays(today), today, settings, [
    { state: "scheduled", planned_date: today },
    { state: "done", planned_date: today },
    { state: "scheduled", planned_date: "2027-01-01" },
  ]);
  expect(days.map((s) => s.label)).toEqual([
    "12月30日",
    "12月31日",
    "1月1日",
    "1月2日",
    "1月3日",
    "1月4日",
    "1月5日",
  ]);
  expect(days.map((s) => s.count)).toEqual([1, 0, 1, 0, 0, 0, 0]);
  expect(days.slice(0, 2).map((s) => s.title)).toEqual(["今天", "明天"]);
  expect(describe(days[0]!)).toContain("剩余 7");
});

test("所有池子都保留，包括空池子。排进日程后腾出名额，周期事项只列在用数量", () => {
  const pools = poolSections(
    DEFAULT_LAYOUT,
    settings,
    [
      { id: "a", state: "pooled", pool: "idea" },
      { id: "b", state: "scheduled", pool: "idea" },
    ],
    [{ stopped: false }, { stopped: true }],
  );
  expect(pools.map((s) => s.id)).toEqual([...POOLS, "recurring"]);
  expect(pools[0]).toMatchObject({ count: 1, limit: 10 });
  expect(pools[1]).toMatchObject({ count: 0, limit: 10 });
  const last = pools.at(-1)!;
  expect(last).toMatchObject({ count: 1, limit: null });
  expect(describe(last)).toContain("在用 1");
  expect(isFull(last)).toBe(false);
  expect(ratio(last)).toBe(0);
});

test("事项池和组合沿用用户已设的显示顺序与隐藏列", () => {
  const layout = toggleColumn(
    moveColumn(DEFAULT_LAYOUT, "question", -1),
    "idea",
  );
  const pools = poolSections(layout, settings, [], []);
  expect(pools.map((s) => s.id)).toEqual(layout.order);
  expect(pools[0]?.id).toBe("question");
});

test("调低上限后显示真实超额数，细线和圆环最多画满一圈", () => {
  const pool = poolSections(DEFAULT_LAYOUT, settings, [], [])[0]!;
  const full = { ...pool, count: 10 };
  const over = { ...pool, count: 12 };
  expect(isFull(full)).toBe(true);
  expect(describe(full)).toContain("已满");
  expect(describe(over)).toContain("超出 2 件");
  expect(ratio(over)).toBe(1);
  expect(ratio({ count: 0, limit: 0 })).toBe(0);
  expect(ratio({ count: 1, limit: 0 })).toBe(1);
});
