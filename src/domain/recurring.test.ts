import { describe, expect, test } from "vitest";

import {
  activeInstance,
  catchUpDue,
  closePeriod,
  countdownList,
  createRecurring,
  daysUntilDue,
  defaultNextDue,
  dueForEntry,
  editRecurring,
  enterSchedule,
  entryDate,
  followingDue,
  isRemindDay,
  isRemindDays,
  isValidRule,
  nextOccurrence,
  parseRemindDays,
  remindDaysText,
  reopenPeriod,
  setStopped,
  type RecurringInput,
} from "./recurring";
import type { ActionContext, Recurring, RecurringRule } from "./types";

// 下面的“今天”都是 2026-11-10（本机时间中午 12 点，日界线 04:00）
const NOON = new Date(2026, 10, 10, 12, 0);
const TODAY = "2026-11-10";

const monthly = (day: number): RecurringRule => ({ kind: "monthly", day });
const yearly = (month: number, day: number): RecurringRule => ({
  kind: "yearly",
  month,
  day,
});
const everyDays = (days: number): RecurringRule => ({
  kind: "every_days",
  days,
});

/** 一条周期事项：每月 13 号交房租，提前 3 天和 1 天提醒。 */
const rent = (overrides: Partial<Recurring> = {}): Recurring => ({
  id: "rent1",
  name: "房租",
  rule: monthly(13),
  next_due: "2026-11-13",
  remind_days: [3, 1],
  note: "转给房东",
  stopped: false,
  version: 2,
  ...overrides,
});

const ctx = (overrides: Partial<ActionContext> = {}): ActionContext => ({
  now: NOON,
  settings: { day_boundary: "04:00", daily_limit: 8 },
  items: [],
  ...overrides,
});

describe("周期规则", () => {
  test("认识三种规则，数要在范围里；每年的 2/29 可以，4/31 不行", () => {
    expect(isValidRule(monthly(1))).toBe(true);
    expect(isValidRule(monthly(31))).toBe(true);
    expect(isValidRule(yearly(2, 29))).toBe(true);
    expect(isValidRule(everyDays(90))).toBe(true);

    expect(isValidRule(monthly(0))).toBe(false);
    expect(isValidRule(monthly(32))).toBe(false);
    expect(isValidRule(monthly(1.5))).toBe(false);
    expect(isValidRule(yearly(4, 31))).toBe(false);
    expect(isValidRule(yearly(13, 1))).toBe(false);
    expect(isValidRule(everyDays(0))).toBe(false);
    expect(isValidRule({ kind: "weekly", day: 1 })).toBe(false);
    expect(isValidRule(null)).toBe(false);
  });

  test("每月几号：这个月的还没过就是它，过了是下个月的；跨年照算", () => {
    expect(nextOccurrence(monthly(13), "2026-11-10")).toBe("2026-11-13");
    expect(nextOccurrence(monthly(13), "2026-11-13")).toBe("2026-12-13");
    expect(nextOccurrence(monthly(13), "2026-12-20")).toBe("2027-01-13");
  });

  test("每月 31 号：小月取最后一天，下个月回到 31 号", () => {
    expect(nextOccurrence(monthly(31), "2026-01-31")).toBe("2026-02-28");
    expect(nextOccurrence(monthly(31), "2026-02-28")).toBe("2026-03-31");
    expect(nextOccurrence(monthly(31), "2026-04-01")).toBe("2026-04-30");
    expect(nextOccurrence(monthly(30), "2028-01-30")).toBe("2028-02-29");
  });

  test("每年几月几号：今年的还没过就是今年，过了是明年；平年的 2/29 算 2/28", () => {
    expect(nextOccurrence(yearly(12, 1), "2026-11-10")).toBe("2026-12-01");
    expect(nextOccurrence(yearly(3, 1), "2026-11-10")).toBe("2027-03-01");
    expect(nextOccurrence(yearly(2, 29), "2027-01-01")).toBe("2027-02-28");
    expect(nextOccurrence(yearly(2, 29), "2027-02-28")).toBe("2028-02-29");
  });

  test("每 N 天：从给的那天往后数 N 天", () => {
    expect(nextOccurrence(everyDays(90), "2026-11-10")).toBe("2027-02-08");
  });

  test("新建时默认的到期日：每月、每年的是不早于今天的第一天，每 N 天的是 N 天后", () => {
    expect(defaultNextDue(monthly(10), TODAY)).toBe("2026-11-10");
    expect(defaultNextDue(monthly(9), TODAY)).toBe("2026-12-09");
    expect(defaultNextDue(yearly(11, 10), TODAY)).toBe("2026-11-10");
    expect(defaultNextDue(everyDays(7), TODAY)).toBe("2026-11-17");
  });

  test("下一期从这一期的到期日往后算，不看哪天完成的", () => {
    // 提前几天交了房租，下一期还是下个月 13 号
    expect(followingDue(monthly(13), "2026-11-13", TODAY)).toBe("2026-12-13");
    // 每 N 天也从到期日算
    expect(followingDue(everyDays(30), "2026-11-05", TODAY)).toBe("2026-12-05");
  });

  test("完成得太晚：跳到第一个不早于今天的那期，不补出中间错过的", () => {
    // 9/13 的房租 11/10 才完成：10/13 也过了，下一期是 11/13
    expect(followingDue(monthly(13), "2026-09-13", TODAY)).toBe("2026-11-13");
    // 正好今天的那期算数
    expect(followingDue(monthly(10), "2026-09-10", TODAY)).toBe("2026-11-10");
    expect(followingDue(everyDays(7), "2026-10-20", TODAY)).toBe("2026-11-10");
  });

  test("catchUpDue：不早于今天的不动，早于今天的往后跳", () => {
    expect(catchUpDue(monthly(13), "2026-11-13", TODAY)).toBe("2026-11-13");
    expect(catchUpDue(monthly(13), "2026-08-13", TODAY)).toBe("2026-11-13");
  });
});

describe("提醒日", () => {
  test("还有几天到期：今天到期是 0，逾期是负数", () => {
    expect(daysUntilDue("2026-11-13", TODAY)).toBe(3);
    expect(daysUntilDue(TODAY, TODAY)).toBe(0);
    expect(daysUntilDue("2026-11-08", TODAY)).toBe(-2);
  });

  test("第一个提醒日（提前最多的那天）进日程；没设提前提醒的到期那天进", () => {
    expect(entryDate(rent())).toBe("2026-11-10");
    expect(entryDate(rent({ remind_days: [7, 3, 1] }))).toBe("2026-11-06");
    expect(entryDate(rent({ remind_days: [] }))).toBe("2026-11-13");
  });

  test("提醒日是提前天数里的那几天，停用的不算", () => {
    expect(isRemindDay(rent(), "2026-11-10")).toBe(true); // 提前 3 天
    expect(isRemindDay(rent(), "2026-11-11")).toBe(false); // 提前 2 天
    expect(isRemindDay(rent(), "2026-11-12")).toBe(true); // 提前 1 天
    expect(isRemindDay(rent(), "2026-11-13")).toBe(false); // 到期那天没设
    expect(isRemindDay(rent({ remind_days: [0] }), "2026-11-13")).toBe(true);
    expect(isRemindDay(rent({ stopped: true }), "2026-11-10")).toBe(false);
  });

  test("提前天数：0–365 的整数，不重复，从大到小，最多 10 个", () => {
    expect(isRemindDays([7, 3, 1, 0])).toBe(true);
    expect(isRemindDays([])).toBe(true);
    expect(isRemindDays([1, 3])).toBe(false);
    expect(isRemindDays([3, 3])).toBe(false);
    expect(isRemindDays([366])).toBe(false);
    expect(isRemindDays([-1])).toBe(false);
    expect(isRemindDays([1.5])).toBe(false);
    expect(isRemindDays(Array.from({ length: 11 }, (_, i) => 20 - i))).toBe(
      false,
    );
    expect(isRemindDays("3, 1")).toBe(false);
  });

  test("输入框里的天数：逗号、顿号、空白都能分开，去重、从大到小；写错的是 null", () => {
    expect(parseRemindDays("1, 3，7")).toEqual([7, 3, 1]);
    expect(parseRemindDays(" 7、3 3 ")).toEqual([7, 3]);
    expect(parseRemindDays("")).toEqual([]);
    expect(parseRemindDays("3, 一")).toBeNull();
    expect(parseRemindDays("3.5")).toBeNull();
    expect(parseRemindDays("400")).toBeNull();
    expect(remindDaysText([7, 3, 1])).toBe("7, 3, 1");
    expect(remindDaysText([])).toBe("");
  });
});

describe("倒计时", () => {
  test("在用的按到期日从近到远、一样的按名字，停用的放最后", () => {
    const list = [
      rent({ id: "a", name: "房租", next_due: "2026-11-13" }),
      rent({ id: "b", name: "宽带", next_due: "2026-11-08" }),
      rent({ id: "c", name: "电费", next_due: "2026-11-13" }),
      rent({ id: "d", name: "会员", next_due: "2026-11-01", stopped: true }),
    ];

    const { active, stopped } = countdownList(list);

    // 电（diàn）在房（fáng）前面
    expect(active.map((entry) => entry.id)).toEqual(["b", "c", "a"]);
    expect(stopped.map((entry) => entry.id)).toEqual(["d"]);
  });
});

describe("进日程", () => {
  const instance = (state: "scheduled" | "done", recurring = "rent1") => ({
    state,
    recurring,
  });

  test("到了第一个提醒日、这一期还不在日程里，就该进；停用的、没到日子的不进", () => {
    const list = [
      rent(),
      rent({ id: "later", next_due: "2026-11-20" }),
      rent({ id: "off", stopped: true }),
      rent({ id: "late", next_due: "2026-11-01" }), // 设备好几天没打开，已经过了到期日
    ];

    expect(dueForEntry(list, [], TODAY).map((entry) => entry.id)).toEqual([
      "rent1",
      "late",
    ]);
  });

  test("这一期已经在日程里（还没处理）就不再建；做完的那条不算", () => {
    expect(dueForEntry([rent()], [instance("scheduled")], TODAY)).toEqual([]);
    expect(dueForEntry([rent()], [instance("done")], TODAY)).toHaveLength(1);
    expect(
      dueForEntry([rent()], [instance("scheduled", "other")], TODAY),
    ).toHaveLength(1);
    expect(activeInstance(rent(), [instance("scheduled")])).toEqual(
      instance("scheduled"),
    );
  });

  test("建一条任务：计划日期、原定日期、截止日期都是到期日，带名字和备注；记一条新建；周期事项的版本号 +1", () => {
    const result = enterSchedule(rent(), { id: "inst1" }, ctx());

    expect(result).toEqual({
      ok: true,
      creates: [
        {
          id: "inst1",
          pool: "unscheduled",
          state: "scheduled",
          title: "房租",
          note: "转给房东",
          planned_date: "2026-11-13",
          original_date: "2026-11-13",
          rank: 0,
          recurring: "rent1",
          due_date: "2026-11-13",
        },
      ],
      updates: [],
      events: [
        {
          item: "inst1",
          action: "create",
          at: NOON.toISOString(),
          logical_date: TODAY,
          to_date: "2026-11-13",
        },
      ],
      recurringUpdates: [{ id: "rent1", version: 2, changes: {} }],
    });
  });

  test("那天满了也进（不拦，但计入数量）；排在那天列表的最后", () => {
    const full = Array.from({ length: 8 }, (_, index) => ({
      id: `t${index}`,
      state: "scheduled" as const,
      pool: "unscheduled" as const,
      planned_date: "2026-11-13",
      original_date: "2026-11-13",
      pooled_at: "",
      rank: index,
    }));

    const result = enterSchedule(rent(), { id: "inst1" }, ctx({ items: full }));

    expect(result.ok && result.creates[0]?.rank).toBe(8);
  });

  test("停用的、没到第一个提醒日的拒绝", () => {
    expect(enterSchedule(rent({ stopped: true }), { id: "x" }, ctx())).toEqual({
      ok: false,
      reason: "wrong_state",
    });
    expect(
      enterSchedule(rent({ next_due: "2026-11-20" }), { id: "x" }, ctx()),
    ).toEqual({ ok: false, reason: "not_due" });
  });
});

describe("这一期完成、取消完成", () => {
  const item = { recurring: "rent1", original_date: "2026-11-13" };
  const clock = { now: NOON, settings: { day_boundary: "04:00" } };

  test("完成：推到下一期，带读到的版本号", () => {
    expect(closePeriod(item, { ...clock, recurring: [rent()] })).toEqual([
      { id: "rent1", version: 2, changes: { next_due: "2026-12-13" } },
    ]);
  });

  test("取消完成：推回这一期的到期日", () => {
    const advanced = rent({ next_due: "2026-12-13", version: 3 });
    expect(reopenPeriod(item, { ...clock, recurring: [advanced] })).toEqual([
      { id: "rent1", version: 3, changes: { next_due: "2026-11-13" } },
    ]);
  });

  test("不是周期事项的任务什么都不改；周期事项还没取到的拒绝", () => {
    const plain = { recurring: "", original_date: TODAY };
    expect(closePeriod(plain, clock)).toEqual([]);
    expect(reopenPeriod(plain, clock)).toEqual([]);
    expect(closePeriod(item, clock)).toBe("recurring_unknown");
    expect(closePeriod(item, { ...clock, recurring: [] })).toBe(
      "recurring_unknown",
    );
  });
});

describe("周期事项页", () => {
  const clock = { now: NOON, settings: { day_boundary: "04:00" } };
  const input = (overrides: Partial<RecurringInput> = {}): RecurringInput => ({
    name: " 房租 ",
    rule: monthly(13),
    next_due: "2026-11-13",
    remind_days: [3, 1],
    note: " 转给房东 ",
    ...overrides,
  });

  test("新建：去掉多余空白，没停用；不写操作记录", () => {
    expect(createRecurring({ ...input(), id: "new1" }, clock)).toEqual({
      ok: true,
      creates: [],
      updates: [],
      events: [],
      recurringCreates: [
        {
          id: "new1",
          name: "房租",
          rule: monthly(13),
          next_due: "2026-11-13",
          remind_days: [3, 1],
          note: "转给房东",
          stopped: false,
        },
      ],
    });
  });

  test("新建：名字空的、规则不对、到期日早于今天、提前天数不对的拒绝", () => {
    const reason = (overrides: Partial<RecurringInput>) => {
      const result = createRecurring({ ...input(overrides), id: "x" }, clock);
      return result.ok ? null : result.reason;
    };
    expect(reason({ name: "  " })).toBe("empty_title");
    expect(reason({ rule: monthly(40) })).toBe("invalid_rule");
    expect(reason({ next_due: "2026-11-09" })).toBe("past_date");
    expect(reason({ next_due: "2026-11-31" })).toBe("invalid_date");
    expect(reason({ remind_days: [1, 3] })).toBe("invalid_remind_days");
    expect(reason({ next_due: TODAY })).toBeNull();
  });

  test("编辑：只提交改了的字段，带读到的版本号", () => {
    const result = editRecurring(
      rent(),
      input({ name: "房租和水费", remind_days: [7, 3, 1] }),
      { ...clock, items: [] },
    );

    expect(result).toEqual({
      ok: true,
      creates: [],
      updates: [],
      events: [],
      recurringUpdates: [
        {
          id: "rent1",
          version: 2,
          changes: { name: "房租和水费", remind_days: [7, 3, 1] },
        },
      ],
    });
  });

  test("编辑：这一期已经在日程里时不能改到期日，别的照样能改", () => {
    const items = [{ state: "scheduled" as const, recurring: "rent1" }];
    expect(
      editRecurring(rent(), input({ next_due: "2026-11-15" }), {
        ...clock,
        items,
      }),
    ).toEqual({ ok: false, reason: "recurring_active" });
    expect(
      editRecurring(rent(), input({ rule: monthly(15) }), { ...clock, items })
        .ok,
    ).toBe(true);
  });

  test("编辑：没改到期日时，到期日已经过了也能改别的（逾期的那一期还在日程里）", () => {
    const overdue = rent({ next_due: "2026-11-05" });
    const result = editRecurring(
      overdue,
      input({ next_due: "2026-11-05", note: "新备注" }),
      { ...clock, items: [{ state: "scheduled", recurring: "rent1" }] },
    );
    expect(result.ok && result.recurringUpdates).toEqual([
      { id: "rent1", version: 2, changes: { note: "新备注" } },
    ]);
  });

  test("停用、恢复；恢复时到期日已经过了、这一期不在日程里的跳到不早于今天的那期", () => {
    const stop = setStopped(rent(), true, { ...clock, items: [] });
    expect(stop.ok && stop.recurringUpdates).toEqual([
      { id: "rent1", version: 2, changes: { stopped: true } },
    ]);

    const paused = rent({ stopped: true, next_due: "2026-09-13" });
    const resume = setStopped(paused, false, { ...clock, items: [] });
    expect(resume.ok && resume.recurringUpdates).toEqual([
      {
        id: "rent1",
        version: 2,
        changes: { stopped: false, next_due: "2026-11-13" },
      },
    ]);

    // 这一期还在日程里（逾期），到期日不动
    const withInstance = setStopped(paused, false, {
      ...clock,
      items: [{ state: "scheduled", recurring: "rent1" }],
    });
    expect(withInstance.ok && withInstance.recurringUpdates).toEqual([
      { id: "rent1", version: 2, changes: { stopped: false } },
    ]);

    expect(setStopped(rent(), false, { ...clock, items: [] })).toEqual({
      ok: false,
      reason: "wrong_state",
    });
  });
});
