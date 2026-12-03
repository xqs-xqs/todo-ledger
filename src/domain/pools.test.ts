import { describe, expect, test } from "vitest";

import {
  addToPool,
  countInPool,
  editItem,
  evictItem,
  oldestInPool,
  poolList,
  poolShortfall,
  POOL_FIELDS,
  returnToPool,
  type Eviction,
} from "./pools";
import { scheduleItem } from "./schedule";
import { isPool, POOLS, type Item, type Pool, type PoolContext } from "./types";

// 下面的“今天”都是 2026-11-10（本机时间中午 12 点，日界线 04:00）
const NOON = new Date(2026, 10, 10, 12, 0);
const TODAY = "2026-11-10";

const limits = Object.fromEntries(POOLS.map((pool) => [pool, 20])) as Record<
  Pool,
  number
>;

const ctx = (
  items: Item[] = [],
  poolLimits: Partial<Record<Pool, number>> = {},
): PoolContext => ({
  now: NOON,
  settings: {
    day_boundary: "04:00",
    pool_limits: { ...limits, ...poolLimits },
  },
  items,
});

/** 池子里的一条，默认在待安排池。 */
const pooled = (overrides: Partial<Item> = {}): Item => ({
  id: "item1",
  pool: "unscheduled",
  state: "pooled",
  title: "整理照片",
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

/** 某个池子里已经有 count 条（别的条目，id 和 item1 不同），入池时间一天比一天晚。 */
const poolWith = (count: number, pool: Pool = "unscheduled") =>
  Array.from({ length: count }, (_, index) =>
    pooled({
      id: `${pool}-${index}`,
      pool,
      pooled_at: `2026-10-${String(index + 1).padStart(2, "0")} 09:00:00.000Z`,
    }),
  );

describe("各池的字段", () => {
  test("除灵感外每个池子都有链接（v0.5 1.4），除待看回答外都能粘分享文字", () => {
    for (const pool of POOLS) {
      expect(POOL_FIELDS[pool].url).toBe(pool !== "idea");
      expect(POOL_FIELDS[pool].share).toBe(
        pool !== "idea" && pool !== "answer",
      );
    }
  });

  test("只有待看回答能选来源", () => {
    expect(POOLS.filter((pool) => POOL_FIELDS[pool].source)).toEqual([
      "answer",
    ]);
  });
});

describe("名额", () => {
  test("只数还在这个池子里的条目：排进日程的、处理掉的、别的池子的都不算", () => {
    const items = [
      pooled({ id: "a" }),
      pooled({ id: "b" }),
      pooled({ id: "scheduled", state: "scheduled", planned_date: TODAY }),
      pooled({ id: "done", state: "done" }),
      pooled({ id: "abandoned", state: "abandoned" }),
      pooled({ id: "archived", state: "archived" }),
      pooled({ id: "other", pool: "idea" }),
    ];

    expect(countInPool(items, "unscheduled")).toBe(2);
    expect(countInPool(items, "idea")).toBe(1);
  });

  test("要先腾出几条：有空位是 0，正好满是 1，调低上限后超出的要腾到上限以下", () => {
    expect(poolShortfall(poolWith(19), "unscheduled", 20)).toBe(0);
    expect(poolShortfall(poolWith(20), "unscheduled", 20)).toBe(1);
    expect(poolShortfall(poolWith(22), "unscheduled", 20)).toBe(3);
  });

  test("要进来的条目自己不算", () => {
    const items = [...poolWith(19), pooled({ id: "self" })];
    expect(poolShortfall(items, "unscheduled", 20, "self")).toBe(0);
  });
});

describe("列表", () => {
  const items = [
    pooled({ id: "mid", pooled_at: "2026-11-05 09:00:00.000Z" }),
    pooled({ id: "new", pooled_at: "2026-11-09 09:00:00.000Z" }),
    pooled({ id: "old", pooled_at: "2026-10-01 09:00:00.000Z" }),
    pooled({ id: "elsewhere", pool: "idea" }),
    pooled({ id: "scheduled", state: "scheduled", planned_date: TODAY }),
  ];
  const ids = (rows: Item[]) => rows.map((row) => row.id);

  test("池子的列表按入池时间排，新的在上", () => {
    expect(ids(poolList(items, "unscheduled"))).toEqual(["new", "mid", "old"]);
  });

  test("池满时列出最旧的几条，条数由调用方给（设置里的 pool_full_list_size）", () => {
    expect(ids(oldestInPool(items, "unscheduled", 2))).toEqual(["old", "mid"]);
  });

  test("本机生成的时间（带 T）和服务器返回的（带空格）放在一起也排得对", () => {
    const mixed = [
      pooled({ id: "server", pooled_at: "2026-11-10 03:00:00.000Z" }),
      pooled({ id: "local", pooled_at: "2026-11-10T04:00:00.000Z" }),
    ];
    expect(ids(poolList(mixed, "unscheduled"))).toEqual(["local", "server"]);
  });
});

describe("addToPool：新建进池子", () => {
  test("状态池中、记下入池时间，没有日期；记一条新建，写上进了哪个池子", () => {
    const result = addToPool(
      {
        id: "new1",
        pool: "question",
        title: "  为什么天是蓝的 ",
        note: " 查一下瑞利散射 ",
      },
      ctx(),
    );

    expect(result).toEqual({
      ok: true,
      creates: [
        {
          id: "new1",
          pool: "question",
          state: "pooled",
          title: "为什么天是蓝的",
          note: "查一下瑞利散射",
          url: "",
          platform: "",
          pooled_at: NOON.toISOString(),
          planned_date: "",
          original_date: "",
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
          to_pool: "question",
        },
      ],
    });
  });

  test("链接补上协议；不像网址的被拒绝", () => {
    const withUrl = addToPool(
      { id: "new1", pool: "answer", title: "AI 的回答", url: "example.com/a" },
      ctx(),
    );
    expect(withUrl.ok && withUrl.creates[0]?.url).toBe("https://example.com/a");

    expect(
      addToPool(
        { id: "new1", pool: "answer", title: "AI 的回答", url: "不是网址" },
        ctx(),
      ),
    ).toEqual({ ok: false, reason: "invalid_url" });
  });

  test("待看回答自己选的来源存进 platform；不选是空的", () => {
    const claude = addToPool(
      { id: "new1", pool: "answer", title: "数据库选型", source: "claude" },
      ctx(),
    );
    expect(claude.ok && claude.creates[0]?.platform).toBe("claude");
    const none = addToPool(
      { id: "new2", pool: "video", title: "看个视频", url: "b23.tv/x" },
      ctx(),
    );
    // 认出来的平台不存，图标按链接现算（links.ts 的 sourceOf）
    expect(none.ok && none.creates[0]?.platform).toBe("");
  });

  test("标题为空被拒绝", () => {
    expect(
      addToPool({ id: "new1", pool: "idea", title: " \n " }, ctx()),
    ).toEqual({ ok: false, reason: "empty_title" });
  });

  test("池子满了被拒绝；别的池子不受影响", () => {
    const full = ctx(poolWith(2), { unscheduled: 2 });

    expect(
      addToPool({ id: "new1", pool: "unscheduled", title: "新的" }, full),
    ).toEqual({ ok: false, reason: "pool_full" });
    expect(
      addToPool({ id: "new1", pool: "idea", title: "新的" }, full).ok,
    ).toBe(true);
  });

  test("池满时一进一出：先完成最旧的一条、再进新的，一次提交", () => {
    const items = poolWith(2);
    const oldest = items[0]!;

    const result = addToPool(
      { id: "new1", pool: "unscheduled", title: "新的" },
      ctx(items, { unscheduled: 2 }),
      { item: oldest, action: "complete" },
    );

    expect(result.ok && result.updates).toEqual([
      {
        id: oldest.id,
        version: 2,
        changes: { state: "done", done_date: TODAY },
      },
    ]);
    expect(result.ok && result.creates.map((item) => item.id)).toEqual([
      "new1",
    ]);
    expect(
      result.ok && result.events.map((event) => [event.item, event.action]),
    ).toEqual([
      [oldest.id, "complete"],
      ["new1", "create"],
    ]);
  });

  test("一进一出时放弃旧的要标签，记录带上标签", () => {
    const items = poolWith(2);
    const add = (evict: Eviction) =>
      addToPool(
        { id: "new1", pool: "unscheduled", title: "新的" },
        ctx(items, { unscheduled: 2 }),
        evict,
      );

    expect(add({ item: items[1]!, action: "abandon" })).toEqual({
      ok: false,
      reason: "reason_required",
    });
    const result = add({ item: items[1]!, action: "abandon", tags: ["tag1"] });
    expect(result.ok && result.events[0]).toMatchObject({
      item: items[1]!.id,
      action: "abandon",
      from_pool: "unscheduled",
      tags: ["tag1"],
    });
  });

  test("调低上限后超出不止一条：腾出一条还不够，仍然拒绝", () => {
    const items = poolWith(4);

    expect(
      addToPool(
        { id: "new1", pool: "unscheduled", title: "新的" },
        ctx(items, { unscheduled: 2 }),
        { item: items[0]!, action: "complete" },
      ),
    ).toEqual({ ok: false, reason: "pool_full" });
  });

  test("腾出的那条得是这个池子里的", () => {
    const items = [...poolWith(2), pooled({ id: "idea1", pool: "idea" })];

    expect(
      addToPool(
        { id: "new1", pool: "unscheduled", title: "新的" },
        ctx(items, { unscheduled: 2 }),
        { item: items[2]!, action: "complete" },
      ),
    ).toEqual({ ok: false, reason: "wrong_state" });
  });
});

describe("evictItem：只腾名额", () => {
  test("完成或放弃池子里的一条", () => {
    const item = pooled();
    expect(
      evictItem({ item, action: "complete" }, ctx()).ok &&
        evictItem({ item, action: "abandon", tags: ["tag1"] }, ctx()).ok,
    ).toBe(true);
  });

  test("不在池子里的不行", () => {
    const item = pooled({ state: "scheduled", planned_date: TODAY });
    expect(evictItem({ item, action: "complete" }, ctx())).toEqual({
      ok: false,
      reason: "wrong_state",
    });
  });
});

describe("returnToPool：放回事项池", () => {
  const task = pooled({
    id: "task1",
    pool: "want",
    state: "scheduled",
    planned_date: "2026-11-09",
    original_date: "2026-11-05",
    reschedule_count: 1,
    return_count: 1,
    pooled_at: "2026-10-01 09:00:00.000Z",
    renew_count: 2,
    renewed_date: "2026-10-20",
  });

  test("周期事项的那一期不能放回（没有来的池子）", () => {
    expect(
      returnToPool({ ...task, recurring: "rent1" }, { tags: ["tag1"] }, ctx()),
    ).toEqual({ ok: false, reason: "recurring_item" });
  });

  test("回到它来的池子：清掉计划日期和截止日期，入池时间重新记，曾放回次数 +1，续期清零；记一条放回，带标签", () => {
    expect(returnToPool(task, { tags: ["tag1"] }, ctx())).toEqual({
      ok: true,
      creates: [],
      updates: [
        {
          id: "task1",
          version: 2,
          changes: {
            state: "pooled",
            planned_date: "",
            pooled_at: NOON.toISOString(),
            return_count: 2,
            renew_count: 0,
            renewed_date: "",
            due_date: "",
            rank: 0,
          },
        },
      ],
      events: [
        {
          item: "task1",
          action: "return",
          at: NOON.toISOString(),
          logical_date: TODAY,
          from_date: "2026-11-09",
          to_pool: "want",
          tags: ["tag1"],
        },
      ],
    });
  });

  test("要交代原因；只能放回日程里还没处理的任务", () => {
    expect(returnToPool(task, {}, ctx())).toEqual({
      ok: false,
      reason: "reason_required",
    });
    for (const state of ["pooled", "done", "abandoned"] as const) {
      expect(
        returnToPool({ ...task, state }, { tags: ["tag1"] }, ctx()),
      ).toEqual({
        ok: false,
        reason: "wrong_state",
      });
    }
  });

  test("池子满了：拒绝；放弃池子里最旧的一条就能一进一出", () => {
    const items = poolWith(2, "want");
    const full = ctx(items, { want: 2 });

    expect(returnToPool(task, { tags: ["tag1"] }, full)).toEqual({
      ok: false,
      reason: "pool_full",
    });
    const result = returnToPool(task, { tags: ["tag1"] }, full, {
      item: items[0]!,
      action: "abandon",
      tags: ["tag2"],
    });
    expect(
      result.ok && result.updates.map((update) => update.changes.state),
    ).toEqual(["abandoned", "pooled"]);
  });

  test("放回后再排进日程：原定日期和改期次数重新算，曾放回次数留着", () => {
    const result = returnToPool(task, { tags: ["tag1"] }, ctx());
    if (!result.ok) throw new Error(result.reason);
    const back = { ...task, ...result.updates[0]!.changes, version: 3 };

    const scheduled = scheduleItem(
      back,
      { date: "2026-11-12" },
      {
        now: NOON,
        settings: { day_boundary: "04:00", daily_limit: 8 },
        items: [],
      },
    );

    expect(scheduled.ok && scheduled.updates[0]?.changes).toMatchObject({
      original_date: "2026-11-12",
      reschedule_count: 0,
    });
    expect(back.return_count).toBe(2);
  });
});

describe("editItem：进度（v0.4）", () => {
  test("改目标数和已完成数：只是编辑，不记操作记录", () => {
    const item = pooled({ target_count: 20, done_count: 3 });
    expect(editItem(item, { target_count: 20, done_count: 5 }, ctx())).toEqual({
      ok: true,
      creates: [],
      updates: [{ id: "item1", version: 2, changes: { done_count: 5 } }],
      events: [],
    });
  });

  test("清掉目标数时已完成数一起清掉", () => {
    const item = pooled({ target_count: 20, done_count: 3 });
    const result = editItem(item, { target_count: 0, done_count: 3 }, ctx());
    expect(result.ok && result.updates[0]?.changes).toEqual({
      target_count: 0,
      done_count: 0,
    });
  });

  test("日程里的任务也能改", () => {
    const task = pooled({ state: "scheduled", planned_date: "2026-11-10" });
    const result = editItem(task, { target_count: 12 }, ctx());
    expect(result.ok && result.updates[0]?.changes).toEqual({
      target_count: 12,
    });
  });

  test("不是非负整数的拒绝", () => {
    expect(editItem(pooled(), { target_count: -1 }, ctx())).toEqual({
      ok: false,
      reason: "invalid_progress",
    });
    expect(
      editItem(pooled({ target_count: 5 }), { done_count: 1.5 }, ctx()),
    ).toEqual({ ok: false, reason: "invalid_progress" });
  });

  test("两个数都没变：空的写入", () => {
    const item = pooled({ target_count: 20, done_count: 3 });
    const result = editItem(item, { target_count: 20, done_count: 3 }, ctx());
    expect(result.ok && result.updates).toEqual([]);
  });
});

describe("editItem：编辑和换池", () => {
  test("只改文字：不记操作记录，只提交改了的字段", () => {
    const item = pooled({ note: "旧备注" });

    expect(
      editItem(item, { title: " 整理照片 ", note: "新备注 " }, ctx()),
    ).toEqual({
      ok: true,
      creates: [],
      updates: [{ id: "item1", version: 2, changes: { note: "新备注" } }],
      events: [],
    });
  });

  test("什么都没改：空的写入", () => {
    expect(editItem(pooled(), { title: "整理照片" }, ctx())).toEqual({
      ok: true,
      creates: [],
      updates: [],
      events: [],
    });
  });

  test("标题改成空的、链接不像网址，被拒绝", () => {
    expect(editItem(pooled(), { title: "" }, ctx())).toEqual({
      ok: false,
      reason: "empty_title",
    });
    expect(editItem(pooled(), { url: "不是网址" }, ctx())).toEqual({
      ok: false,
      reason: "invalid_url",
    });
  });

  test("换池：记一条移池，写上原池和新池，不要标签，入池时间不变", () => {
    const result = editItem(
      pooled(),
      { title: "整理旧照片", pool: "want" },
      ctx(),
    );

    expect(result).toEqual({
      ok: true,
      creates: [],
      updates: [
        {
          id: "item1",
          version: 2,
          changes: { title: "整理旧照片", pool: "want", rank: 0 },
        },
      ],
      events: [
        {
          item: "item1",
          action: "move_pool",
          at: NOON.toISOString(),
          logical_date: TODAY,
          from_pool: "unscheduled",
          to_pool: "want",
        },
      ],
    });
  });

  test("目标池满了：拒绝；完成那个池子里的一条就能一进一出", () => {
    const items = [pooled(), ...poolWith(2, "want")];
    const full = ctx(items, { want: 2 });

    expect(editItem(items[0]!, { pool: "want" }, full)).toEqual({
      ok: false,
      reason: "pool_full",
    });
    const result = editItem(items[0]!, { pool: "want" }, full, {
      item: items[1]!,
      action: "complete",
    });
    expect(
      result.ok && result.events.map((event) => [event.item, event.action]),
    ).toEqual([
      [items[1]!.id, "complete"],
      ["item1", "move_pool"],
    ]);
  });

  test("原来的池子满了不影响改文字", () => {
    const items = [pooled(), ...poolWith(5)];
    expect(
      editItem(items[0]!, { title: "改个名" }, ctx(items, { unscheduled: 2 }))
        .ok,
    ).toBe(true);
  });

  test("日程里的任务：能改标题、备注、链接，不记操作记录，日期和池子不动", () => {
    const task = pooled({
      state: "scheduled",
      planned_date: TODAY,
      original_date: TODAY,
      pool: "article",
      url: "https://example.com/a",
    });

    expect(
      editItem(
        task,
        { title: "改个名", note: "备注", url: "example.com/b" },
        ctx(),
      ),
    ).toEqual({
      ok: true,
      creates: [],
      updates: [
        {
          id: "item1",
          version: 2,
          changes: {
            title: "改个名",
            note: "备注",
            url: "https://example.com/b",
          },
        },
      ],
      events: [],
    });
  });

  test("改来源：换一个 AI、或者清掉；没变的不写", () => {
    const answer = pooled({ pool: "answer", platform: "chatgpt" });
    const changed = editItem(answer, { platform: "gemini" }, ctx());
    expect(changed.ok && changed.updates[0]?.changes).toEqual({
      platform: "gemini",
    });
    const cleared = editItem(answer, { platform: "" }, ctx());
    expect(cleared.ok && cleared.updates[0]?.changes).toEqual({
      platform: "",
    });
    expect(editItem(answer, { platform: "chatgpt" }, ctx())).toEqual({
      ok: true,
      creates: [],
      updates: [],
      events: [],
    });
  });

  test("日程里的任务不能换池：它的池子记的是从哪儿来的", () => {
    expect(
      editItem(
        pooled({ state: "scheduled", planned_date: TODAY }),
        { pool: "want" },
        ctx(),
      ),
    ).toEqual({ ok: false, reason: "wrong_state" });
  });

  test("已经处理了的（完成、放弃、拆分）不能编辑", () => {
    for (const state of ["done", "abandoned", "split"] as const) {
      expect(editItem(pooled({ state }), { title: "改个名" }, ctx())).toEqual({
        ok: false,
        reason: "wrong_state",
      });
    }
  });
});

describe("顺序值：进入池子时按入池时间插进那个池子的列表", () => {
  const listed = (id: string, day: number, rank: number) =>
    pooled({
      id,
      pooled_at: `2026-11-0${day} 09:00:00.000Z`,
      rank,
    });

  test("新建进池子：入池时间是现在，排在最上面", () => {
    const items = [listed("a", 5, 1), listed("b", 3, 2)];

    const result = addToPool(
      { id: "new1", pool: "unscheduled", title: "买绿植" },
      ctx(items),
    );

    expect(result.ok && result.creates[0]?.rank).toBe(0);
  });

  test("放回：入池时间重新记，排在最上面", () => {
    const items = [listed("a", 5, 1)];
    const task = pooled({
      id: "task1",
      state: "scheduled",
      planned_date: TODAY,
    });

    const result = returnToPool(task, { tags: ["tag1"] }, ctx(items));

    expect(result.ok && result.updates[0]?.changes.rank).toBe(0);
  });

  test("换池：入池时间不变，插到新池子里第一条比它旧的前面", () => {
    const items = [
      { ...listed("newer", 8, 1), pool: "want" as const },
      { ...listed("older", 2, 2), pool: "want" as const },
    ];
    const item = listed("item1", 4, 9);

    const result = editItem(item, { pool: "want" }, ctx([...items, item]));

    expect(result.ok && result.updates[0]?.changes.rank).toBe(1.5);
  });
});

test("isPool：认得出池子的标识，别的都不算", () => {
  expect(POOLS.every(isPool)).toBe(true);
  expect(isPool("recurring")).toBe(false);
  expect(isPool(null)).toBe(false);
});
