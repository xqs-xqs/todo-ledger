import { describe, expect, test } from "vitest";

import {
  abandonTask,
  completeTask,
  countOnDay,
  createTask,
  deferBlocker,
  deferTarget,
  deferTask,
  isDayFull,
  isPoolCompletion,
  MAX_SPLIT_PARTS,
  moveKind,
  moveTask,
  scheduleItem,
  scheduleRecurring,
  splitDayLoads,
  splitTask,
  uncompleteTask,
  type SplitPart,
} from "./schedule";
import type { ActionContext, DeferContext, Item, Recurring } from "./types";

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
  note: "",
  url: "",
  platform: "",
  pooled_at: "",
  renew_count: 0,
  renewed_date: "",
  planned_date: TODAY,
  original_date: TODAY,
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
  version: 3,
  ...overrides,
});

/** 某天已经排了 count 条（别的任务，id 和 task1 不同）。 */
const dayWith = (count: number, date: string) =>
  Array.from({ length: count }, (_, index) =>
    task({ id: `other-${date}-${index}`, planned_date: date }),
  );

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
          rank: 0,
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

  test("新建时写的备注和目标数（v0.4）：备注去掉首尾空白，已完成数从 0 起", () => {
    const result = createTask(
      {
        id: "new1",
        title: "投简历",
        date: TODAY,
        note: "  - [ ] 改简历\n- [ ] 投三家  ",
        target: 5,
      },
      ctx(),
    );

    expect(result.ok && result.creates[0]).toMatchObject({
      note: "- [ ] 改简历\n- [ ] 投三家",
      target_count: 5,
    });
    expect(result.ok && result.creates[0]).not.toHaveProperty("done_count");
  });

  test("备注空着、目标数 0：和不写一样，不带这两项", () => {
    const result = createTask(
      { id: "new1", title: "投简历", date: TODAY, note: "  ", target: 0 },
      ctx(),
    );

    expect(result.ok && result.creates[0]).not.toHaveProperty("note");
    expect(result.ok && result.creates[0]).not.toHaveProperty("target_count");
  });

  test("新建时带的链接（v0.5 1.4）：规范化后存下，空着的不带", () => {
    const withUrl = createTask(
      { id: "new1", title: "看 README", date: TODAY, url: " github.com/a/b " },
      ctx(),
    );
    expect(withUrl.ok && withUrl.creates[0]?.url).toBe(
      "https://github.com/a/b",
    );

    const empty = createTask(
      { id: "new1", title: "看 README", date: TODAY, url: "  " },
      ctx(),
    );
    expect(empty.ok && empty.creates[0]).not.toHaveProperty("url");
  });

  test("链接不像网址被拒绝", () => {
    expect(
      createTask(
        { id: "new1", title: "看 README", date: TODAY, url: "不是网址" },
        ctx(),
      ),
    ).toEqual({ ok: false, reason: "invalid_url" });
  });

  test("目标数不是非负整数被拒绝", () => {
    for (const target of [-1, 2.5, Number.NaN]) {
      expect(
        createTask({ id: "new1", title: "投简历", date: TODAY, target }, ctx()),
      ).toEqual({ ok: false, reason: "invalid_progress" });
    }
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
            rank: 0,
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
          from_pool: "want",
        },
      ],
    });
  });

  test("放回过的条目再排期：原定日期、改期次数、连续顺延次数重新算，曾放回次数不动", () => {
    const returned = {
      ...pooled,
      original_date: "2026-11-01",
      reschedule_count: 2,
      defer_streak: 1,
      return_count: 1,
    };

    const result = scheduleItem(returned, { date: TODAY }, ctx());

    expect(result.ok && result.updates[0]?.changes).toEqual({
      state: "scheduled",
      planned_date: TODAY,
      original_date: TODAY,
      reschedule_count: 0,
      defer_streak: 0,
      rank: 0,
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
            rank: 0,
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

    const result = moveTask(due, { date: TOMORROW, tags: ["tag1"] }, ctx());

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
            rank: 0,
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
          tags: ["tag1"],
        },
      ],
    });
  });

  test("过期没处理的任务挪到今天也是改期", () => {
    const overdue = task({ planned_date: YESTERDAY, original_date: YESTERDAY });

    const result = moveTask(overdue, { date: TODAY, tags: ["tag1"] }, ctx());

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
      { date: "2026-11-20", tags: ["tag1"] },
      ctx(),
    );

    expect(result.ok && result.updates[0]?.changes.reschedule_count).toBe(2);
  });

  test("改期不选标签被拒绝", () => {
    expect(moveTask(task(), { date: TOMORROW }, ctx())).toEqual({
      ok: false,
      reason: "reason_required",
    });
  });

  test("挪到原来那天、挪到过去、挪到已满的那天，都被拒绝", () => {
    expect(moveTask(task(), { date: TODAY, tags: ["tag1"] }, ctx())).toEqual({
      ok: false,
      reason: "same_date",
    });
    expect(
      moveTask(task(), { date: YESTERDAY, tags: ["tag1"] }, ctx()),
    ).toEqual({
      ok: false,
      reason: "past_date",
    });
    expect(
      moveTask(
        task(),
        { date: TOMORROW, tags: ["tag1"] },
        ctx({ items: dayWith(8, TOMORROW) }),
      ),
    ).toEqual({ ok: false, reason: "day_full" });
  });

  test("不在日程里的条目不能挪", () => {
    expect(
      moveTask(
        task({ state: "done" }),
        { date: TOMORROW, tags: ["tag1"] },
        ctx(),
      ),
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
      task(),
      ctx({ now: new Date(2026, 10, 11, 3, 0) }),
    );

    expect(result.ok && result.updates[0]?.changes.done_date).toBe(TODAY);
  });

  test("补做里补勾过期的任务：完成日期记在计划那天，操作记录的所属日期还是今天", () => {
    const overdue = task({
      planned_date: YESTERDAY,
      original_date: "2026-11-07",
    });

    const result = completeTask(overdue, ctx());

    expect(result.ok && result.updates[0]?.changes.done_date).toBe(YESTERDAY);
    expect(result.ok && result.events[0]?.logical_date).toBe(TODAY);
  });

  test("提前做完以后的任务：完成日期是今天", () => {
    const future = task({ planned_date: TOMORROW, original_date: TOMORROW });

    const result = completeTask(future, ctx());

    expect(result.ok && result.updates[0]?.changes.done_date).toBe(TODAY);
  });

  test("已经完成、放弃、拆分的不能再完成", () => {
    for (const state of ["done", "abandoned", "split"] as const) {
      expect(completeTask(task({ state }), ctx())).toEqual({
        ok: false,
        reason: "wrong_state",
      });
    }
  });

  test("池子里直接完成：完成日期是今天，记录写上离开了哪个池子", () => {
    const pooled = task({
      pool: "ask_ai",
      state: "pooled",
      planned_date: "",
      original_date: "",
    });

    expect(completeTask(pooled, ctx())).toEqual({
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
          from_pool: "ask_ai",
        },
      ],
    });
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

  test("池子里直接完成的取消完成：回到池子，记录写上进了哪个池子", () => {
    const done = task({
      pool: "ask_ai",
      state: "done",
      planned_date: "",
      original_date: "",
      done_date: TODAY,
    });

    expect(uncompleteTask(done, ctx())).toEqual({
      ok: true,
      creates: [],
      updates: [
        {
          id: "task1",
          version: 3,
          changes: { state: "pooled", done_date: "" },
        },
      ],
      events: [
        {
          item: "task1",
          action: "uncomplete",
          at: NOON.toISOString(),
          logical_date: TODAY,
          to_pool: "ask_ai",
        },
      ],
    });
  });

  test("搜索里能取消完成的只有池子里直接完成的", () => {
    const poolDone = task({
      state: "done",
      planned_date: "",
      done_date: TODAY,
    });
    expect(isPoolCompletion(poolDone)).toBe(true);
    // 日程里完成的：今天的在“已完成”里，以前的取消完成会变成过期任务
    expect(isPoolCompletion(task({ state: "done", done_date: TODAY }))).toBe(
      false,
    );
    expect(
      isPoolCompletion(task({ state: "abandoned", planned_date: "" })),
    ).toBe(false);
    expect(isPoolCompletion(task({ state: "pooled", planned_date: "" }))).toBe(
      false,
    );
  });

  test("没完成的不能取消完成", () => {
    for (const state of ["scheduled", "pooled", "abandoned"] as const) {
      expect(uncompleteTask(task({ state }), ctx())).toEqual({
        ok: false,
        reason: "wrong_state",
      });
    }
  });
});

describe("abandonTask：放弃", () => {
  test("状态变已放弃，计划日期不动，记一条放弃，带标签和原来排的日期", () => {
    const overdue = task({ planned_date: YESTERDAY, original_date: YESTERDAY });

    expect(abandonTask(overdue, { tags: ["tag1"] }, ctx())).toEqual({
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
          tags: ["tag1"],
        },
      ],
    });
  });

  test("要交代原因", () => {
    expect(abandonTask(task(), {}, ctx())).toEqual({
      ok: false,
      reason: "reason_required",
    });
  });

  test("池子里的条目也能放弃：没有计划日期，记录写上离开了哪个池子", () => {
    const pooled = task({
      pool: "buy",
      state: "pooled",
      planned_date: "",
      original_date: "",
    });

    expect(abandonTask(pooled, { tags: ["tag1"] }, ctx())).toEqual({
      ok: true,
      creates: [],
      updates: [{ id: "task1", version: 3, changes: { state: "abandoned" } }],
      events: [
        {
          item: "task1",
          action: "abandon",
          at: NOON.toISOString(),
          logical_date: TODAY,
          from_date: "",
          from_pool: "buy",
          tags: ["tag1"],
        },
      ],
    });
  });

  test("只能放弃日程里还没处理的任务和池子里的条目", () => {
    for (const state of ["done", "abandoned", "split"] as const) {
      expect(abandonTask(task({ state }), { tags: ["tag1"] }, ctx())).toEqual({
        ok: false,
        reason: "wrong_state",
      });
    }
  });
});

describe("顺延", () => {
  const deferCtx = (
    overrides: Omit<Partial<DeferContext>, "settings"> & {
      settings?: Partial<DeferContext["settings"]>;
    } = {},
  ): DeferContext => ({
    now: NOON,
    items: [],
    ...overrides,
    settings: {
      day_boundary: "04:00",
      daily_limit: 8,
      defer_threshold: 3,
      defer_basis: "delay_days",
      ...overrides.settings,
    },
  });

  describe("deferTarget：挪到哪天", () => {
    test("今天的挪到明天", () => {
      expect(deferTarget({ planned_date: TODAY }, TODAY)).toBe(TOMORROW);
    });

    test("补做时过期的挪到今天，不管过了几天", () => {
      expect(deferTarget({ planned_date: YESTERDAY }, TODAY)).toBe(TODAY);
      expect(deferTarget({ planned_date: "2026-11-01" }, TODAY)).toBe(TODAY);
    });
  });

  describe("deferTask", () => {
    test("挪到明天，连续顺延次数 +1，原定日期和改期次数不动，记一条顺延带标签", () => {
      const due = task({
        original_date: "2026-11-09",
        reschedule_count: 1,
        defer_streak: 1,
      });

      expect(deferTask(due, { tags: ["tag1"] }, deferCtx())).toEqual({
        ok: true,
        creates: [],
        updates: [
          {
            id: "task1",
            version: 3,
            changes: { planned_date: TOMORROW, defer_streak: 2, rank: 0 },
          },
        ],
        events: [
          {
            item: "task1",
            action: "defer",
            at: NOON.toISOString(),
            logical_date: TODAY,
            from_date: TODAY,
            to_date: TOMORROW,
            tags: ["tag1"],
          },
        ],
      });
    });

    test("补做：过期的挪到今天", () => {
      const overdue = task({
        planned_date: YESTERDAY,
        original_date: YESTERDAY,
      });

      const result = deferTask(overdue, { tags: ["tag1"] }, deferCtx());

      expect(result.ok && result.updates[0]?.changes.planned_date).toBe(TODAY);
      expect(result.ok && result.events[0]).toMatchObject({
        from_date: YESTERDAY,
        to_date: TODAY,
      });
    });

    test("要交代原因：标签和说明都空着不行", () => {
      expect(deferTask(task(), {}, deferCtx())).toEqual({
        ok: false,
        reason: "reason_required",
      });
      expect(deferTask(task(), { tags: [], note: "  " }, deferCtx())).toEqual({
        ok: false,
        reason: "reason_required",
      });
    });

    test("只写说明、不选标签也能顺延（v0.5）", () => {
      const result = deferTask(
        task(),
        { note: " 今天开会到很晚 " },
        deferCtx(),
      );

      expect(result.ok && result.events[0]).toMatchObject({
        action: "defer",
        tags: [],
        note: "今天开会到很晚",
      });
    });

    test("能选几个标签，再写说明；重复的标签只记一次", () => {
      const result = deferTask(
        task(),
        { tags: ["tag1", "tag2", "tag1"], note: "两个原因都有" },
        deferCtx(),
      );

      expect(result.ok && result.events[0]).toMatchObject({
        tags: ["tag1", "tag2"],
        note: "两个原因都有",
      });
    });

    test("被拦下的原因先于标签：不能顺延就不用选标签", () => {
      const stale = task({ original_date: "2026-11-07" });

      expect(deferTask(stale, {}, deferCtx())).toEqual({
        ok: false,
        reason: "defer_limit",
      });
    });
  });

  describe("deferBlocker：能不能顺延", () => {
    test("按拖延天数：拖了 2 天还能顺延，满 3 天就不能", () => {
      const twoDays = task({ original_date: "2026-11-08" });
      const threeDays = task({ original_date: "2026-11-07" });

      expect(deferBlocker(twoDays, deferCtx())).toBeNull();
      expect(deferBlocker(threeDays, deferCtx())).toBe("defer_limit");
    });

    test("按拖延天数时，拖延天数算到今天：补做时昨晚忘了收尾也照算", () => {
      // 原定 11/7，计划在昨天（11/9），今天补做：拖延天数是 3，不是 2
      const overdue = task({
        planned_date: YESTERDAY,
        original_date: "2026-11-07",
      });

      expect(deferBlocker(overdue, deferCtx())).toBe("defer_limit");
    });

    test("按拖延天数时，改期过的任务到新日期那天往往已经不能顺延", () => {
      const rescheduled = task({
        original_date: "2026-11-03",
        reschedule_count: 1,
      });

      expect(deferBlocker(rescheduled, deferCtx())).toBe("defer_limit");
    });

    test("按连续顺延次数：顺延过 2 次还能，3 次就不能；拖延天数不管", () => {
      const settings = { defer_basis: "defer_streak" as const };
      const twice = task({ original_date: "2026-11-03", defer_streak: 2 });
      const thrice = task({ defer_streak: 3 });

      expect(deferBlocker(twice, deferCtx({ settings }))).toBeNull();
      expect(deferBlocker(thrice, deferCtx({ settings }))).toBe("defer_limit");
    });

    test("阈值从设置来", () => {
      const oneDay = task({ original_date: YESTERDAY });

      expect(
        deferBlocker(oneDay, deferCtx({ settings: { defer_threshold: 1 } })),
      ).toBe("defer_limit");
      expect(
        deferBlocker(oneDay, deferCtx({ settings: { defer_threshold: 5 } })),
      ).toBeNull();
    });

    test("明天已满不能顺延；补做时看的是今天满没满", () => {
      expect(
        deferBlocker(task(), deferCtx({ items: dayWith(8, TOMORROW) })),
      ).toBe("day_full");
      const overdue = task({
        planned_date: YESTERDAY,
        original_date: YESTERDAY,
      });
      expect(
        deferBlocker(overdue, deferCtx({ items: dayWith(8, TOMORROW) })),
      ).toBeNull();
      expect(
        deferBlocker(overdue, deferCtx({ items: dayWith(8, TODAY) })),
      ).toBe("day_full");
    });

    test("还没到计划日期的不能顺延；不在日程里的也不能", () => {
      const future = task({ planned_date: TOMORROW, original_date: TOMORROW });

      expect(deferBlocker(future, deferCtx())).toBe("not_due");
      expect(deferBlocker(task({ state: "done" }), deferCtx())).toBe(
        "wrong_state",
      );
    });
  });
});

describe("拆分", () => {
  const part = (id: string, title: string, date: string): SplitPart => ({
    id,
    title,
    date,
  });

  test("原任务关闭为已拆分；子任务继承池子、原定日期、改期次数、连续顺延次数，指向原任务", () => {
    const due = task({
      pool: "unscheduled",
      original_date: "2026-11-07",
      reschedule_count: 1,
      defer_streak: 2,
    });

    const result = splitTask(
      due,
      {
        parts: [
          part("child1", " 列提纲 ", TODAY),
          part("child2", "写正文", "2026-11-12"),
        ],
        tags: ["tag1"],
      },
      ctx(),
    );

    expect(result).toEqual({
      ok: true,
      creates: [
        {
          id: "child1",
          pool: "unscheduled",
          state: "scheduled",
          title: "列提纲",
          planned_date: TODAY,
          original_date: "2026-11-07",
          rank: 0,
          reschedule_count: 1,
          defer_streak: 2,
          parent: "task1",
        },
        {
          id: "child2",
          pool: "unscheduled",
          state: "scheduled",
          title: "写正文",
          planned_date: "2026-11-12",
          original_date: "2026-11-07",
          rank: 0,
          reschedule_count: 1,
          defer_streak: 2,
          parent: "task1",
        },
      ],
      updates: [{ id: "task1", version: 3, changes: { state: "split" } }],
      events: [
        {
          item: "task1",
          action: "split",
          at: NOON.toISOString(),
          logical_date: TODAY,
          from_date: TODAY,
          tags: ["tag1"],
        },
        {
          item: "child1",
          action: "create",
          at: NOON.toISOString(),
          logical_date: TODAY,
          to_date: TODAY,
        },
        {
          item: "child2",
          action: "create",
          at: NOON.toISOString(),
          logical_date: TODAY,
          to_date: "2026-11-12",
        },
      ],
    });
  });

  test("还没到期的任务拆分：和调整计划一样，子任务的原定日期是自己的日期", () => {
    const future = task({
      planned_date: "2026-11-15",
      original_date: "2026-11-15",
    });

    const result = splitTask(
      future,
      {
        parts: [
          part("child1", "一", "2026-11-15"),
          part("child2", "二", "2026-11-20"),
        ],
        tags: ["tag1"],
      },
      ctx(),
    );

    expect(
      result.ok && result.creates.map((child) => child.original_date),
    ).toEqual(["2026-11-15", "2026-11-20"]);
  });

  test("可以只拆成一条：换成一个更小的第一步，拖延接着算", () => {
    const result = splitTask(
      task({ original_date: YESTERDAY, planned_date: YESTERDAY }),
      { parts: [part("child1", "先打开文档", TODAY)], tags: ["tag1"] },
      ctx(),
    );

    expect(result.ok && result.creates).toHaveLength(1);
    expect(result.ok && result.creates[0]?.original_date).toBe(YESTERDAY);
  });

  test("标题空着的行不算；一条都没写被拒绝", () => {
    const result = splitTask(
      task(),
      {
        parts: [part("child1", "写正文", TODAY), part("child2", "  ", TODAY)],
        tags: ["tag1"],
      },
      ctx(),
    );
    expect(result.ok && result.creates.map((child) => child.id)).toEqual([
      "child1",
    ]);
    expect(result.ok && result.events).toHaveLength(2);

    expect(
      splitTask(
        task(),
        { parts: [part("child1", " ", TODAY)], tags: ["tag1"] },
        ctx(),
      ),
    ).toEqual({ ok: false, reason: "no_parts" });
  });

  test(`最多拆成 ${MAX_SPLIT_PARTS} 条`, () => {
    const parts = (count: number) =>
      Array.from({ length: count }, (_, index) =>
        part(`child${index}`, `第 ${index} 步`, "2026-11-20"),
      );
    const roomy = ctx({ settings: { day_boundary: "04:00", daily_limit: 50 } });

    expect(
      splitTask(
        task(),
        { parts: parts(MAX_SPLIT_PARTS), tags: ["tag1"] },
        roomy,
      ).ok,
    ).toBe(true);
    expect(
      splitTask(
        task(),
        { parts: parts(MAX_SPLIT_PARTS + 1), tags: ["tag1"] },
        roomy,
      ),
    ).toEqual({ ok: false, reason: "too_many_parts" });
  });

  test("子任务的日期不能早于今天，也要是合法日期", () => {
    expect(
      splitTask(
        task(),
        { parts: [part("child1", "一", YESTERDAY)], tags: ["tag1"] },
        ctx(),
      ),
    ).toEqual({ ok: false, reason: "past_date" });
    expect(
      splitTask(
        task(),
        { parts: [part("child1", "一", "2026-11-31")], tags: ["tag1"] },
        ctx(),
      ),
    ).toEqual({ ok: false, reason: "invalid_date" });
  });

  test("每日上限：原任务的名额让出来，同一天的子任务累加", () => {
    // 今天连原任务一共 8 条：拆成一条放今天正好占回原任务的名额，两条就超了
    const items = [...dayWith(7, TODAY), task()];

    expect(
      splitTask(
        task(),
        { parts: [part("child1", "一", TODAY)], tags: ["tag1"] },
        ctx({ items }),
      ).ok,
    ).toBe(true);
    expect(
      splitTask(
        task(),
        {
          parts: [part("child1", "一", TODAY), part("child2", "二", TODAY)],
          tags: ["tag1"],
        },
        ctx({ items }),
      ),
    ).toEqual({ ok: false, reason: "day_full" });
    expect(
      splitTask(
        task(),
        {
          parts: [part("child1", "一", TODAY), part("child2", "二", TOMORROW)],
          tags: ["tag1"],
        },
        ctx({ items }),
      ).ok,
    ).toBe(true);
  });

  test("splitDayLoads：每行排进去后那天一共几条，空行是 null", () => {
    const items = [...dayWith(3, TODAY), task(), ...dayWith(8, TOMORROW)];

    expect(
      splitDayLoads(
        task(),
        [
          part("a", "一", TODAY),
          part("b", "", TODAY),
          part("c", "三", TODAY),
          part("d", "四", TOMORROW),
        ],
        items,
      ),
    ).toEqual([4, null, 5, 9]);
  });

  test("要交代原因；日期的问题先于原因", () => {
    expect(
      splitTask(task(), { parts: [part("child1", "一", TODAY)] }, ctx()),
    ).toEqual({ ok: false, reason: "reason_required" });
    expect(
      splitTask(task(), { parts: [part("child1", "一", YESTERDAY)] }, ctx()),
    ).toEqual({ ok: false, reason: "past_date" });
  });

  test("只能拆日程里还没处理的任务", () => {
    for (const state of ["done", "abandoned", "pooled", "split"] as const) {
      expect(
        splitTask(
          task({ state }),
          { parts: [part("child1", "一", TODAY)], tags: ["tag1"] },
          ctx(),
        ),
      ).toEqual({ ok: false, reason: "wrong_state" });
    }
  });
});

describe("顺序值：进入某一天时按原定日期插进那天的列表", () => {
  const ranked = (id: string, date: string, rank: number, original = date) =>
    task({ id, planned_date: date, original_date: original, rank });

  test("新建的原定日期就是那天，排在那天最后", () => {
    const items = [ranked("a", TODAY, 1), ranked("b", TODAY, 2)];

    const result = createTask(
      { id: "new1", title: "买牛奶", date: TODAY },
      ctx({ items }),
    );

    expect(result.ok && result.creates[0]?.rank).toBe(3);
  });

  test("顺延到明天的旧任务，排在明天原定日期更晚的任务前面", () => {
    const items = [ranked("later", TOMORROW, 5)];
    const due = task({ original_date: "2026-11-08" });
    const settings = {
      ...ctx().settings,
      defer_threshold: 3,
      defer_basis: "delay_days" as const,
    };

    const result = deferTask(
      due,
      { tags: ["tag1"] },
      { ...ctx({ items }), settings },
    );

    expect(result.ok && result.updates[0]?.changes.rank).toBe(4);
  });

  test("拆到同一天的几条：按原定日期插进去，后一条排在前一条后面", () => {
    const items = [ranked("tomorrow", TOMORROW, 1)];
    const due = task({ original_date: "2026-11-07" });

    const result = splitTask(
      due,
      {
        parts: [
          { id: "child1", title: "列提纲", date: TOMORROW },
          { id: "child2", title: "写正文", date: TOMORROW },
        ],
        tags: ["tag1"],
      },
      ctx({ items: [due, ...items] }),
    );

    expect(result.ok && result.creates.map((child) => child.rank)).toEqual([
      0, 0.5,
    ]);
  });

  test("取消完成回到原来的位置：顺序值不动", () => {
    const done = task({ state: "done", done_date: TODAY, rank: 7 });

    const result = uncompleteTask(done, ctx());

    expect(result.ok && result.updates[0]?.changes).not.toHaveProperty("rank");
  });
});

describe("周期事项的那一期（v0.2）", () => {
  const rent: Recurring = {
    id: "rent1",
    name: "房租",
    rule: { kind: "monthly", day: 13 },
    next_due: "2026-11-13",
    remind_days: [3, 1],
    note: "",
    stopped: false,
    version: 5,
  };
  /** 11/13 到期的那一期，今天（11/10）进了日程 */
  const period = (overrides: Partial<Item> = {}) =>
    task({
      recurring: "rent1",
      planned_date: "2026-11-13",
      original_date: "2026-11-13",
      ...overrides,
    });
  const withRent = (overrides: Partial<ActionContext> = {}) =>
    ctx({ recurring: [rent], ...overrides });

  test("完成：周期事项推到下一期，和完成一起提交", () => {
    const result = completeTask(period(), withRent());

    expect(result.ok && result.updates[0]?.changes).toEqual({
      state: "done",
      done_date: TODAY,
    });
    expect(result.ok && result.recurringUpdates).toEqual([
      { id: "rent1", version: 5, changes: { next_due: "2026-12-13" } },
    ]);
  });

  test("逾期了才完成：完成日期照旧记计划那天，下一期从到期日往后算", () => {
    // 10/13 那一期拖到补做才勾上：下一期是 11/13，不是从今天往后的 12/13
    const overdue = period({
      planned_date: YESTERDAY,
      original_date: "2026-10-13",
    });
    const october = { ...rent, next_due: "2026-10-13" };
    const result = completeTask(overdue, ctx({ recurring: [october] }));

    expect(result.ok && result.updates[0]?.changes.done_date).toBe(YESTERDAY);
    expect(result.ok && result.recurringUpdates?.[0]?.changes.next_due).toBe(
      "2026-11-13",
    );
  });

  test("放弃就是跳过这一期：同样推到下一期", () => {
    const result = abandonTask(period(), { tags: ["tag1"] }, withRent());

    expect(result.ok && result.recurringUpdates).toEqual([
      { id: "rent1", version: 5, changes: { next_due: "2026-12-13" } },
    ]);
  });

  test("取消完成：推回这一期的到期日", () => {
    const advanced = { ...rent, next_due: "2026-12-13", version: 6 };
    const done = period({ state: "done", done_date: TODAY });
    const result = uncompleteTask(done, ctx({ recurring: [advanced] }));

    expect(result.ok && result.updates[0]?.changes.state).toBe("scheduled");
    expect(result.ok && result.recurringUpdates).toEqual([
      { id: "rent1", version: 6, changes: { next_due: "2026-11-13" } },
    ]);
  });

  test("周期事项还没取到时，完成、放弃、取消完成都拒绝，免得这一期推不到下一期", () => {
    expect(completeTask(period(), ctx())).toEqual({
      ok: false,
      reason: "recurring_unknown",
    });
    expect(abandonTask(period(), { tags: ["tag1"] }, ctx())).toEqual({
      ok: false,
      reason: "recurring_unknown",
    });
  });

  test("普通任务的结果里没有周期事项的改动", () => {
    expect(completeTask(task(), withRent())).not.toHaveProperty(
      "recurringUpdates",
    );
  });

  test("到期前挪动是调整计划，只改计划日期，原定日期（到期日）不动", () => {
    const result = moveTask(period(), { date: "2026-11-12" }, withRent());

    expect(result.ok && result.events[0]?.action).toBe("adjust");
    expect(result.ok && result.updates[0]?.changes).toMatchObject({
      planned_date: "2026-11-12",
      original_date: "2026-11-13",
    });
  });

  test("过了到期日按普通任务：改期要交代原因", () => {
    const overdue = period({ planned_date: TODAY, original_date: YESTERDAY });
    expect(moveTask(overdue, { date: TOMORROW }, withRent())).toEqual({
      ok: false,
      reason: "reason_required",
    });
  });

  test("不能拆分", () => {
    const parts = [{ id: "p1", title: "先转一半", date: TODAY }];
    expect(splitTask(period(), { parts, tags: ["tag1"] }, withRent())).toEqual({
      ok: false,
      reason: "recurring_item",
    });
  });
});

describe("scheduleRecurring：周期事项提前安排（v0.5 1.7）", () => {
  /** 交水费：每月 20 号，提前 3 天提醒，所以 11/17 才自动进日程 */
  const water: Recurring = {
    id: "water1",
    name: "交水费",
    rule: { kind: "monthly", day: 20 },
    next_due: "2026-11-20",
    remind_days: [3],
    note: "网上营业厅",
    stopped: false,
    version: 4,
  };
  /** 上下文：日程里的条目要带 recurring（看这一期在不在日程里） */
  const rctx = (items: Item[] = []) => ({ ...ctx(), items });

  test("排进今天：计划日期是今天，原定日期、截止日期还是到期日；记一条新建；周期事项的版本号 +1", () => {
    const result = scheduleRecurring(
      water,
      { id: "inst1", date: TODAY },
      rctx(),
    );

    expect(result).toEqual({
      ok: true,
      creates: [
        {
          id: "inst1",
          pool: "unscheduled",
          state: "scheduled",
          title: "交水费",
          note: "网上营业厅",
          planned_date: TODAY,
          original_date: "2026-11-20",
          rank: 0,
          recurring: "water1",
          due_date: "2026-11-20",
        },
      ],
      updates: [],
      events: [
        {
          item: "inst1",
          action: "create",
          at: NOON.toISOString(),
          logical_date: TODAY,
          to_date: TODAY,
        },
      ],
      recurringUpdates: [{ id: "water1", version: 4, changes: {} }],
    });
  });

  test("能排到到期那天为止；之后的、今天之前的、不合法的日期拒绝", () => {
    expect(
      scheduleRecurring(water, { id: "x", date: "2026-11-20" }, rctx()).ok,
    ).toBe(true);
    expect(
      scheduleRecurring(water, { id: "x", date: "2026-11-21" }, rctx()),
    ).toEqual({ ok: false, reason: "after_due" });
    expect(
      scheduleRecurring(water, { id: "x", date: YESTERDAY }, rctx()),
    ).toEqual({ ok: false, reason: "past_date" });
    expect(
      scheduleRecurring(water, { id: "x", date: "2026-11-31" }, rctx()),
    ).toEqual({ ok: false, reason: "invalid_date" });
  });

  test("受每日上限：那天满了拒绝（自动进日程的不拦，提前安排的拦）", () => {
    expect(
      scheduleRecurring(
        water,
        { id: "x", date: TODAY },
        rctx(dayWith(8, TODAY)),
      ),
    ).toEqual({ ok: false, reason: "day_full" });
    expect(
      scheduleRecurring(
        water,
        { id: "x", date: TOMORROW },
        rctx(dayWith(8, TODAY)),
      ).ok,
    ).toBe(true);
  });

  test("排进那天的列表时按原定日期（到期日）插：排在原定更早的后面", () => {
    const earlier = task({ id: "a", rank: 1 });
    const later = task({ id: "b", rank: 2, original_date: "2026-11-25" });
    const result = scheduleRecurring(
      water,
      { id: "inst1", date: TODAY },
      rctx([earlier, later]),
    );

    expect(result.ok && result.creates[0]?.rank).toBe(1.5);
  });

  test("这一期已经在日程里、停用的拒绝", () => {
    const inSchedule = task({
      id: "inst0",
      recurring: "water1",
      planned_date: "2026-11-20",
      original_date: "2026-11-20",
    });
    expect(
      scheduleRecurring(water, { id: "x", date: TODAY }, rctx([inSchedule])),
    ).toEqual({ ok: false, reason: "recurring_active" });
    expect(
      scheduleRecurring(
        { ...water, stopped: true },
        { id: "x", date: TODAY },
        rctx(),
      ),
    ).toEqual({ ok: false, reason: "wrong_state" });
  });

  test("提前排进来的那一期：完成照常算下一期；到期前挪日期是调整计划", () => {
    const early = task({
      id: "inst1",
      recurring: "water1",
      planned_date: TODAY,
      original_date: "2026-11-20",
      due_date: "2026-11-20",
    });

    const done = completeTask(early, ctx({ recurring: [water] }));
    expect(done.ok && done.recurringUpdates).toEqual([
      { id: "water1", version: 4, changes: { next_due: "2026-12-20" } },
    ]);
    expect(moveKind(early, TODAY)).toBe("adjust");
  });
});
