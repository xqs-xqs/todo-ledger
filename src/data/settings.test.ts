import { describe, expect, test } from "vitest";

import { parseSettings, type SettingRow } from "./settings";

/** 和迁移 1794312001、1794312007、1794312008、1794312009 写入的默认值一致 */
const DEFAULT_ROWS: SettingRow[] = [
  { key: "day_boundary", value: "04:00" },
  { key: "review_reminder_time", value: "22:30" },
  { key: "daily_limit", value: 8 },
  { key: "defer_threshold", value: 3 },
  { key: "defer_basis", value: "delay_days" },
  { key: "delay_levels", value: [1, 3, 7] },
  { key: "pool_full_list_size", value: 5 },
  {
    key: "pool_limits",
    value: {
      unscheduled: 20,
      question: 30,
      ponder: 15,
      ask_ai: 20,
      answer: 15,
      video: 20,
      article: 20,
      want: 10,
      buy: 15,
      idea: 50,
    },
  },
  {
    key: "pool_expiry_days",
    value: {
      unscheduled: 14,
      question: 14,
      ponder: 30,
      ask_ai: 14,
      answer: 14,
      video: 14,
      article: 14,
      want: 30,
      buy: 30,
      idea: 30,
    },
  },
  { key: "renew_limit", value: null },
  { key: "recurring_remind_days", value: [3, 1] },
  { key: "recurring_email_enabled", value: true },
  { key: "recurring_email_to", value: "" },
  { key: "recurring_email_time", value: "09:00" },
  { key: "weekly_report_day", value: 0 },
  { key: "due_lead_days", value: 3 },
];

const withValue = (key: string, value: unknown) =>
  DEFAULT_ROWS.map((row) => (row.key === key ? { key, value } : row));

describe("parseSettings", () => {
  test("默认设置拼成一个对象", () => {
    const settings = parseSettings(DEFAULT_ROWS);

    expect(settings.day_boundary).toBe("04:00");
    expect(settings.daily_limit).toBe(8);
    expect(settings.delay_levels).toEqual([1, 3, 7]);
    expect(settings.pool_limits.idea).toBe(50);
    expect(settings.pool_expiry_days.ponder).toBe(30);
    expect(settings.renew_limit).toBeNull();
    expect(settings.recurring_remind_days).toEqual([3, 1]);
  });

  test("周期事项默认提前提醒：从大到小的天数，顺序不对、不是整数的说明数据坏了", () => {
    expect(
      parseSettings(withValue("recurring_remind_days", []))
        .recurring_remind_days,
    ).toEqual([]);
    expect(() =>
      parseSettings(withValue("recurring_remind_days", [1, 3])),
    ).toThrow();
    expect(() =>
      parseSettings(withValue("recurring_remind_days", "3, 1")),
    ).toThrow();
  });

  test("周报在星期几只能是 0–6 的整数", () => {
    expect(() => parseSettings(withValue("weekly_report_day", 7))).toThrow(
      "weekly_report_day",
    );
    expect(
      parseSettings(withValue("weekly_report_day", 6)).weekly_report_day,
    ).toBe(6);
  });

  test("续期上限可以是一个数（开启了上限）", () => {
    expect(parseSettings(withValue("renew_limit", 3)).renew_limit).toBe(3);
  });

  test("多出来的行不影响（以后加的设置项）", () => {
    expect(() =>
      parseSettings([...DEFAULT_ROWS, { key: "weekly_report_day", value: 0 }]),
    ).not.toThrow();
  });

  test("缺项就抛错，错误里有设置项的名字", () => {
    const rows = DEFAULT_ROWS.filter((row) => row.key !== "daily_limit");
    expect(() => parseSettings(rows)).toThrow("daily_limit");
  });

  test.each([
    ["day_boundary", "4:00"],
    ["day_boundary", "24:00"],
    ["daily_limit", "8"],
    ["daily_limit", -1],
    ["daily_limit", 2.5],
    ["defer_basis", "streak"],
    ["delay_levels", [1, 3]],
    ["pool_limits", { unscheduled: 20 }],
    ["pool_expiry_days", { unscheduled: 14 }],
    ["renew_limit", "3"],
    ["renew_limit", -1],
  ])("%s 是 %j 时抛错", (key, value) => {
    expect(() => parseSettings(withValue(key, value))).toThrow(key);
  });
});
