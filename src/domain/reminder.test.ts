import { describe, expect, test } from "vitest";

import { dueReminderCheck, reminderRemaining } from "./reminder";
import type { Item } from "./types";

/** 本机时间 */
const at = (date: string, time: string) => new Date(`${date}T${time}:00`);

const SETTINGS = { day_boundary: "04:00", review_reminder_time: "22:30" };

describe("dueReminderCheck：现在该不该判定要不要提醒", () => {
  test("没到提醒时间不判定", () => {
    expect(dueReminderCheck(at("2026-11-10", "22:29"), SETTINGS, null)).toBe(
      null,
    );
    expect(dueReminderCheck(at("2026-11-10", "04:00"), SETTINGS, null)).toBe(
      null,
    );
  });

  test("到了提醒时间判定今天", () => {
    expect(dueReminderCheck(at("2026-11-10", "22:30"), SETTINGS, null)).toEqual(
      { today: "2026-11-10", key: "2026-11-10 22:30" },
    );
  });

  test("过了提醒时间才检查到（电脑刚醒、程序刚开），日界线之前照样判定", () => {
    expect(dueReminderCheck(at("2026-11-10", "23:45"), SETTINGS, null)).toEqual(
      { today: "2026-11-10", key: "2026-11-10 22:30" },
    );
    // 凌晨 1 点还是 11/10 这个逻辑日
    expect(dueReminderCheck(at("2026-11-11", "01:00"), SETTINGS, null)).toEqual(
      { today: "2026-11-10", key: "2026-11-10 22:30" },
    );
  });

  test("过了日界线是新的一天，又要等到提醒时间", () => {
    const yesterday = "2026-11-10 22:30";
    expect(
      dueReminderCheck(at("2026-11-11", "04:00"), SETTINGS, yesterday),
    ).toBe(null);
    expect(
      dueReminderCheck(at("2026-11-11", "22:30"), SETTINGS, yesterday),
    ).toEqual({ today: "2026-11-11", key: "2026-11-11 22:30" });
  });

  test("同一天判定过就不再判定", () => {
    const checked = "2026-11-10 22:30";
    expect(dueReminderCheck(at("2026-11-10", "23:00"), SETTINGS, checked)).toBe(
      null,
    );
    expect(dueReminderCheck(at("2026-11-11", "03:59"), SETTINGS, checked)).toBe(
      null,
    );
  });

  test("改了提醒时间，当天按新的时间再判定一次", () => {
    const settings = { ...SETTINGS, review_reminder_time: "23:00" };
    const checked = "2026-11-10 22:30";
    expect(dueReminderCheck(at("2026-11-10", "22:50"), settings, checked)).toBe(
      null,
    );
    expect(
      dueReminderCheck(at("2026-11-10", "23:00"), settings, checked),
    ).toEqual({ today: "2026-11-10", key: "2026-11-10 23:00" });
  });

  test("提醒时间设在午夜之后、日界线之前，也算当天的", () => {
    const settings = { ...SETTINGS, review_reminder_time: "01:30" };
    expect(dueReminderCheck(at("2026-11-10", "23:00"), settings, null)).toBe(
      null,
    );
    expect(
      dueReminderCheck(at("2026-11-11", "01:30"), settings, null),
    ).toMatchObject({ today: "2026-11-10" });
  });

  test("日界线和提醒时间都从设置读", () => {
    const settings = { day_boundary: "00:00", review_reminder_time: "21:00" };
    expect(
      dueReminderCheck(at("2026-11-10", "21:00"), settings, null),
    ).toMatchObject({ today: "2026-11-10" });
    // 日界线是午夜，凌晨 1 点已经是 11/11，还没到它的 21:00
    expect(dueReminderCheck(at("2026-11-11", "01:00"), settings, null)).toBe(
      null,
    );
  });
});

describe("reminderRemaining：还剩几条", () => {
  type Row = Pick<
    Item,
    "state" | "planned_date" | "original_date" | "done_date"
  >;
  const row = (fields: Partial<Row> = {}): Row => ({
    state: "scheduled",
    planned_date: "2026-11-10",
    original_date: "2026-11-10",
    done_date: "",
    ...fields,
  });

  test("今天没处理的、之前没补做的都算；做完的、以后的不算", () => {
    expect(
      reminderRemaining(
        [
          row(),
          row({ planned_date: "2026-11-08", original_date: "2026-11-08" }),
          row({ state: "done", done_date: "2026-11-10" }),
          row({ planned_date: "2026-11-11", original_date: "2026-11-11" }),
          row({ state: "abandoned" }),
        ],
        "2026-11-10",
      ),
    ).toBe(2);
  });

  test("全都处理完是 0，不提醒", () => {
    expect(
      reminderRemaining(
        [row({ state: "done", done_date: "2026-11-10" })],
        "2026-11-10",
      ),
    ).toBe(0);
  });
});
