import { describe, expect, test } from "vitest";

import {
  checkDueDate,
  deadlineEntries,
  deadlineEntryDate,
  deadlineOf,
  enterByDeadline,
  isNearDeadline,
  isPastDeadline,
  type DeadlineContext,
} from "./due";
import { addToPool, editItem, returnToPool } from "./pools";
import { enterSchedule } from "./recurring";
import { createTask, moveTask, splitTask } from "./schedule";
import { POOLS, type Item, type Pool, type PoolContext } from "./types";

// 下面的“今天”都是 2026-11-10（本机时间中午 12 点，日界线 04:00），提前 3 天
const NOON = new Date(2026, 10, 10, 12, 0);
const TODAY = "2026-11-10";
const LEAD = 3;

const item = (overrides: Partial<Item> = {}): Item => ({
  id: "item1",
  pool: "unscheduled",
  state: "pooled",
  title: "交材料",
  note: "",
  url: "",
  platform: "",
  pooled_at: "2026-11-01 09:00:00.000Z",
  renew_count: 0,
  renewed_date: "",
  planned_date: "",
  original_date: "",
  due_date: "",
  done_date: "",
  target_count: 0,
  done_count: 0,
  reschedule_count: 0,
  return_count: 0,
  defer_streak: 0,
  rank: 0,
  parent: "",
  recurring: "",
  version: 2,
  ...overrides,
});

const scheduled = (overrides: Partial<Item> = {}) =>
  item({
    state: "scheduled",
    planned_date: TODAY,
    original_date: TODAY,
    ...overrides,
  });

const deadlineCtx = (items: Item[] = []): DeadlineContext => ({
  now: NOON,
  settings: { day_boundary: "04:00", due_lead_days: LEAD },
  items,
});

const scheduleCtx = (items: Item[] = []) => ({
  now: NOON,
  settings: { day_boundary: "04:00", daily_limit: 2 },
  items,
});

const poolCtx = (items: Item[] = []): PoolContext => ({
  now: NOON,
  settings: {
    day_boundary: "04:00",
    pool_limits: Object.fromEntries(POOLS.map((pool) => [pool, 20])) as Record<
      Pool,
      number
    >,
  },
  items,
});

describe("截止日期怎么显示", () => {
  test("没设的没有", () => {
    expect(deadlineOf(item(), TODAY, LEAD)).toBeNull();
  });

  test("还远：还有 N 天，不变色", () => {
    expect(deadlineOf(item({ due_date: "2026-11-20" }), TODAY, LEAD)).toEqual({
      due: "2026-11-20",
      days: 10,
      level: "normal",
    });
  });

  test("进了提前几天（含正好提前 3 天、今天截止）就变色", () => {
    const level = (due: string) =>
      deadlineOf(item({ due_date: due }), TODAY, LEAD)?.level;
    expect(level("2026-11-14")).toBe("normal");
    expect(level("2026-11-13")).toBe("near");
    expect(level(TODAY)).toBe("near");
  });

  test("过了截止：天数是负的，颜色再重一档", () => {
    expect(deadlineOf(item({ due_date: "2026-11-08" }), TODAY, LEAD)).toEqual({
      due: "2026-11-08",
      days: -2,
      level: "overdue",
    });
  });

  test("已完成的定格在完成那天：截止前做完的不算过了截止", () => {
    const done = item({
      state: "done",
      due_date: "2026-11-08",
      done_date: "2026-11-07",
    });
    expect(deadlineOf(done, TODAY, LEAD)?.days).toBe(1);
    expect(
      deadlineOf({ ...done, done_date: "2026-11-09" }, TODAY, LEAD),
    ).toEqual({ due: "2026-11-08", days: -1, level: "overdue" });
  });

  test("提前天数是 0：截止当天才变色", () => {
    expect(deadlineOf(item({ due_date: "2026-11-11" }), TODAY, 0)?.level).toBe(
      "normal",
    );
    expect(deadlineOf(item({ due_date: TODAY }), TODAY, 0)?.level).toBe("near");
  });

  test("进没进提前几天：过了截止的也算，没设的不算", () => {
    expect(isNearDeadline(item({ due_date: "2026-11-13" }), TODAY, LEAD)).toBe(
      true,
    );
    expect(isNearDeadline(item({ due_date: "2026-11-01" }), TODAY, LEAD)).toBe(
      true,
    );
    expect(isNearDeadline(item({ due_date: "2026-11-14" }), TODAY, LEAD)).toBe(
      false,
    );
    expect(isNearDeadline(item(), TODAY, LEAD)).toBe(false);
  });
});

describe("挪到截止之后：只提示，不拦", () => {
  test("晚于截止才算，正好截止那天不算；没设的不算", () => {
    const withDue = scheduled({ due_date: "2026-11-12" });
    expect(isPastDeadline(withDue, "2026-11-13")).toBe(true);
    expect(isPastDeadline(withDue, "2026-11-12")).toBe(false);
    expect(isPastDeadline(scheduled(), "2030-01-01")).toBe(false);
  });

  test("挪日期照样能挪过去，截止日期不跟着变", () => {
    const result = moveTask(
      scheduled({
        planned_date: "2026-11-11",
        original_date: "2026-11-11",
        due_date: "2026-11-12",
      }),
      { date: "2026-11-13" },
      scheduleCtx(),
    );
    expect(result.ok).toBe(true);
    expect(result.ok && result.updates[0]?.changes).not.toHaveProperty(
      "due_date",
    );
  });
});

describe("设截止日期", () => {
  test("空的是不设；不能早于今天，今天可以；格式不对的拒绝", () => {
    expect(checkDueDate("", TODAY)).toBeNull();
    expect(checkDueDate(TODAY, TODAY)).toBeNull();
    expect(checkDueDate("2026-11-09", TODAY)).toBe("past_date");
    expect(checkDueDate("2026-02-30", TODAY)).toBe("invalid_date");
  });

  test("新建日程任务时设：存进 due_date；计划日期晚于截止也行", () => {
    const result = createTask(
      { id: "new1", title: "交材料", date: "2026-11-13", due: "2026-11-12" },
      scheduleCtx(),
    );
    expect(result.ok && result.creates[0]).toMatchObject({
      planned_date: "2026-11-13",
      original_date: "2026-11-13",
      due_date: "2026-11-12",
    });
  });

  test("新建日程任务：截止早于今天拒绝，不设的不带 due_date", () => {
    expect(
      createTask(
        { id: "new1", title: "交材料", date: TODAY, due: "2026-11-01" },
        scheduleCtx(),
      ),
    ).toEqual({ ok: false, reason: "past_date" });
    const plain = createTask(
      { id: "new1", title: "交材料", date: TODAY },
      scheduleCtx(),
    );
    expect(plain.ok && plain.creates[0]).not.toHaveProperty("due_date");
  });

  test("新建进池子时设：存进 due_date，照样在池子里（自动进日程另外做）", () => {
    const result = addToPool(
      { id: "new1", pool: "buy", title: "买车票", due: "2026-11-12" },
      poolCtx(),
    );
    expect(result.ok && result.creates[0]).toMatchObject({
      state: "pooled",
      due_date: "2026-11-12",
    });
    expect(
      addToPool(
        { id: "new1", pool: "buy", title: "买车票", due: "2026-11-01" },
        poolCtx(),
      ),
    ).toEqual({ ok: false, reason: "past_date" });
  });

  test("编辑时改：和改文字一样，只有条目改动，没有操作记录", () => {
    const result = editItem(item(), { due_date: "2026-11-20" }, poolCtx());
    expect(result).toEqual({
      ok: true,
      creates: [],
      updates: [
        { id: "item1", version: 2, changes: { due_date: "2026-11-20" } },
      ],
      events: [],
    });
  });

  test("编辑日程里的任务也能改、能清掉", () => {
    const result = editItem(
      scheduled({ due_date: "2026-11-12" }),
      { due_date: "" },
      poolCtx(),
    );
    expect(result.ok && result.updates[0]?.changes).toEqual({ due_date: "" });
  });

  test("编辑：改成今天之前的拒绝；没改的不查（已经过了截止的照样能改标题）", () => {
    expect(editItem(item(), { due_date: "2026-11-01" }, poolCtx())).toEqual({
      ok: false,
      reason: "past_date",
    });
    const overdue = scheduled({ due_date: "2026-11-08" });
    const result = editItem(
      overdue,
      { title: "交材料（补）", due_date: "2026-11-08" },
      poolCtx(),
    );
    expect(result.ok && result.updates[0]?.changes).toEqual({
      title: "交材料（补）",
    });
  });

  test("周期事项那一期的截止日期就是到期日，改不了", () => {
    const period = scheduled({ recurring: "rent1", due_date: "2026-11-13" });
    expect(editItem(period, { due_date: "2026-11-20" }, poolCtx())).toEqual({
      ok: false,
      reason: "recurring_item",
    });
  });
});

describe("拆分和放回", () => {
  test("拆出来的子任务继承截止日期", () => {
    const result = splitTask(
      scheduled({ due_date: "2026-11-12" }),
      {
        parts: [
          { id: "p1", title: "写初稿", date: TODAY },
          { id: "p2", title: "改稿", date: "2026-11-11" },
        ],
        tags: ["tag1"],
      },
      scheduleCtx(),
    );
    expect(result.ok && result.creates.map((part) => part.due_date)).toEqual([
      "2026-11-12",
      "2026-11-12",
    ]);
  });

  test("放回事项池时截止日期清空", () => {
    const result = returnToPool(
      scheduled({ due_date: "2026-11-12" }),
      { tags: ["tag1"] },
      poolCtx(),
    );
    expect(result.ok && result.updates[0]?.changes.due_date).toBe("");
  });
});

describe("池子里的条目到了提前几天自动进日程", () => {
  test("哪天进：截止日期往前推提前天数", () => {
    expect(deadlineEntryDate("2026-11-13", 3)).toBe(TODAY);
    expect(deadlineEntryDate("2026-11-13", 0)).toBe("2026-11-13");
  });

  test("该进的：池子里、设了截止、到了提前几天的（截止已经过了的也算）", () => {
    const items = [
      item({ id: "near", due_date: "2026-11-13" }),
      item({ id: "past", due_date: "2026-11-08" }),
      item({ id: "far", due_date: "2026-11-14" }),
      item({ id: "none" }),
      scheduled({ id: "scheduled", due_date: "2026-11-11" }),
      item({ id: "done", state: "done", due_date: "2026-11-11" }),
    ];
    expect(
      deadlineEntries(items, TODAY, LEAD).map((entry) => entry.id),
    ).toEqual(["near", "past"]);
  });

  test("进日程：计划日期、原定日期都是截止日，计数重新算；记一条排期，写上离开的池子", () => {
    const result = enterByDeadline(
      item({
        pool: "buy",
        due_date: "2026-11-12",
        reschedule_count: 2,
        defer_streak: 1,
      }),
      deadlineCtx(),
    );
    expect(result).toEqual({
      ok: true,
      creates: [],
      updates: [
        {
          id: "item1",
          version: 2,
          changes: {
            state: "scheduled",
            planned_date: "2026-11-12",
            original_date: "2026-11-12",
            reschedule_count: 0,
            defer_streak: 0,
            rank: 0,
          },
        },
      ],
      events: [
        {
          item: "item1",
          action: "schedule",
          at: NOON.toISOString(),
          logical_date: TODAY,
          to_date: "2026-11-12",
          from_pool: "buy",
        },
      ],
    });
  });

  test("那天满了也进（不拦，但计入数量）；排在那天列表的最后", () => {
    const full = Array.from({ length: 8 }, (_, index) =>
      scheduled({
        id: `other${index}`,
        planned_date: "2026-11-12",
        original_date: "2026-11-12",
        rank: index + 1,
      }),
    );
    const result = enterByDeadline(
      item({ due_date: "2026-11-12" }),
      deadlineCtx(full),
    );
    expect(result.ok && result.updates[0]?.changes.rank).toBe(9);
  });

  test("截止已经过了才进：计划日期在今天之前，就是普通的过期任务", () => {
    const result = enterByDeadline(
      item({ due_date: "2026-11-08" }),
      deadlineCtx(),
    );
    expect(result.ok && result.updates[0]?.changes.planned_date).toBe(
      "2026-11-08",
    );
  });

  test("还没到提前几天、没设截止、不在池子里的不进", () => {
    expect(
      enterByDeadline(item({ due_date: "2026-11-14" }), deadlineCtx()),
    ).toEqual({ ok: false, reason: "not_due" });
    expect(enterByDeadline(item(), deadlineCtx())).toEqual({
      ok: false,
      reason: "wrong_state",
    });
    expect(
      enterByDeadline(scheduled({ due_date: "2026-11-11" }), deadlineCtx()),
    ).toEqual({ ok: false, reason: "wrong_state" });
  });
});

describe("周期事项的那一期", () => {
  test("进日程时截止日期就是到期日", () => {
    const result = enterSchedule(
      {
        id: "rent1",
        name: "房租",
        rule: { kind: "monthly", day: 13 },
        next_due: "2026-11-13",
        remind_days: [3],
        note: "",
        stopped: false,
        version: 0,
      },
      { id: "inst1" },
      scheduleCtx(),
    );
    expect(result.ok && result.creates[0]?.due_date).toBe("2026-11-13");
  });
});
