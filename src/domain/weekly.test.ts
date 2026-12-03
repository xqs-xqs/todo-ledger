import { describe, expect, test } from "vitest";

import { archiveIdea } from "./expiry";
import { addToPool, editItem, returnToPool } from "./pools";
import {
  abandonTask,
  completeTask,
  createTask,
  deferTask,
  moveTask,
  scheduleItem,
  uncompleteTask,
} from "./schedule";
import {
  POOLS,
  type ActionResult,
  type Item,
  type NewEvent,
  type Pool,
  type Tag,
} from "./types";
import {
  firstWeekEnd,
  isReportDay,
  reportFetchRange,
  weekEndOf,
  weeklyReport,
  weekStartOf,
  UNTAGGED,
  type WeekEvent,
  type WeekItem,
} from "./weekly";

// 周报那天是星期日：本周是 11/16（一）到 11/22（日）
const SUNDAY = 0;
const END = "2026-11-22";

const TAGS: Tag[] = [
  { id: "t_busy", name: "没时间" },
  { id: "t_forgot", name: "忘了收尾" },
  { id: "t_needless", name: "不需要了" },
  { id: "t_later", name: "先放放" },
  { id: "t_thought", name: "想过了" },
];

const limits = Object.fromEntries(POOLS.map((pool) => [pool, 20])) as Record<
  Pool,
  number
>;

/**
 * 用真实的动作函数一天天操作，记下它们写的操作记录：和应用里存进 events 表的一样，
 * 只是把没填的字段补成空字符串（服务器返回的样子）。
 */
class Ledger {
  items = new Map<string, Item>();
  events: WeekEvent[] = [];
  #next = 0;

  /** 那天中午（本机时间，日界线 04:00） */
  at(date: string) {
    const [y = 0, m = 1, d = 1] = date.split("-").map(Number);
    return {
      now: new Date(y, m - 1, d, 12, 0),
      settings: {
        day_boundary: "04:00",
        daily_limit: 8,
        defer_threshold: 5,
        defer_basis: "delay_days" as const,
        pool_limits: limits,
        pool_expiry_days: limits,
        renew_limit: null,
      },
      items: [...this.items.values()],
      recurring: [],
    };
  }

  id() {
    return `item${++this.#next}`;
  }

  get(id: string): Item {
    const item = this.items.get(id);
    if (!item) throw new Error(`没有 ${id}`);
    return item;
  }

  apply(result: ActionResult) {
    if (!result.ok) throw new Error(`动作被拒绝：${result.reason}`);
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
      const item = this.get(update.id);
      this.items.set(update.id, {
        ...item,
        ...update.changes,
        version: item.version + 1,
      });
    }
    this.events.push(...result.events.map(toWeekEvent));
  }

  /** 日程里直接新建一条 */
  task(date: string, title: string, planned = date) {
    const id = this.id();
    this.apply(createTask({ id, title, date: planned }, this.at(date)));
    return id;
  }

  /** 新建进池子 */
  pooled(date: string, pool: Pool, title: string) {
    const id = this.id();
    this.apply(addToPool({ id, pool, title }, this.at(date)));
    return id;
  }

  weekItems(): WeekItem[] {
    return [...this.items.values()];
  }
}

function toWeekEvent(event: NewEvent): WeekEvent {
  return {
    item: event.item,
    action: event.action,
    logical_date: event.logical_date,
    from_date: event.from_date ?? "",
    from_pool: event.from_pool ?? "",
    to_pool: event.to_pool ?? "",
    tags: event.tags ?? [],
    note: event.note ?? "",
  };
}

const report = (ledger: Ledger, firstDate: string | null = "2026-11-10") =>
  weeklyReport({
    end: END,
    events: ledger.events,
    items: ledger.weekItems(),
    tags: TAGS,
    firstDate,
  });

/** 一周里的“剩几条”：每天列出标题和原因 */
const leftoverTitles = (ledger: Ledger) =>
  Object.fromEntries(
    report(ledger).days.map((day) => [
      day.date,
      day.leftovers.map((left) => `${left.title}·${left.tagNames.join("、")}`),
    ]),
  );

/**
 * 一周的样本，照着平常用的样子：上周排进来的视频这周一看完；写周报拖了一整周，
 * 中间有一晚忘了收尾、第二天补做；周日没做成的周一补做；还有灵感归档、换池、误勾了又取消的。
 */
function sampleWeek() {
  const ledger = new Ledger();
  // 上周：视频进池子，一条任务顺延一次后做完
  const video = ledger.pooled("2026-11-10", "video", "看 React 19 的视频");
  const ask = ledger.pooled(
    "2026-11-11",
    "question",
    "为什么 useEffect 跑两次",
  );
  const old = ledger.task("2026-11-12", "回邮件");
  ledger.apply(
    deferTask(ledger.get(old), { tags: ["t_busy"] }, ledger.at("2026-11-12")),
  );
  ledger.apply(completeTask(ledger.get(old), ledger.at("2026-11-13")));

  // 周一：视频排进今天、看完；写周报没做，顺延
  ledger.apply(
    scheduleItem(
      ledger.get(video),
      { date: "2026-11-16" },
      ledger.at("2026-11-16"),
    ),
  );
  ledger.apply(completeTask(ledger.get(video), ledger.at("2026-11-16")));
  const weekly = ledger.task("2026-11-16", "写周报");
  ledger.apply(
    deferTask(
      ledger.get(weekly),
      { tags: ["t_busy"] },
      ledger.at("2026-11-16"),
    ),
  );

  // 周二：又顺延；交水费不用交了，放弃
  ledger.apply(
    deferTask(
      ledger.get(weekly),
      { tags: ["t_busy"] },
      ledger.at("2026-11-17"),
    ),
  );
  const water = ledger.task("2026-11-17", "交水费");
  ledger.apply(
    abandonTask(
      ledger.get(water),
      { tags: ["t_needless"] },
      ledger.at("2026-11-17"),
    ),
  );

  // 周三晚上忘了收尾，周四补做（顺延到周四），晚上改期到周六
  ledger.apply(
    deferTask(
      ledger.get(weekly),
      { tags: ["t_forgot"] },
      ledger.at("2026-11-19"),
    ),
  );
  ledger.apply(
    moveTask(
      ledger.get(weekly),
      { date: "2026-11-21", tags: ["t_busy"] },
      ledger.at("2026-11-19"),
    ),
  );

  // 周五：记一条灵感；疑问换到“待问 AI”
  const idea = ledger.pooled("2026-11-20", "idea", "周报可以画成热力图");
  ledger.apply(
    editItem(ledger.get(ask), { pool: "ask_ai" }, ledger.at("2026-11-20")),
  );

  // 周六：写周报放回池子；灵感归档
  ledger.apply(
    returnToPool(
      ledger.get(weekly),
      { tags: ["t_later"] },
      ledger.at("2026-11-21"),
    ),
  );
  ledger.apply(
    archiveIdea(
      ledger.get(idea),
      { tags: ["t_thought"] },
      ledger.at("2026-11-21"),
    ),
  );

  // 周日：误勾了又取消一条；做完一条；还有一条没做成，周一补做时才顺延
  const misclick = ledger.task("2026-11-22", "倒垃圾");
  ledger.apply(completeTask(ledger.get(misclick), ledger.at("2026-11-22")));
  ledger.apply(uncompleteTask(ledger.get(misclick), ledger.at("2026-11-22")));
  const done = ledger.task("2026-11-22", "取快递");
  ledger.apply(completeTask(ledger.get(done), ledger.at("2026-11-22")));
  ledger.apply(
    abandonTask(
      ledger.get(misclick),
      { tags: ["t_needless"] },
      ledger.at("2026-11-22"),
    ),
  );
  const late = ledger.task("2026-11-22", "约体检");
  ledger.apply(
    deferTask(
      ledger.get(late),
      { tags: ["t_forgot"] },
      ledger.at("2026-11-23"),
    ),
  );
  return ledger;
}

describe("一周的范围", () => {
  test("周报在星期日：一周是星期一到星期日", () => {
    expect(weekEndOf("2026-11-16", SUNDAY)).toBe("2026-11-22");
    expect(weekEndOf("2026-11-22", SUNDAY)).toBe("2026-11-22");
    expect(weekEndOf("2026-11-23", SUNDAY)).toBe("2026-11-29");
    expect(weekStartOf("2026-11-22")).toBe("2026-11-16");
  });

  test("周报在星期五：一周是星期六到星期五", () => {
    expect(weekEndOf("2026-11-21", 5)).toBe("2026-11-27");
    expect(weekEndOf("2026-11-20", 5)).toBe("2026-11-20");
    expect(weekStartOf("2026-11-20")).toBe("2026-11-14");
  });

  test("周报那天的收尾才有第 3 步", () => {
    expect(isReportDay("2026-11-22", SUNDAY)).toBe(true);
    expect(isReportDay("2026-11-21", SUNDAY)).toBe(false);
    expect(isReportDay("2026-11-21", 6)).toBe(true);
  });

  test("要取的记录：本周和前四周，再往后多 7 天（周日没做成的周一才补做）", () => {
    expect(reportFetchRange(END)).toEqual({
      from: "2026-10-19",
      to: "2026-11-29",
    });
  });

  test("最早能翻到第一条记录所在的那周；没有记录只有本周", () => {
    expect(firstWeekEnd("2026-11-10", END, SUNDAY)).toBe("2026-11-15");
    expect(firstWeekEnd("2026-11-20", END, SUNDAY)).toBe(END);
    expect(firstWeekEnd(null, END, SUNDAY)).toBe(END);
  });
});

describe("每天剩几条、是哪些、原因", () => {
  test("按原计划那天归：忘了收尾、第二天补做的算前一天，周日的算周日", () => {
    expect(leftoverTitles(sampleWeek())).toEqual({
      "2026-11-16": ["写周报·没时间"],
      "2026-11-17": ["写周报·没时间", "交水费·不需要了"],
      "2026-11-18": ["写周报·忘了收尾"],
      "2026-11-19": ["写周报·没时间"],
      "2026-11-20": [],
      "2026-11-21": ["写周报·先放放"],
      "2026-11-22": ["倒垃圾·不需要了", "约体检·忘了收尾"],
    });
    expect(report(sampleWeek()).leftoverTotal).toBe(8);
  });

  test("还没到期就挪走、放弃的不算（是调整计划，不是没做成）", () => {
    const ledger = new Ledger();
    const early = ledger.task("2026-11-16", "体检", "2026-11-20");
    ledger.apply(
      moveTask(
        ledger.get(early),
        { date: "2026-11-25" },
        ledger.at("2026-11-17"),
      ),
    );
    const dropped = ledger.task("2026-11-16", "买票", "2026-11-21");
    ledger.apply(
      abandonTask(
        ledger.get(dropped),
        { tags: ["t_needless"] },
        ledger.at("2026-11-18"),
      ),
    );
    expect(report(ledger).leftoverTotal).toBe(0);
    // 原因排行照样算上提前放弃的那次
    expect(report(ledger).reasons.map((r) => [r.name, r.count])).toEqual([
      ["不需要了", 1],
    ]);
  });

  test("补做里补勾“完成”的是其实做了，不算", () => {
    const ledger = new Ledger();
    const id = ledger.task("2026-11-18", "跑步");
    ledger.apply(completeTask(ledger.get(id), ledger.at("2026-11-19")));
    expect(report(ledger).leftoverTotal).toBe(0);
    expect(report(ledger).completed).toBe(1);
  });

  test("同一条同一天处理了两次只算一次，取最后一次的原因", () => {
    const ledger = new Ledger();
    const id = ledger.task("2026-11-18", "整理发票");
    // 补做时先顺延到今天，当晚又改期：前一天、当天各算一次
    ledger.apply(
      deferTask(
        ledger.get(id),
        { tags: ["t_forgot"] },
        ledger.at("2026-11-19"),
      ),
    );
    ledger.apply(
      moveTask(
        ledger.get(id),
        { date: "2026-11-21", tags: ["t_busy"] },
        ledger.at("2026-11-19"),
      ),
    );
    const days = report(ledger).days;
    expect(days[2]?.leftovers.map((l) => l.action)).toEqual(["defer"]);
    expect(days[3]?.leftovers.map((l) => l.action)).toEqual(["reschedule"]);
  });
});

describe("原因排行", () => {
  test("次数多的在前，一样多按名字；周日没做成、周一补做的算在本周", () => {
    expect(
      report(sampleWeek()).reasons.map((reason) => [reason.name, reason.count]),
    ).toEqual([
      ["没时间", 3],
      ["不需要了", 2],
      ["忘了收尾", 2],
      ["先放放", 1],
      ["想过了", 1],
    ]);
  });

  test("一次选了几个标签各算一次；只写了说明的合成“没选标签”，排在最后", () => {
    const ledger = new Ledger();
    const a = ledger.task("2026-11-17", "整理发票");
    ledger.apply(
      deferTask(
        ledger.get(a),
        { tags: ["t_busy", "t_forgot"], note: "开会到很晚" },
        ledger.at("2026-11-17"),
      ),
    );
    const b = ledger.task("2026-11-18", "交水费");
    ledger.apply(
      deferTask(ledger.get(b), { note: "等账单" }, ledger.at("2026-11-18")),
    );
    const c = ledger.task("2026-11-19", "倒垃圾");
    ledger.apply(
      deferTask(ledger.get(c), { note: "下雨" }, ledger.at("2026-11-19")),
    );

    expect(
      report(ledger).reasons.map((reason) => [reason.tag, reason.count]),
    ).toEqual([
      ["t_busy", 1],
      ["t_forgot", 1],
      [UNTAGGED, 2],
    ]);
  });

  test("每天剩几条带上说明", () => {
    const ledger = new Ledger();
    const id = ledger.task("2026-11-17", "整理发票");
    ledger.apply(
      deferTask(
        ledger.get(id),
        { tags: ["t_busy"], note: "开会到很晚" },
        ledger.at("2026-11-17"),
      ),
    );
    const left = report(ledger).days[1]?.leftovers[0];
    expect(left?.tagNames).toEqual(["没时间"]);
    expect(left?.note).toBe("开会到很晚");
  });

  test("上周的不算进本周，用来求过去的平均", () => {
    const busy = report(sampleWeek()).reasons.find((r) => r.tag === "t_busy");
    // 上周只有一周可比（11/10 开始用），那周“没时间”一次
    expect(busy?.average).toBe(1);
    const needless = report(sampleWeek()).reasons.find(
      (r) => r.tag === "t_needless",
    );
    expect(needless?.average).toBe(0);
  });
});

describe("拖延最久的几条", () => {
  test("按截至本周最后一次没做成那天的拖延天数排，写上有几天没做成和现在的状态", () => {
    expect(report(sampleWeek()).longest).toEqual([
      // 原定 11/16，最后一次没做成是 11/21
      {
        item: "item4",
        title: "写周报",
        delayDays: 5,
        days: 5,
        state: "pooled",
      },
      {
        item: "item7",
        title: "倒垃圾",
        delayDays: 0,
        days: 1,
        state: "abandoned",
      },
      {
        item: "item5",
        title: "交水费",
        delayDays: 0,
        days: 1,
        state: "abandoned",
      },
      {
        item: "item9",
        title: "约体检",
        delayDays: 0,
        days: 1,
        state: "scheduled",
      },
    ]);
  });

  test("最多列 5 条", () => {
    const ledger = new Ledger();
    for (let index = 0; index < 7; index++) {
      const id = ledger.task("2026-11-16", `任务 ${index}`);
      ledger.apply(
        deferTask(
          ledger.get(id),
          { tags: ["t_busy"] },
          ledger.at("2026-11-16"),
        ),
      );
    }
    expect(report(ledger).longest).toHaveLength(5);
  });
});

describe("完成几条、各池新进和消化", () => {
  test("完成：日程和池子里一起，本周误勾又取消的不算", () => {
    expect(report(sampleWeek()).completed).toBe(2);
  });

  test("上周完成、本周取消完成的，本周不扣成负数", () => {
    const ledger = new Ledger();
    const id = ledger.task("2026-11-13", "报销");
    ledger.apply(completeTask(ledger.get(id), ledger.at("2026-11-13")));
    ledger.apply(uncompleteTask(ledger.get(id), ledger.at("2026-11-16")));
    expect(report(ledger).completed).toBe(0);
  });

  test("消化：排进日程后完成的按条目的池子算，归档、换走也算；新进：新建进池子、换进来", () => {
    const flows = Object.fromEntries(
      report(sampleWeek()).pools.map((flow) => [
        flow.pool,
        [flow.added, flow.digested],
      ]),
    );
    expect(flows).toMatchObject({
      video: [0, 1], // 上周进来的，本周排进日程看完
      idea: [1, 1], // 记了一条，归档了
      question: [0, 1], // 换到了待问 AI
      ask_ai: [1, 0],
      // 日程里直接新建的放弃、完成不算消化；写周报放回待安排也不算新进
      unscheduled: [0, 0],
    });
  });

  test("排进日程不算消化，池子里直接完成、放弃算", () => {
    const ledger = new Ledger();
    const a = ledger.pooled("2026-11-10", "buy", "买电池");
    const b = ledger.pooled("2026-11-10", "buy", "买灯泡");
    const c = ledger.pooled("2026-11-10", "buy", "买胶带");
    ledger.apply(
      scheduleItem(
        ledger.get(a),
        { date: "2026-11-20" },
        ledger.at("2026-11-16"),
      ),
    );
    ledger.apply(completeTask(ledger.get(b), ledger.at("2026-11-16")));
    ledger.apply(
      abandonTask(
        ledger.get(c),
        { tags: ["t_needless"] },
        ledger.at("2026-11-16"),
      ),
    );
    const buy = report(ledger).pools.find((flow) => flow.pool === "buy");
    expect(buy).toMatchObject({ added: 0, digested: 2 });
  });

  test("排进日程的池子条目放弃了，也算它那个池子的消化", () => {
    const ledger = new Ledger();
    const a = ledger.pooled("2026-11-10", "want", "学游泳");
    ledger.apply(
      scheduleItem(
        ledger.get(a),
        { date: "2026-11-16" },
        ledger.at("2026-11-16"),
      ),
    );
    ledger.apply(
      abandonTask(
        ledger.get(a),
        { tags: ["t_needless"] },
        ledger.at("2026-11-16"),
      ),
    );
    const want = report(ledger).pools.find((flow) => flow.pool === "want");
    expect(want).toMatchObject({ digested: 1 });
    expect(report(ledger).leftoverTotal).toBe(1);
  });
});

describe("和过去四周的平均比", () => {
  test("只和开始用以后的周比：样本从 11/10 开始，只有上一周可比", () => {
    const result = report(sampleWeek());
    expect(result.baselineWeeks).toBe(1);
    expect(result.averageLeftoverTotal).toBe(1);
    expect(result.averageCompleted).toBe(1);
    const video = result.pools.find((flow) => flow.pool === "video");
    expect(video).toMatchObject({ averageAdded: 1, averageDigested: 0 });
  });

  test("最多比四周，取平均", () => {
    const ledger = new Ledger();
    // 前四周每周一各没做成 1、2、3、4 条（10/19、10/26、11/2、11/9），再往前一周的 6 条不算
    const weeks = [
      "2026-10-12",
      "2026-10-19",
      "2026-10-26",
      "2026-11-02",
      "2026-11-09",
    ];
    const counts = [6, 1, 2, 3, 4];
    weeks.forEach((monday, index) => {
      for (let n = 0; n < (counts[index] ?? 0); n++) {
        const id = ledger.task(monday, `第 ${index} 周 ${n}`);
        ledger.apply(
          deferTask(ledger.get(id), { tags: ["t_busy"] }, ledger.at(monday)),
        );
      }
    });
    const result = report(ledger, "2026-10-12");
    expect(result.baselineWeeks).toBe(4);
    expect(result.averageLeftoverTotal).toBe(2.5);
  });

  test("还没有可比的周时不比", () => {
    const ledger = new Ledger();
    ledger.task("2026-11-16", "第一条");
    const result = report(ledger, "2026-11-16");
    expect(result.baselineWeeks).toBe(0);
    expect(result.averageLeftoverTotal).toBeNull();
    expect(result.reasons).toEqual([]);
    expect(result.pools.every((flow) => flow.averageAdded === null)).toBe(true);
  });
});
