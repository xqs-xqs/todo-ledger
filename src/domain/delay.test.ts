import { describe, expect, test } from "vitest";

import {
  delayDays,
  delayLevel,
  taskDelayDays,
  type DelayLevels,
} from "./delay";

describe("delayDays：拖延天数", () => {
  test("PRD 的例子：原定 11/3，今天 11/9，已拖 6 天", () => {
    expect(delayDays("2026-11-03", "2026-11-09")).toBe(6);
  });

  test("到期当天是 0，第二天是 1", () => {
    expect(delayDays("2026-11-10", "2026-11-10")).toBe(0);
    expect(delayDays("2026-11-10", "2026-11-11")).toBe(1);
  });

  test("原定日期还没到，算 0，不出负数", () => {
    expect(delayDays("2026-11-15", "2026-11-10")).toBe(0);
  });

  test("跨月照算", () => {
    expect(delayDays("2026-10-30", "2026-11-02")).toBe(3);
  });
});

describe("taskDelayDays：一条任务的拖延天数", () => {
  test("没完成的算到今天", () => {
    const item = {
      state: "scheduled",
      original_date: "2026-11-03",
      done_date: "",
    } as const;
    expect(taskDelayDays(item, "2026-11-10")).toBe(7);
  });

  test("完成的定格在完成那天，之后再看也不变", () => {
    const item = {
      state: "done",
      original_date: "2026-11-03",
      done_date: "2026-11-05",
    } as const;
    expect(taskDelayDays(item, "2026-11-05")).toBe(2);
    expect(taskDelayDays(item, "2026-11-20")).toBe(2);
  });
});

describe("delayLevel：拖延变色", () => {
  // 默认设置：1–2 天黄，3–6 天橙，7 天及以上红
  const defaults: DelayLevels = [1, 3, 7];

  test.each([
    [0, 0],
    [1, 1],
    [2, 1],
    [3, 2],
    [6, 2],
    [7, 3],
    [100, 3],
  ])("默认设置下拖 %i 天是第 %i 级", (days, level) => {
    expect(delayLevel(days, defaults)).toBe(level);
  });

  test("分级跟着设置变", () => {
    const custom: DelayLevels = [2, 5, 10];

    expect(delayLevel(1, custom)).toBe(0);
    expect(delayLevel(2, custom)).toBe(1);
    expect(delayLevel(5, custom)).toBe(2);
    expect(delayLevel(9, custom)).toBe(2);
    expect(delayLevel(10, custom)).toBe(3);
  });
});
