import { expect, test } from "vitest";

import { addMonths, monthOf, monthWeeks, sameDayIn } from "./calendar";

test("前后翻月，跨年也对", () => {
  expect(addMonths("2026-12", 1)).toBe("2027-01");
  expect(addMonths("2026-01", -1)).toBe("2025-12");
  expect(addMonths("2026-05", 0)).toBe("2026-05");
  expect(addMonths("2026-11", 14)).toBe("2028-01");
  expect(monthOf("2026-12-05")).toBe("2026-12");
});

test("2026 年 12 月：1 号是星期二，前面空一格，最后一行 31 号后面空三格", () => {
  const weeks = monthWeeks("2026-12");

  expect(weeks).toHaveLength(5);
  expect(weeks[0]).toEqual([
    null,
    "2026-12-01",
    "2026-12-02",
    "2026-12-03",
    "2026-12-04",
    "2026-12-05",
    "2026-12-06",
  ]);
  expect(weeks.at(-1)).toEqual([
    "2026-12-28",
    "2026-12-29",
    "2026-12-30",
    "2026-12-31",
    null,
    null,
    null,
  ]);
});

test("从星期一开始、28 天的二月正好四行；闰年二月有 29 号", () => {
  expect(monthWeeks("2027-02")).toHaveLength(4);
  expect(monthWeeks("2027-02")[0]?.[0]).toBe("2027-02-01");
  expect(monthWeeks("2028-02").flat()).toContain("2028-02-29");
});

test("从星期日开始的 31 天月份要六行", () => {
  // 2026-03-01 是星期日
  const weeks = monthWeeks("2026-03");
  expect(weeks).toHaveLength(6);
  expect(weeks[0]?.[6]).toBe("2026-03-01");
});

test("翻月时停在同一个号，那个月没有的停在月底", () => {
  expect(sameDayIn("2026-12-05", "2027-01")).toBe("2027-01-05");
  expect(sameDayIn("2027-01-31", "2027-02")).toBe("2027-02-28");
  expect(sameDayIn("2027-01-31", "2028-02")).toBe("2028-02-29");
});
