import { describe, expect, test } from "vitest";

import { delayDays, delayLevel, type DelayLevels } from "./delay";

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
