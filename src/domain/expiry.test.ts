import { describe, expect, test } from "vitest";

import {
  archiveIdea,
  expiredQueue,
  isExpired,
  pooledDate,
  pooledDays,
  renewBlocker,
  renewItem,
  type RenewContext,
} from "./expiry";
import { POOLS, type Item, type Pool } from "./types";

// 下面的“今天”都是 2026-11-20（本机时间中午 12 点，日界线 04:00）
const NOON = new Date(2026, 10, 20, 12, 0);
const TODAY = "2026-11-20";

/** 按本机时间写入池时间（月份从 1 起），存成 UTC 时间点，和测试机的时区无关。 */
const pooledAt = (month: number, day: number, hour = 12) =>
  new Date(2026, month - 1, day, hour).toISOString();

const expiry = Object.fromEntries(POOLS.map((pool) => [pool, 14])) as Record<
  Pool,
  number
>;

const ctx = (
  overrides: Partial<RenewContext["settings"]> = {},
): RenewContext => ({
  now: NOON,
  settings: {
    day_boundary: "04:00",
    pool_expiry_days: { ...expiry, ponder: 30 },
    renew_limit: null,
    ...overrides,
  },
});

/** 池子里的一条，默认 11/1 入池、在待安排池（过期 14 天），到今天已经过期。 */
const pooled = (overrides: Partial<Item> = {}): Item => ({
  id: "item1",
  pool: "unscheduled",
  state: "pooled",
  title: "整理照片",
  note: "",
  url: "",
  platform: "",
  pooled_at: pooledAt(11, 1),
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
  version: 4,
  ...overrides,
});

describe("已放天数", () => {
  test("今天减入池那天；今天入池的是 0", () => {
    expect(pooledDays(pooled(), TODAY, "04:00")).toBe(19);
    expect(
      pooledDays(pooled({ pooled_at: pooledAt(11, 20) }), TODAY, "04:00"),
    ).toBe(0);
  });

  test("入池那天按日界线算：凌晨 3 点入池的算前一天", () => {
    const item = pooled({ pooled_at: pooledAt(11, 10, 3) });
    expect(pooledDate(item, "04:00")).toBe("2026-11-09");
    expect(pooledDays(item, TODAY, "04:00")).toBe(11);
  });

  test("服务器返回的入池时间中间是空格，照样读得出", () => {
    const item = pooled({ pooled_at: "2026-11-01 12:00:00.000Z" });
    expect(pooledDays(item, TODAY, "04:00")).toBeGreaterThanOrEqual(18);
  });
});

describe("过期", () => {
  const settings = ctx().settings;

  test("从入池那天起超过该池的过期天数才算过期：14 天的池子，11/1 入池，11/15 还没过期，11/16 过期", () => {
    const item = pooled();
    expect(isExpired(item, "2026-11-15", settings)).toBe(false);
    expect(isExpired(item, "2026-11-16", settings)).toBe(true);
  });

  test("按各池自己的天数：待思考 30 天，放了 19 天还没过期", () => {
    expect(isExpired(pooled({ pool: "ponder" }), TODAY, settings)).toBe(false);
  });

  test("续过期的从续期那天起算，入池日期不变", () => {
    const renewed = pooled({ renew_count: 1, renewed_date: "2026-11-15" });
    expect(isExpired(renewed, "2026-11-29", settings)).toBe(false);
    expect(isExpired(renewed, "2026-11-30", settings)).toBe(true);
    expect(pooledDays(renewed, TODAY, "04:00")).toBe(19);
  });

  test("放了很久才第一次续期的，续完不会马上又过期", () => {
    const old = pooled({ pooled_at: pooledAt(9, 1) });
    const result = renewItem(old, { tags: ["tag1"] }, ctx());
    expect(result.ok).toBe(true);
    const renewed = {
      ...old,
      ...(result.ok ? result.updates[0]?.changes : {}),
    };
    expect(isExpired(renewed, TODAY, settings)).toBe(false);
  });

  test("只有还在池子里的才会过期：排进日程的、处理掉的、归档的都不算", () => {
    for (const state of [
      "scheduled",
      "done",
      "abandoned",
      "archived",
    ] as const) {
      expect(isExpired(pooled({ state }), TODAY, settings)).toBe(false);
    }
  });

  test("收尾第 2 步的队列：只有过期的，按池子的顺序，同一个池子里先进来的在前", () => {
    const items = [
      pooled({ id: "fresh", pooled_at: pooledAt(11, 18) }),
      pooled({ id: "later", pooled_at: pooledAt(11, 3) }),
      pooled({ id: "earlier", pooled_at: pooledAt(11, 2) }),
      pooled({ id: "idea", pool: "idea", pooled_at: pooledAt(11, 4) }),
      pooled({ id: "ponder", pool: "ponder" }),
      pooled({ id: "done", state: "done" }),
    ];
    expect(expiredQueue(items, TODAY, settings).map((item) => item.id)).toEqual(
      ["idea", "earlier", "later"],
    );
  });
});

describe("续期", () => {
  test("续期次数 +1，记下续期那天；入池时间不动；记一条续期，带标签", () => {
    expect(
      renewItem(
        pooled({ renew_count: 1, renewed_date: "2026-11-02" }),
        { tags: ["tag1"] },
        ctx(),
      ),
    ).toEqual({
      ok: true,
      creates: [],
      updates: [
        {
          id: "item1",
          version: 4,
          changes: { renew_count: 2, renewed_date: TODAY },
        },
      ],
      events: [
        {
          item: "item1",
          action: "renew",
          at: NOON.toISOString(),
          logical_date: TODAY,
          tags: ["tag1"],
        },
      ],
    });
  });

  test("要交代原因", () => {
    expect(renewItem(pooled(), {}, ctx())).toEqual({
      ok: false,
      reason: "reason_required",
    });
  });

  test("还没过期的不能续", () => {
    const fresh = pooled({ pooled_at: pooledAt(11, 18) });
    expect(renewBlocker(fresh, ctx())).toBe("not_expired");
    expect(renewItem(fresh, { tags: ["tag1"] }, ctx())).toEqual({
      ok: false,
      reason: "not_expired",
    });
  });

  test("默认不限续期次数；开了上限，到了上限就不能再续", () => {
    const item = pooled({ renew_count: 3, renewed_date: "2026-11-01" });
    expect(renewBlocker(item, ctx())).toBeNull();
    expect(renewBlocker(item, ctx({ renew_limit: 4 }))).toBeNull();
    expect(renewBlocker(item, ctx({ renew_limit: 3 }))).toBe("renew_limit");
    expect(
      renewItem(item, { tags: ["tag1"] }, ctx({ renew_limit: 3 })),
    ).toEqual({
      ok: false,
      reason: "renew_limit",
    });
  });

  test("只有池子里的能续", () => {
    const task = pooled({ state: "scheduled", planned_date: TODAY });
    expect(renewItem(task, { tags: ["tag1"] }, ctx())).toEqual({
      ok: false,
      reason: "wrong_state",
    });
  });
});

describe("归档", () => {
  const idea = pooled({ pool: "idea" });

  test("灵感归档：状态改成已归档，记一条归档，写上原池和标签", () => {
    expect(archiveIdea(idea, { tags: ["tag1"] }, ctx())).toEqual({
      ok: true,
      creates: [],
      updates: [{ id: "item1", version: 4, changes: { state: "archived" } }],
      events: [
        {
          item: "item1",
          action: "archive",
          at: NOON.toISOString(),
          logical_date: TODAY,
          from_pool: "idea",
          tags: ["tag1"],
        },
      ],
    });
  });

  test("要交代原因；只有灵感能归档；已经处理过的不能再归档", () => {
    expect(archiveIdea(idea, {}, ctx())).toEqual({
      ok: false,
      reason: "reason_required",
    });
    expect(archiveIdea(pooled(), { tags: ["tag1"] }, ctx())).toEqual({
      ok: false,
      reason: "not_idea",
    });
    expect(
      archiveIdea({ ...idea, state: "archived" }, { tags: ["tag1"] }, ctx()),
    ).toEqual({ ok: false, reason: "wrong_state" });
  });
});
