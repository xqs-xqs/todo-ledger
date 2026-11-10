import { describe, expect, test } from "vitest";

import {
  abandonTask,
  completeTask,
  countOnDay,
  createTask,
  isDayFull,
  moveKind,
  moveTask,
  scheduleItem,
  uncompleteTask,
} from "./schedule";
import type { ActionContext, Item } from "./types";

// 下面的“今天”都是 2026-11-10（本机时间中午 12 点，日界线 04:00）
const NOON = new Date(2026, 10, 10, 12, 0);
const TODAY = "2026-11-10";
const TOMORROW = "2026-11-11";
const YESTERDAY = "2026-11-09";

const ctx = (overrides: Partial<ActionContext> = {}): ActionContext => ({
  now: NOON,
  settings: { day_boundary: "04:00", daily_limit: 8 },
  items: [],
  ...overrides,
});

/** 一条日程任务，默认计划在今天、原定也是今天。 */
const task = (overrides: Partial<Item> = {}): Item => ({
  id: "task1",
  pool: "unscheduled",
  state: "scheduled",
  title: "写周报",
  planned_date: TODAY,
  original_date: TODAY,
  done_date: "",
  reschedule_count: 0,
  defer_streak: 0,
  version: 3,
  ...overrides,
});

/** 某天已经排了 count 条。 */
const dayWith = (count: number, date: string) =>
  Array.from({ length: count }, () => task({ planned_date: date }));

describe("每日上限", () => {
  test("只数计划日期正好是那天、还没处理的任务", () => {
    const items = [
      task({ planned_date: TODAY }),
      task({ planned_date: TODAY }),
      task({ planned_date: TODAY, state: "done" }), // 做完的不占
      task({ planned_date: TODAY, state: "abandoned" }), // 放弃的不占
      task({ planned_date: YESTERDAY }), // 过期没处理的不占今天的名额
      task({ planned_date: TOMORROW }),
      task({ planned_date: "", state: "pooled" }),
    ];

    expect(countOnDay(items, TODAY)).toBe(2);
    expect(countOnDay(items, TOMORROW)).toBe(1);
  });

  test("到上限算满，上限从设置来", () => {
    expect(isDayFull(dayWith(7, TODAY), TODAY, 8)).toBe(false);
    expect(isDayFull(dayWith(8, TODAY), TODAY, 8)).toBe(true);
    expect(isDayFull(dayWith(2, TODAY), TODAY, 2)).toBe(true);
  });

  test("调低上限后已经超出的那天也算满", () => {
    expect(isDayFull(dayWith(8, TODAY), TODAY, 5)).toBe(true);
  });
});

describe("createTask：直接新建", () => {
  test("新任务进待安排池、状态已排期，计划日期和原定日期都是选的那天", () => {
    const result = createTask(
      { id: "new1", title: "  买牛奶 ", date: TOMORROW },
      ctx(),
    );

    expect(result).toEqual({
      ok: true,
      creates: [
        {
          id: "new1",
          pool: "unscheduled",
          state: "scheduled",
          title: "买牛奶",
          planned_date: TOMORROW,
          original_date: TOMORROW,
        },
      ],
      updates: [],
      events: [
        {
          item: "new1",
          action: "create",
          at: NOON.toISOString(),
          logical_date: TODAY,
          to_date: TOMORROW,
        },
      ],
    });
  });

  test("可以建在今天", () => {
    const result = createTask(
      { id: "new1", title: "买牛奶", date: TODAY },
      ctx(),
    );

    expect(result.ok).toBe(true);
  });

  test("标题为空被拒绝", () => {
    expect(
      createTask({ id: "new1", title: "   ", date: TODAY }, ctx()),
    ).toEqual({
      ok: false,
      reason: "empty_title",
    });
  });

  test("不能建在今天之前", () => {
    expect(
      createTask({ id: "new1", title: "买牛奶", date: YESTERDAY }, ctx()),
    ).toEqual({ ok: false, reason: "past_date" });
  });

  test("日期不合法被拒绝", () => {
    expect(
      createTask({ id: "new1", title: "买牛奶", date: "2026-02-30" }, ctx()),
    ).toEqual({ ok: false, reason: "invalid_date" });
  });

  test("那天已满 8 条被拦下，别的日子不受影响", () => {
    const full = ctx({ items: dayWith(8, TODAY) });

    expect(
      createTask({ id: "new1", title: "买牛奶", date: TODAY }, full),
    ).toEqual({ ok: false, reason: "day_full" });
    expect(
      createTask({ id: "new1", title: "买牛奶", date: TOMORROW }, full).ok,
    ).toBe(true);
  });

  test("凌晨 3 点新建：今天还是前一天，操作记录的所属日期也是前一天", () => {
    const lateNight = ctx({ now: new Date(2026, 10, 11, 3, 0) });

    const result = createTask(
      { id: "new1", title: "买牛奶", date: TODAY },
      lateNight,
    );

    expect(result.ok && result.events[0]?.logical_date).toBe(TODAY);
  });
});

describe("scheduleItem：从池子排进日程", () => {
  const pooled = task({
    id: "pool1",
    pool: "want",
    state: "pooled",
    planned_date: "",
    original_date: "",
  });

  test("状态变已排期，填上计划日期和原定日期，带上读到的版本号，记一条排期", () => {
    const result = scheduleItem(pooled, { date: TOMORROW }, ctx());

    expect(result).toEqual({
      ok: true,
      creates: [],
      updates: [
        {
          id: "pool1",
          version: 3,
          changes: {
            state: "scheduled",
            planned_date: TOMORROW,
            original_date: TOMORROW,
            reschedule_count: 0,
            defer_streak: 0,
          },
        },
      ],
      events: [
        {
          item: "pool1",
          action: "schedule",
          at: NOON.toISOString(),
          logical_date: TODAY,
          to_date: TOMORROW,
        },
      ],
    });
  });

  test("放回过的条目再排期：改期次数和连续顺延次数重新算", () => {
    const returned = { ...pooled, reschedule_count: 2, defer_streak: 1 };

    const result = scheduleItem(returned, { date: TODAY }, ctx());

    expect(result.ok && result.updates[0]?.changes).toMatchObject({
      reschedule_count: 0,
      defer_streak: 0,
    });
  });

  test("已经在日程里的不能再排期", () => {
    expect(scheduleItem(task(), { date: TOMORROW }, ctx())).toEqual({
      ok: false,
      reason: "wrong_state",
    });
  });

  test("不能排到过去；那天已满被拦下", () => {
    expect(scheduleItem(pooled, { date: YESTERDAY }, ctx())).toEqual({
      ok: false,
      reason: "past_date",
    });
    expect(
      scheduleItem(pooled, { date: TODAY }, ctx({ items: dayWith(8, TODAY) })),
    ).toEqual({ ok: false, reason: "day_full" });
  });
});

describe("moveKind：挪动算调整计划还是改期", () => {
  test("原定日期还没到是调整计划", () => {
    expect(moveKind({ original_date: TOMORROW }, TODAY)).toBe("adjust");
  });

  test("到了原定日期当天，或者过了，都是改期", () => {
    expect(moveKind({ original_date: TODAY }, TODAY)).toBe("reschedule");
    expect(moveKind({ original_date: YESTERDAY }, TODAY)).toBe("reschedule");
  });
});

describe("moveTask：挪日期", () => {
  test("到期前挪：原定日期跟着变，不要标签，记一条调整计划", () => {
    const future = task({ planned_date: TOMORROW, original_date: TOMORROW });

    const result = moveTask(future, { date: "2026-11-15" }, ctx());

    expect(result).toEqual({
      ok: true,
      creates: [],
      updates: [
        {
          id: "task1",
          version: 3,
          changes: {
            planned_date: "2026-11-15",
            original_date: "2026-11-15",
          },
        },
      ],
      events: [
        {
          item: "task1",
          action: "adjust",
          at: NOON.toISOString(),
          logical_date: TODAY,
          from_date: TOMORROW,
          to_date: "2026-11-15",
        },
      ],
    });
  });

  test("到期前可以往前挪到今天", () => {
    const future = task({ planned_date: TOMORROW, original_date: TOMORROW });

    const result = moveTask(future, { date: TODAY }, ctx());

    expect(result.ok && result.updates[0]?.changes).toMatchObject({
      planned_date: TODAY,
      original_date: TODAY,
    });
  });

  test("到期当天挪：改期，原定日期不变，改期次数 +1，连续顺延清零，带标签", () => {
    const due = task({ reschedule_count: 1, defer_streak: 2 });

    const result = moveTask(due, { date: TOMORROW, tag: "tag1" }, ctx());

    expect(result).toEqual({
      ok: true,
      creates: [],
      updates: [
        {
          id: "task1",
          version: 3,
          changes: {
            planned_date: TOMORROW,
            reschedule_count: 2,
            defer_streak: 0,
          },
        },
      ],
      events: [
        {
          item: "task1",
          action: "reschedule",
          at: NOON.toISOString(),
          logical_date: TODAY,
          from_date: TODAY,
          to_date: TOMORROW,
          tag: "tag1",
        },
      ],
    });
  });

  test("过期没处理的任务挪到今天也是改期", () => {
    const overdue = task({ planned_date: YESTERDAY, original_date: YESTERDAY });

    const result = moveTask(overdue, { date: TODAY, tag: "tag1" }, ctx());

    expect(result.ok && result.events[0]?.action).toBe("reschedule");
  });

  test("改期过的任务：计划日期在未来，但原定日期已过，再挪还是改期", () => {
    const rescheduled = task({
      planned_date: "2026-11-15",
      original_date: "2026-11-03",
      reschedule_count: 1,
    });

    const result = moveTask(
      rescheduled,
      { date: "2026-11-20", tag: "tag1" },
      ctx(),
    );

    expect(result.ok && result.updates[0]?.changes.reschedule_count).toBe(2);
  });

  test("改期不选标签被拒绝", () => {
    expect(moveTask(task(), { date: TOMORROW }, ctx())).toEqual({
      ok: false,
      reason: "tag_required",
    });
  });

  test("挪到原来那天、挪到过去、挪到已满的那天，都被拒绝", () => {
    expect(moveTask(task(), { date: TODAY, tag: "tag1" }, ctx())).toEqual({
      ok: false,
      reason: "same_date",
    });
    expect(moveTask(task(), { date: YESTERDAY, tag: "tag1" }, ctx())).toEqual({
      ok: false,
      reason: "past_date",
    });
    expect(
      moveTask(
        task(),
        { date: TOMORROW, tag: "tag1" },
        ctx({ items: dayWith(8, TOMORROW) }),
      ),
    ).toEqual({ ok: false, reason: "day_full" });
  });

  test("不在日程里的条目不能挪", () => {
    expect(
      moveTask(task({ state: "done" }), { date: TOMORROW, tag: "tag1" }, ctx()),
    ).toEqual({ ok: false, reason: "wrong_state" });
  });
});

describe("completeTask / uncompleteTask：完成和取消完成", () => {
  test("完成：状态变已完成，记下完成那天，带上读到的版本号，记一条完成，不要标签", () => {
    expect(completeTask(task(), ctx())).toEqual({
      ok: true,
      creates: [],
      updates: [
        {
          id: "task1",
          version: 3,
          changes: { state: "done", done_date: TODAY },
        },
      ],
      events: [
        {
          item: "task1",
          action: "complete",
          at: NOON.toISOString(),
          logical_date: TODAY,
        },
      ],
    });
  });

  test("完成日期按日界线算：凌晨 3 点完成的算前一天", () => {
    const result = completeTask(
      task({ planned_date: YESTERDAY, original_date: YESTERDAY }),
      ctx({ now: new Date(2026, 10, 11, 3, 0) }),
    );

    expect(result.ok && result.updates[0]?.changes.done_date).toBe(TODAY);
  });

  test("已经完成或放弃的不能再完成", () => {
    for (const state of ["done", "abandoned", "pooled"] as const) {
      expect(completeTask(task({ state }), ctx())).toEqual({
        ok: false,
        reason: "wrong_state",
      });
    }
  });

  test("取消完成：回到已排期，计划日期不动，清掉完成日期，记一条取消完成", () => {
    const done = task({ state: "done", done_date: TODAY });

    expect(uncompleteTask(done, ctx())).toEqual({
      ok: true,
      creates: [],
      updates: [
        {
          id: "task1",
          version: 3,
          changes: { state: "scheduled", done_date: "" },
        },
      ],
      events: [
        {
          item: "task1",
          action: "uncomplete",
          at: NOON.toISOString(),
          logical_date: TODAY,
        },
      ],
    });
  });

  test("取消完成是纠错：那天已满也不拦", () => {
    const done = task({ state: "done" });
    const full = ctx({ items: dayWith(8, TODAY) });

    expect(uncompleteTask(done, full).ok).toBe(true);
  });

  test("没完成的不能取消完成", () => {
    expect(uncompleteTask(task(), ctx())).toEqual({
      ok: false,
      reason: "wrong_state",
    });
  });
});

describe("abandonTask：放弃", () => {
  test("状态变已放弃，计划日期不动，记一条放弃，带标签和原来排的日期", () => {
    const overdue = task({ planned_date: YESTERDAY, original_date: YESTERDAY });

    expect(abandonTask(overdue, { tag: "tag1" }, ctx())).toEqual({
      ok: true,
      creates: [],
      updates: [{ id: "task1", version: 3, changes: { state: "abandoned" } }],
      events: [
        {
          item: "task1",
          action: "abandon",
          at: NOON.toISOString(),
          logical_date: TODAY,
          from_date: YESTERDAY,
          tag: "tag1",
        },
      ],
    });
  });

  test("要选标签", () => {
    expect(abandonTask(task(), {}, ctx())).toEqual({
      ok: false,
      reason: "tag_required",
    });
  });

  test("只能放弃日程里还没处理的任务", () => {
    for (const state of ["done", "abandoned", "pooled"] as const) {
      expect(abandonTask(task({ state }), { tag: "tag1" }, ctx())).toEqual({
        ok: false,
        reason: "wrong_state",
      });
    }
  });
});
