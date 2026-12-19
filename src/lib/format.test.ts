import { describe, expect, test } from "vitest";

import {
  formatAverage,
  formatClock,
  formatLongDate,
  formatPickedDate,
  formatPoolMeta,
  formatShortDate,
  formatDeadline,
  formatEventChange,
  formatTaskMeta,
} from "./format";

const TODAY = "2026-11-10";

test("formatPickedDate：日历选好的日子，不是今年的带年份", () => {
  expect(formatPickedDate("2026-12-05", TODAY)).toBe("12月5日 周六");
  expect(formatPickedDate("2027-01-05", TODAY)).toBe("2027年1月5日 周二");
});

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

  test("周期事项的那一期：没做完的写还有几天到期、今天到期、逾期几天；做完的写哪天到期", () => {
    const rent = {
      original_date: "2026-11-13",
      reschedule_count: 0,
      return_count: 0,
      recurring: "r1",
      state: "scheduled" as const,
    };
    expect(formatTaskMeta(rent, 0, TODAY)).toBe("还有 3 天到期");
    expect(formatTaskMeta(rent, 0, "2026-11-13")).toBe("今天到期");
    expect(
      formatTaskMeta({ ...rent, reschedule_count: 1 }, 2, "2026-11-15"),
    ).toBe("逾期 2 天 · 改期 1 次");
    expect(formatTaskMeta({ ...rent, state: "done" }, 1, "2026-11-14")).toBe(
      "11/13 到期 · 已拖 1 天",
    );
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

describe("formatPoolMeta", () => {
  test("PRD 的例子：入池 10/1 · 已放 39 天 · 续期 2 次", () => {
    expect(
      formatPoolMeta(
        { renew_count: 2, return_count: 0 },
        { pooledDate: "2026-10-01", days: 39, expiredAfter: null },
        TODAY,
      ),
    ).toBe("入池 10/1 · 已放 39 天 · 续期 2 次");
  });

  test("今天入池的只写入池日期", () => {
    expect(
      formatPoolMeta(
        { renew_count: 0, return_count: 0 },
        { pooledDate: TODAY, days: 0, expiredAfter: null },
        TODAY,
      ),
    ).toBe("入池 11/10");
  });

  test("放回过的写上次数，过期的最后写放了超过几天（不写“已过期”，免得当成截止日期）", () => {
    expect(
      formatPoolMeta(
        { renew_count: 0, return_count: 1 },
        { pooledDate: "2026-10-20", days: 21, expiredAfter: 14 },
        TODAY,
      ),
    ).toBe("入池 10/20 · 已放 21 天 · 曾放回 1 次 · 放太久（超过 14 天）");
  });
});

describe("formatAverage", () => {
  test("最多一位小数，整数不带 .0", () => {
    expect(formatAverage(2.5)).toBe("2.5");
    expect(formatAverage(3)).toBe("3");
    expect(formatAverage(7 / 3)).toBe("2.3");
    expect(formatAverage(0.25)).toBe("0.3");
  });
});

describe("formatClock", () => {
  // 用本机时间构造，和函数里读的是同一个时区
  const now = new Date(2026, 10, 25, 10, 0);

  test("今天的：只写几点", () => {
    expect(formatClock(new Date(2026, 10, 25, 9, 5).getTime(), now)).toBe(
      "09:05",
    );
  });

  test("不是今天的：带上日期；不是今年的再带年份", () => {
    expect(formatClock(new Date(2026, 10, 24, 21, 30).getTime(), now)).toBe(
      "11/24 21:30",
    );
    expect(formatClock(new Date(2025, 11, 31, 23, 59).getTime(), now)).toBe(
      "2025/12/31 23:59",
    );
  });
});

describe("截止日期（v0.3）", () => {
  test("PRD 的例子：截止 12/1 · 还有 3 天", () => {
    expect(
      formatDeadline(
        { due: "2026-12-01", days: 3, level: "near" },
        "2026-11-28",
      ),
    ).toBe("截止 12/1 · 还有 3 天");
  });

  test("今天截止；过了截止写“已过截止 N 天”", () => {
    expect(formatDeadline({ due: TODAY, days: 0, level: "near" }, TODAY)).toBe(
      "截止 11/10 · 今天截止",
    );
    expect(
      formatDeadline({ due: "2026-11-08", days: -2, level: "overdue" }, TODAY),
    ).toBe("已过截止 2 天");
  });

  test("做完的只写截止哪天", () => {
    expect(
      formatDeadline(
        { due: "2026-11-08", days: -2, level: "overdue" },
        TODAY,
        true,
      ),
    ).toBe("截止 11/8");
  });

  test("原定日期就是截止日期的（自动进日程的）：不写原定和已拖，改期照写", () => {
    const item = {
      original_date: "2026-11-08",
      due_date: "2026-11-08",
      reschedule_count: 1,
      return_count: 0,
    };
    expect(formatTaskMeta(item, 2, TODAY)).toBe("改期 1 次");
    expect(formatTaskMeta({ ...item, reschedule_count: 0 }, 2, TODAY)).toBe("");
  });

  test("截止日期和原定日期不同的：原定、已拖照写", () => {
    expect(
      formatTaskMeta(
        {
          original_date: "2026-11-08",
          due_date: "2026-11-20",
          reschedule_count: 0,
          return_count: 0,
        },
        2,
        TODAY,
      ),
    ).toBe("原定 11/8 · 已拖 2 天");
  });
});

test("周期事项的那一期（v0.3 起有截止日期）：和截止日期一个写法，不写“还有 N 天到期”", () => {
  const period = {
    original_date: "2026-11-13",
    due_date: "2026-11-13",
    reschedule_count: 0,
    return_count: 0,
    recurring: "rent1",
    state: "scheduled" as const,
  };
  expect(formatTaskMeta(period, 0, TODAY)).toBe("");
  expect(formatTaskMeta({ ...period, reschedule_count: 1 }, 0, TODAY)).toBe(
    "改期 1 次",
  );
  // 上线前就进了日程的那一期没有截止日期：照旧
  expect(formatTaskMeta({ ...period, due_date: "" }, 0, TODAY)).toBe(
    "还有 3 天到期",
  );
});

test("formatEventChange：操作记录里日期、池子的变化", () => {
  const none = {
    from_date: "",
    to_date: "",
    from_pool: "",
    to_pool: "",
  } as const;
  // 改期、顺延
  expect(
    formatEventChange(
      { ...none, from_date: "2026-11-09", to_date: "2026-11-12" },
      TODAY,
    ),
  ).toBe("11/9 → 11/12");
  // 从池子排进日程、放回、换池
  expect(
    formatEventChange({ ...none, from_pool: "want", to_date: TODAY }, TODAY),
  ).toBe("想做 → 11/10");
  expect(
    formatEventChange(
      { ...none, from_date: TODAY, to_pool: "unscheduled" },
      TODAY,
    ),
  ).toBe("11/10 → 待安排");
  expect(
    formatEventChange({ ...none, from_pool: "want", to_pool: "buy" }, TODAY),
  ).toBe("想做 → 待买");
  // 只有一头的：新建、放弃、归档
  expect(formatEventChange({ ...none, to_date: "2027-01-02" }, TODAY)).toBe(
    "排在 2027/1/2",
  );
  expect(formatEventChange({ ...none, to_pool: "idea" }, TODAY)).toBe(
    "进了灵感",
  );
  expect(formatEventChange({ ...none, from_date: TODAY }, TODAY)).toBe(
    "原排 11/10",
  );
  expect(formatEventChange({ ...none, from_pool: "idea" }, TODAY)).toBe(
    "原在灵感",
  );
  // 完成、续期：没有变化可写
  expect(formatEventChange(none, TODAY)).toBe("");
});
