// 查看过去某天：样本都用真实的动作函数（schedule.ts、pools.ts）一步步做出来，
// 操作记录和编辑历史就是应用会写进库里的那些；编辑历史按 pb_hooks/item_edits.js 的规则在这里记。
import { describe, expect, test } from "vitest";

import type { Reason } from "./reason";
import { addToPool, editItem, returnToPool } from "./pools";
import {
  pastDay,
  restoreTracked,
  TRACKED_FIELDS,
  type PastEdit,
  type PastEvent,
  type PastOutcome,
} from "./pastDay";
import {
  abandonTask,
  completeTask,
  createTask,
  deferTask,
  moveTask,
  scheduleItem,
  splitTask,
  uncompleteTask,
} from "./schedule";
import { POOLS, type ActionResult, type Item, type Pool } from "./types";

const BOUNDARY = "04:00";
const LIMITS = Object.fromEntries(POOLS.map((pool) => [pool, 50])) as Record<
  Pool,
  number
>;

/** 本机时间那天的几点（默认中午） */
function time(date: string, hour = 12, minute = 0): Date {
  const [y = 0, m = 1, d = 1] = date.split("-").map(Number);
  return new Date(y, m - 1, d, hour, minute);
}

/**
 * 一个很小的库：把动作的结果写进去（条目、操作记录），条目的那几项被改时按钩子的规则记编辑历史。
 * 和 PocketBase 一样，没填的日期是空字符串，服务器返回的时间中间是空格。
 */
class Ledger {
  items = new Map<string, Item>();
  events: PastEvent[] = [];
  edits: PastEdit[] = [];
  private seq = 0;
  /** 现在几点：每个动作前设好 */
  now = time("2026-11-02");

  at(date: string, hour = 12, minute = 0) {
    this.now = time(date, hour, minute);
    return this;
  }

  private ctx() {
    return {
      now: this.now,
      settings: {
        day_boundary: BOUNDARY,
        daily_limit: 8,
        defer_threshold: 3,
        defer_basis: "delay_days" as const,
        pool_limits: LIMITS,
      },
      items: [...this.items.values()],
    };
  }

  get(id: string): Item {
    const item = this.items.get(id);
    if (!item) throw new Error(`没有 ${id}`);
    return item;
  }

  private write(result: ActionResult) {
    if (!result.ok) throw new Error(`domain 拒绝了：${result.reason}`);
    const stamp = this.now.toISOString().replace("T", " ");
    for (const create of result.creates) {
      this.items.set(create.id, {
        note: "",
        url: "",
        platform: "",
        pooled_at: "",
        renew_count: 0,
        renewed_date: "",
        due_date: "",
        done_date: "",
        target_count: 0,
        done_count: 0,
        reschedule_count: 0,
        return_count: 0,
        defer_streak: 0,
        parent: "",
        recurring: "",
        version: 0,
        ...create,
      });
    }
    for (const update of result.updates) {
      const old = this.get(update.id);
      const next = { ...old, ...update.changes, version: old.version + 1 };
      const before: Record<string, unknown> = {};
      for (const field of TRACKED_FIELDS) {
        if (old[field] !== next[field]) before[field] = old[field];
      }
      if (Object.keys(before).length > 0) {
        this.edits.push({ item: old.id, at: stamp, before });
      }
      this.items.set(update.id, next);
    }
    for (const event of result.events) {
      this.events.push({
        ...event,
        at: stamp,
        from_date: event.from_date ?? "",
        to_date: event.to_date ?? "",
      });
    }
  }

  create(title: string, date: string, extra: { target?: number } = {}) {
    const id = `t${++this.seq}`;
    this.write(createTask({ id, title, date, ...extra }, this.ctx()));
    return id;
  }
  pool(title: string, pool: Pool = "video") {
    const id = `p${++this.seq}`;
    this.write(addToPool({ id, pool, title }, this.ctx()));
    return id;
  }
  schedule(id: string, date: string) {
    this.write(scheduleItem(this.get(id), { date }, this.ctx()));
  }
  move(id: string, date: string) {
    this.write(moveTask(this.get(id), { date, tags: ["tag"] }, this.ctx()));
  }
  complete(id: string) {
    this.write(completeTask(this.get(id), this.ctx()));
  }
  uncomplete(id: string) {
    this.write(uncompleteTask(this.get(id), this.ctx()));
  }
  defer(id: string, reason: Reason = { tags: ["tag"] }) {
    this.write(deferTask(this.get(id), reason, this.ctx()));
  }
  abandon(id: string) {
    this.write(abandonTask(this.get(id), { tags: ["tag"] }, this.ctx()));
  }
  giveBack(id: string) {
    this.write(returnToPool(this.get(id), { tags: ["tag"] }, this.ctx()));
  }
  split(id: string, parts: { title: string; date: string }[]) {
    const withIds = parts.map((part) => ({ ...part, id: `s${++this.seq}` }));
    this.write(
      splitTask(this.get(id), { parts: withIds, tags: ["tag"] }, this.ctx()),
    );
    return withIds.map((part) => part.id);
  }
  edit(id: string, changes: Parameters<typeof editItem>[1]) {
    this.write(editItem(this.get(id), changes, this.ctx()));
  }

  /** 那天的列表（和应用一样：只给和那天有关的条目也行，这里全给，domain 自己挑） */
  day(date: string) {
    return pastDay({
      date,
      items: [...this.items.values()],
      events: this.events,
      edits: this.edits,
      dayBoundary: BOUNDARY,
    });
  }

  /** 那天每条的结果，按列表的顺序：没做完的在前、做完的在后 */
  outcomes(date: string): [string, PastOutcome][] {
    const { pending, done } = this.day(date);
    return [...pending, ...done].map((task) => [task.item.id, task.outcome]);
  }
}

const done: PastOutcome = { kind: "done" };
const pending: PastOutcome = { kind: "pending" };

describe("列哪些、后来怎么样了", () => {
  test("当天做完的打勾；当天收尾顺延的写顺延到哪天，第二天它在第二天的列表上", () => {
    const db = new Ledger().at("2026-11-02", 9);
    const a = db.create("写周报", "2026-11-02");
    const b = db.create("回邮件", "2026-11-02");
    db.at("2026-11-02", 18).complete(a);
    db.at("2026-11-02", 22, 30).defer(b);

    expect(db.outcomes("2026-11-02")).toEqual([
      [b, { kind: "defer", date: "2026-11-03" }],
      [a, done],
    ]);
    expect(db.outcomes("2026-11-03")).toEqual([[b, pending]]);
    expect(db.outcomes("2026-11-01")).toEqual([]);
  });

  test("那天没收尾、第二天补做的：按补做那次写；补做里补勾的算那天做完的", () => {
    const db = new Ledger().at("2026-11-02", 9);
    const deferred = db.create("顺延的", "2026-11-02");
    const ticked = db.create("补勾的", "2026-11-02");
    const dropped = db.create("放弃的", "2026-11-02");
    const moved = db.create("改期的", "2026-11-02");
    // 11/3 早上打开，先补做
    db.at("2026-11-03", 8);
    db.defer(deferred);
    db.complete(ticked);
    db.abandon(dropped);
    db.move(moved, "2026-11-06");

    expect(db.get(ticked).done_date).toBe("2026-11-02");
    expect(db.outcomes("2026-11-02")).toEqual([
      [deferred, { kind: "defer", date: "2026-11-03" }],
      [dropped, { kind: "abandon" }],
      [moved, { kind: "reschedule", date: "2026-11-06" }],
      [ticked, done],
    ]);
    // 补做那天只有顺延到这天的：其余几条是前一天的，补做时就处理掉了
    expect(db.outcomes("2026-11-03")).toEqual([[deferred, pending]]);
  });

  test("几天没打开：过期没处理的不算在中间那几天，补做那天按补做写", () => {
    const db = new Ledger().at("2026-11-02", 9);
    const a = db.create("体检预约", "2026-11-02");
    db.at("2026-11-04", 9).defer(a); // 拖了 2 天，还能顺延

    expect(db.outcomes("2026-11-02")).toEqual([
      [a, { kind: "defer", date: "2026-11-04" }],
    ]);
    expect(db.outcomes("2026-11-03")).toEqual([]);
    expect(db.outcomes("2026-11-04")).toEqual([[a, pending]]);
  });

  test("到现在还没处理的写“还没处理”", () => {
    const db = new Ledger().at("2026-11-02", 9);
    const a = db.create("还挂着", "2026-11-02");
    expect(db.outcomes("2026-11-02")).toEqual([[a, pending]]);
  });

  test("那天里新加进来的：新建、从池子排期、从以后挪进来的；挪进以后的那天不在", () => {
    const db = new Ledger().at("2026-11-01", 9);
    const later = db.create("原来排在 11/5", "2026-11-05");
    const video = db.pool("一个视频");
    const away = db.create("原来排在 11/2", "2026-11-02");
    db.at("2026-11-02", 10);
    const fresh = db.create("当天新建", "2026-11-02");
    db.schedule(video, "2026-11-02");
    db.move(later, "2026-11-02"); // 还没到原定日期：调整计划

    expect(db.events.at(-1)?.action).toBe("adjust");
    const ids = db.outcomes("2026-11-02").map(([id]) => id);
    expect(ids.sort()).toEqual([away, fresh, later, video].sort());
    // 原来排在 11/5、挪进 11/2 的，11/5 那天不在
    expect(db.outcomes("2026-11-05")).toEqual([]);
  });

  test("白天挪走的也列着：改期写“改期到”，周期事项的那一期调整计划写“挪到”", () => {
    const db = new Ledger().at("2026-11-02", 9);
    const a = db.create("改期的", "2026-11-02");
    const period = db.create("交房租", "2026-11-02");
    // 周期事项的那一期：原定日期是到期日（11/6），计划在它之前挪动是调整计划
    db.items.set(period, {
      ...db.get(period),
      recurring: "r1",
      original_date: "2026-11-06",
    });
    db.at("2026-11-02", 15);
    db.move(a, "2026-11-04");
    db.move(period, "2026-11-05");

    expect(db.events.at(-1)?.action).toBe("adjust");
    expect(new Map(db.outcomes("2026-11-02"))).toEqual(
      new Map<string, PastOutcome>([
        [a, { kind: "reschedule", date: "2026-11-04" }],
        [period, { kind: "adjust", date: "2026-11-05" }],
      ]),
    );
  });

  test("挪走又挪回来、当天做完的：以最后的为准，打勾", () => {
    const db = new Ledger().at("2026-11-02", 9);
    const a = db.create("来回挪", "2026-11-02");
    db.move(a, "2026-11-04");
    db.move(a, "2026-11-02");
    db.complete(a);
    expect(db.outcomes("2026-11-02")).toEqual([[a, done]]);
    expect(db.outcomes("2026-11-04")).toEqual([]);
  });

  test("拆分：原任务写“拆分”；排在那天的子任务算那天新加进来的", () => {
    const db = new Ledger().at("2026-11-02", 9);
    const a = db.create("整理照片", "2026-11-02");
    db.at("2026-11-02", 22);
    const [first, second] = db.split(a, [
      { title: "挑出要留的", date: "2026-11-02" },
      { title: "传到网盘", date: "2026-11-03" },
    ]);
    expect(db.outcomes("2026-11-02")).toEqual([
      [a, { kind: "split" }],
      [first!, pending],
    ]);
    expect(db.outcomes("2026-11-03")).toEqual([[second!, pending]]);
  });

  test("放回事项池写“放回事项池”；后来又排进日程的，那天照常在那天", () => {
    const db = new Ledger().at("2026-11-02", 9);
    const a = db.create("学吉他", "2026-11-02");
    db.at("2026-11-02", 22).giveBack(a);
    db.at("2026-11-09", 9).schedule(a, "2026-11-10");
    expect(db.outcomes("2026-11-02")).toEqual([[a, { kind: "return" }]]);
    expect(db.outcomes("2026-11-10")).toEqual([[a, pending]]);
  });

  test("误勾又取消完成、最后顺延的：写顺延", () => {
    const db = new Ledger().at("2026-11-02", 9);
    const a = db.create("误勾的", "2026-11-02");
    db.complete(a);
    db.at("2026-11-02", 13).uncomplete(a);
    db.at("2026-11-02", 22).defer(a);
    expect(db.outcomes("2026-11-02")).toEqual([
      [a, { kind: "defer", date: "2026-11-03" }],
    ]);
  });

  test("提前做完的算做完那天的；又取消完成的不列（回到以后那天）", () => {
    const db = new Ledger().at("2026-11-02", 9);
    const early = db.create("提前做完", "2026-11-05");
    const undone = db.create("提前勾了又取消", "2026-11-05");
    db.complete(early);
    db.complete(undone);
    db.at("2026-11-02", 10).uncomplete(undone);

    expect(db.outcomes("2026-11-02")).toEqual([[early, done]]);
    expect(db.outcomes("2026-11-05")).toEqual([[undone, pending]]);
  });

  test("第二天才取消完成、补做时顺延的：做完的那天写顺延", () => {
    const db = new Ledger().at("2026-11-02", 9);
    const a = db.create("其实没做完", "2026-11-02");
    db.complete(a);
    db.at("2026-11-03", 9).uncomplete(a);
    db.defer(a);
    expect(db.outcomes("2026-11-02")).toEqual([
      [a, { kind: "defer", date: "2026-11-03" }],
    ]);
  });

  test("后来怎么样了带上原因：那次选的标签和写的说明；做完的、调整计划的没有", () => {
    const db = new Ledger().at("2026-11-02", 9);
    const a = db.create("写周报", "2026-11-02");
    const b = db.create("回邮件", "2026-11-02");
    const c = db.create("体检", "2026-11-04");
    db.move(c, "2026-11-06");
    db.complete(b);
    db.at("2026-11-02", 22).defer(a, {
      tags: ["busy", "tired"],
      note: "开会到很晚",
    });
    db.at("2026-11-03", 22).defer(a, { note: "还是没空" });

    const reasons = (date: string) => {
      const { pending, done } = db.day(date);
      return [...pending, ...done].map((task) => [task.item.id, task.reason]);
    };
    expect(reasons("2026-11-02")).toEqual([
      [a, { tags: ["busy", "tired"], note: "开会到很晚" }],
      [b, undefined],
    ]);
    expect(reasons("2026-11-03")).toEqual([
      [a, { tags: [], note: "还是没空" }],
    ]);
  });

  test("池子里的条目不算：新建进池子、在池子里完成、放弃", () => {
    const db = new Ledger().at("2026-11-02", 9);
    const watched = db.pool("看完的");
    const dropped = db.pool("不看了");
    db.complete(watched);
    db.abandon(dropped);
    expect(db.outcomes("2026-11-02")).toEqual([]);
  });

  test("日界线前（凌晨 3 点）做的算前一天", () => {
    const db = new Ledger().at("2026-11-02", 9);
    const a = db.create("熬夜做完", "2026-11-02");
    db.at("2026-11-03", 3).complete(a);
    expect(db.get(a).done_date).toBe("2026-11-02");
    expect(db.outcomes("2026-11-02")).toEqual([[a, done]]);
    expect(db.outcomes("2026-11-03")).toEqual([]);
  });
});

describe("卡片上的样子", () => {
  test("标题、备注、进度是那天结束时的值；那天以后才改的用改之前的", () => {
    const db = new Ledger().at("2026-11-02", 9);
    const a = db.create("投简历", "2026-11-02", { target: 20 });
    db.at("2026-11-02", 20).edit(a, { done_count: 3, note: "- [ ] 改简历" });
    db.at("2026-11-02", 22).defer(a);
    db.at("2026-11-03", 3).edit(a, { title: "投 20 份简历" }); // 日界线前：还算 11/2
    db.at("2026-11-03", 21).edit(a, {
      done_count: 8,
      note: "- [x] 改简历",
    });
    db.at("2026-11-04", 9).edit(a, { target_count: 25 });

    const [on2] = db.day("2026-11-02").pending;
    expect(on2?.item).toMatchObject({
      title: "投 20 份简历",
      note: "- [ ] 改简历",
      target_count: 20,
      done_count: 3,
    });
    const [on3] = db.day("2026-11-03").pending;
    expect(on3?.item).toMatchObject({
      note: "- [x] 改简历",
      target_count: 20,
      done_count: 8,
    });
    // 现在的
    expect(db.get(a)).toMatchObject({ target_count: 25, done_count: 8 });
  });

  test("放回时清空的截止日期：放回之前那天还显示截止日期，放回那天是那天结束时的样子（空的）", () => {
    const db = new Ledger().at("2026-11-02", 9);
    const a = db.create("交报名表", "2026-11-02");
    db.edit(a, { due_date: "2026-11-06" });
    db.at("2026-11-03", 9).defer(a); // 补做：顺延到 11/3
    db.at("2026-11-03", 22).giveBack(a);

    expect(db.get(a).due_date).toBe("");
    expect(db.day("2026-11-02").pending[0]?.item.due_date).toBe("2026-11-06");
    expect(db.day("2026-11-03").pending[0]?.item.due_date).toBe("");
  });

  test("状态和日期是那天的：做完的定格在那天；没做完的计划日期是那天，改期次数是离开前的", () => {
    const db = new Ledger().at("2026-11-02", 9);
    const a = db.create("改了两次期", "2026-11-02");
    db.at("2026-11-03", 9).move(a, "2026-11-04"); // 补做：改期
    db.at("2026-11-05", 9).move(a, "2026-11-06"); // 补做：改期
    db.at("2026-11-06", 20).complete(a);

    expect(db.day("2026-11-02").pending[0]?.item).toMatchObject({
      state: "scheduled",
      planned_date: "2026-11-02",
      original_date: "2026-11-02",
      reschedule_count: 0,
      done_date: "",
    });
    expect(db.day("2026-11-04").pending[0]?.item).toMatchObject({
      planned_date: "2026-11-04",
      reschedule_count: 1,
    });
    expect(db.day("2026-11-06").done[0]?.item).toMatchObject({
      state: "done",
      planned_date: "2026-11-06",
      done_date: "2026-11-06",
      original_date: "2026-11-02",
      reschedule_count: 2,
    });
  });

  test("放回过的：再排进日程后原定日期、改期次数重新算，曾放回次数照算", () => {
    const db = new Ledger().at("2026-11-02", 9);
    const a = db.create("读书", "2026-11-02");
    db.at("2026-11-03", 9).move(a, "2026-11-04");
    db.at("2026-11-04", 22).giveBack(a);
    db.at("2026-11-08", 9).schedule(a, "2026-11-09");

    expect(db.day("2026-11-04").pending[0]?.item).toMatchObject({
      original_date: "2026-11-02",
      reschedule_count: 1,
      return_count: 0,
    });
    expect(db.day("2026-11-09").pending[0]?.item).toMatchObject({
      original_date: "2026-11-09",
      reschedule_count: 0,
      return_count: 1,
    });
  });

  test("拆分出来的子任务：原定日期、改期次数继承自原任务，从现在的值往回推", () => {
    const db = new Ledger().at("2026-11-02", 9);
    const a = db.create("大扫除", "2026-11-02");
    db.at("2026-11-03", 9).move(a, "2026-11-03"); // 补做：改期到今天
    db.at("2026-11-03", 22);
    const [child] = db.split(a, [{ title: "擦窗", date: "2026-11-04" }]);
    db.at("2026-11-04", 22).move(child!, "2026-11-05");

    expect(db.day("2026-11-04").pending[0]?.item).toMatchObject({
      id: child,
      original_date: "2026-11-02",
      reschedule_count: 1,
    });
    expect(db.day("2026-11-05").pending[0]?.item).toMatchObject({
      original_date: "2026-11-02",
      reschedule_count: 2,
    });
  });

  test("还没到期时拆出来的子任务：原定日期是它自己的日期，之后调整计划也推得回去", () => {
    const db = new Ledger().at("2026-11-02", 9);
    const a = db.create("搬家", "2026-11-10");
    const [child] = db.split(a, [{ title: "打包", date: "2026-11-05" }]);
    db.at("2026-11-03", 9).move(child!, "2026-11-06"); // 调整计划

    expect(db.get(child!).original_date).toBe("2026-11-06");
    expect(db.day("2026-11-02").pending).toEqual([]);
    expect(db.day("2026-11-06").pending[0]?.item.original_date).toBe(
      "2026-11-06",
    );
  });

  test("顺序：原定日期早的在前，一样的按新建的先后", () => {
    const db = new Ledger().at("2026-11-01", 9);
    const old = db.create("10/30 就该做的", "2026-11-01");
    db.items.set(old, { ...db.get(old), original_date: "2026-10-30" });
    db.events[0] = { ...db.events[0]!, to_date: "2026-11-01" };
    db.at("2026-11-02", 9);
    const b = db.create("先建的", "2026-11-02");
    const c = db.create("后建的", "2026-11-02");
    db.at("2026-11-01", 22).defer(old);
    expect(db.outcomes("2026-11-02").map(([id]) => id)).toEqual([old, b, c]);
  });
});

describe("restoreTracked", () => {
  const item = {
    title: "现在的标题",
    note: "",
    url: "",
    platform: "" as const,
    due_date: "",
    target_count: 0,
    done_count: 0,
  };

  test("那天以后第一次改它时的旧值；以后没改过的是现在的值", () => {
    const edits: PastEdit[] = [
      {
        item: "a",
        at: "2026-11-05 04:00:00.000Z",
        before: { title: "第二个" },
      },
      {
        item: "a",
        at: "2026-11-03 04:00:00.000Z",
        before: { title: "第一个" },
      },
      { item: "a", at: "2026-11-01 04:00:00.000Z", before: { title: "最早" } },
    ];
    expect(restoreTracked(item, edits, "2026-11-02", BOUNDARY).title).toBe(
      "第一个",
    );
    expect(restoreTracked(item, edits, "2026-11-06", BOUNDARY).title).toBe(
      "现在的标题",
    );
  });

  test("旧值的类型不对说明数据坏了，抛错", () => {
    const edits: PastEdit[] = [
      {
        item: "a",
        at: "2026-11-05 04:00:00.000Z",
        before: { done_count: "3" },
      },
    ];
    expect(() => restoreTracked(item, edits, "2026-11-02", BOUNDARY)).toThrow();
  });
});
