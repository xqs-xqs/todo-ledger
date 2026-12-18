import { describe, expect, test } from "vitest";

import { createLines, nonEmptyLines } from "./lines";
import { POOLS, type Pool } from "./types";

const date = "2026-11-10";
const now = new Date(2026, 10, 10, 12);
const settings = {
  day_boundary: "04:00",
  daily_limit: 2,
  pool_limits: Object.fromEntries(POOLS.map((pool) => [pool, 2])) as Record<
    Pool,
    number
  >,
};
const lines = [
  { id: "a", title: "整理照片" },
  { id: "b", title: "打印一张" },
];
const context = { settings, now, items: [] };

test("清单忽略空白行，支持不同换行符并保留原顺序", () => {
  expect(nonEmptyLines("  整理照片  \r\n\r打印一张\n \n")).toEqual(
    lines.map((line) => line.title),
  );
});
for (const target of [
  { kind: "day", date },
  { kind: "pool", pool: "idea" },
] as const) {
  const day = target.kind === "day";
  describe(day ? "纸感手账新增任务" : "纸感手账添加到事项池", () => {
    test("和分别添加相同，每一行都有自己的记录、归属和顺序", () => {
      const result = createLines(lines, target, context);
      if (!result.ok) throw new Error(result.reason);
      expect(result.updates).toEqual([]);
      expect(result.creates).toHaveLength(2);
      expect(result.events).toHaveLength(2);
      for (const [i, line] of lines.entries()) {
        expect(result.creates[i]).toMatchObject({
          ...line,
          ...(day
            ? { planned_date: date, state: "scheduled" }
            : { pool: "idea", state: "pooled" }),
        });
        expect(result.events[i]).toMatchObject({
          item: line.id,
          action: "create",
          ...(day ? { to_date: date } : { to_pool: "idea" }),
        });
      }
      expect(result.creates[1]!.rank).toBeGreaterThan(result.creates[0]!.rank);
    });
    test("最后一行超出名额时整组拒绝，没有部分写入", () => {
      expect(
        createLines(
          [...lines, { id: "c", title: "挂在墙上" }],
          target,
          context,
        ),
      ).toEqual({ ok: false, reason: day ? "day_full" : "pool_full" });
      expect(context.items).toEqual([]);
    });
    test("逐行保留原有校验", () => {
      expect(
        createLines([...lines, { id: "c", title: " " }], target, context),
      ).toEqual({ ok: false, reason: "empty_title" });
    });
  });
}
test("不能给过去的日期新增任务", () => {
  expect(
    createLines(lines, { kind: "day", date: "2026-11-09" }, context).ok,
  ).toBe(false);
});
