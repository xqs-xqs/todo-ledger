import { describe, expect, test } from "vitest";

import { formatLongDate, formatShortDate, formatTaskMeta } from "./format";

const TODAY = "2026-11-10";

test("formatLongDate：月日加星期", () => {
  expect(formatLongDate(TODAY)).toBe("11月10日 周二");
  expect(formatLongDate("2026-11-08")).toBe("11月8日 周日");
});

test("formatShortDate：同一年只写月日，跨年带年份", () => {
  expect(formatShortDate("2026-11-03", TODAY)).toBe("11/3");
  expect(formatShortDate("2025-12-28", TODAY)).toBe("2025/12/28");
});

describe("formatTaskMeta", () => {
  test("PRD 的例子：原定 11/3 · 已拖 6 天 · 改期 1 次", () => {
    expect(
      formatTaskMeta(
        { original_date: "2026-11-03", reschedule_count: 1, return_count: 0 },
        6,
        "2026-11-09",
      ),
    ).toBe("原定 11/3 · 已拖 6 天 · 改期 1 次");
  });

  test("拖延和改期是 0 的部分不显示", () => {
    expect(
      formatTaskMeta(
        { original_date: TODAY, reschedule_count: 0, return_count: 0 },
        0,
        TODAY,
      ),
    ).toBe("原定 11/10");
    expect(
      formatTaskMeta(
        { original_date: "2026-11-08", reschedule_count: 0, return_count: 0 },
        2,
        TODAY,
      ),
    ).toBe("原定 11/8 · 已拖 2 天");
    expect(
      formatTaskMeta(
        { original_date: TODAY, reschedule_count: 2, return_count: 0 },
        0,
        TODAY,
      ),
    ).toBe("原定 11/10 · 改期 2 次");
  });
});

test("formatTaskMeta：放回过的写上“曾放回 N 次”，排在最后", () => {
  expect(
    formatTaskMeta(
      { original_date: TODAY, reschedule_count: 0, return_count: 2 },
      0,
      TODAY,
    ),
  ).toBe("原定 11/10 · 曾放回 2 次");
  expect(
    formatTaskMeta(
      { original_date: "2026-11-08", reschedule_count: 1, return_count: 1 },
      2,
      TODAY,
    ),
  ).toBe("原定 11/8 · 已拖 2 天 · 改期 1 次 · 曾放回 1 次");
});
