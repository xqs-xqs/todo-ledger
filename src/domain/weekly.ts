// 周报（v0.2，M38）：每次从操作记录现算，不另外存，所以从开始用的第一周起都能看。
// 一周是截至“周报在星期几”那天的 7 天（默认周一到周日）。
// - 每天剩几条：计划在那天、在那天或之后被顺延、改期、拆分、放回、放弃的任务（白天在卡片上处理的、
//   第二天补做的都算），归到原计划那天，原因是那条记录的标签（v0.5 起能有几个）和说明（v0.5）。
//   补做里补勾“完成”的是其实做了，不算。
//   操作记录没记“是不是在收尾里做的”，所以按“那天到期没做成”数，以前的周也能算。
// - 原因排行：本周带标签的操作记录，每个标签几次；一次选了几个标签就各算一次（v0.5）。
//   只写了说明、没选标签的合成一行“没选标签”（UNTAGGED），排在最后：看得出有几次原因套不进现有标签。
//   说明本身不进排行。到期没做成的那几种按原计划那天归（和“每天剩几条”
//   一致：周日没做成、周一补做的算在周日那周），其余的按所属日期。
// - 拖延最久的几条：本周至少一天“到期没做成”的任务，按截至本周最后一次没做成那天的拖延天数排。
//   拖延天数用条目现在的原定日期算：后来放回又重新排过的，以前那周的天数会偏小。
// - 各池新进 / 消化：新进 = 新建进池子 + 从别的池子换进来；消化 = 真正处理掉的：完成（在池里直接
//   完成，或排进日程后完成，按条目所属的池子）、放弃、归档、换到别的池子。排进日程不算消化（还可能放回），
//   对应地放回也不算新进。日程里直接新建的任务（没进过池子）完成、放弃不算哪个池子的消化。
// - 完成几条：日程和池子里一起；同一条本周取消完成了的扣掉。
// - 和过去四周的平均比：只用开始用以后的周（不足四周的有几周算几周），没有就不比。

import { addDays, diffDays, weekday, type DateString } from "./dates";
import {
  POOLS,
  type EventAction,
  type Item,
  type Pool,
  type Tag,
} from "./types";

/** 周报用到的操作记录字段。没填的是空字符串（和服务器返回的一样）。按发生时间从早到晚排。 */
export interface WeekEvent {
  item: string;
  action: EventAction;
  logical_date: DateString;
  from_date: DateString;
  from_pool: Pool | "";
  to_pool: Pool | "";
  /** 标签的记录 id（v0.5 起能有几个），没选是空的一组 */
  tags: string[];
  /** 说明（v0.5），没写是空字符串 */
  note: string;
}

/** 周报用到的条目字段。 */
export type WeekItem = Pick<
  Item,
  "id" | "title" | "pool" | "state" | "original_date" | "pooled_at"
>;

/** “每天剩几条”里的一条。 */
export interface Leftover {
  item: string;
  title: string;
  /** 怎么处理的：顺延、改期、拆分、放回、放弃 */
  action: EventAction;
  /** 标签的记录 id，没选是空的一组 */
  tags: string[];
  /** 标签名，和 tags 一一对应；标签不在了（不该发生）是空字符串 */
  tagNames: string[];
  /** 说明（v0.5），没写是空字符串 */
  note: string;
}

export interface DayLeftovers {
  date: DateString;
  leftovers: Leftover[];
}

/** 原因排行里“没选标签”那一行的 tag：只写了说明的处理合在这里（v0.5） */
export const UNTAGGED = "";

export interface ReasonCount {
  /** 标签的记录 id；“没选标签”那一行是 UNTAGGED */
  tag: string;
  name: string;
  count: number;
  /** 过去几周的平均；没有可比的周是 null */
  average: number | null;
}

export interface LongestDelay {
  item: string;
  title: string;
  /** 截至本周最后一次没做成那天的拖延天数 */
  delayDays: number;
  /** 本周有几天没做成 */
  days: number;
  /** 条目现在的状态 */
  state: Item["state"];
}

export interface PoolFlow {
  pool: Pool;
  added: number;
  digested: number;
  /** 过去几周的平均；没有可比的周是 null */
  averageAdded: number | null;
  averageDigested: number | null;
}

export interface WeeklyReport {
  start: DateString;
  end: DateString;
  /** 一周七天，从早到晚 */
  days: DayLeftovers[];
  /** 七天“剩几条”加起来 */
  leftoverTotal: number;
  completed: number;
  /** 本周用过的标签，次数多的在前 */
  reasons: ReasonCount[];
  /** 最多 LONGEST_COUNT 条 */
  longest: LongestDelay[];
  /** 每个池子一行，按 POOLS 的顺序 */
  pools: PoolFlow[];
  /** 和几周比（0–4）；0 是没有可比的 */
  baselineWeeks: number;
  /** 过去几周的平均；没有可比的周是 null */
  averageLeftoverTotal: number | null;
  averageCompleted: number | null;
}

/** 和过去几周比。 */
export const BASELINE_WEEKS = 4;

/**
 * “拖延最久的几条”列几条。这是周报的版面，不是规则的阈值，不放进设置。
 */
export const LONGEST_COUNT = 5;

/** 到期没做成时的处理动作（完成不算：补勾的是其实做了）。热力图（heatmap.ts）用同一个口径。 */
export const LEFTOVER_ACTIONS: ReadonlySet<EventAction> = new Set([
  "defer",
  "reschedule",
  "split",
  "return",
  "abandon",
]);

/** date 所在的那一周的最后一天：不早于 date、星期几是 reportDay 的第一天（0 是星期日）。 */
export function weekEndOf(date: DateString, reportDay: number): DateString {
  return addDays(date, (reportDay - weekday(date) + 7) % 7);
}

/** 截至 end 的这一周的第一天。 */
export function weekStartOf(end: DateString): DateString {
  return addDays(end, -6);
}

/** 今天是不是周报那天：这天晚上的收尾有第 3 步。 */
export function isReportDay(today: DateString, reportDay: number): boolean {
  return weekday(today) === reportDay;
}

/**
 * 算截至 end 的周报要取哪些日子的操作记录（按所属日期）：本周和前四周，再往后多取 7 天。
 * 多取的是因为“剩几条”按原计划那天归：周报那天没做成的，常常第二天补做时才处理。
 */
export function reportFetchRange(end: DateString): {
  from: DateString;
  to: DateString;
} {
  return {
    from: weekStartOf(addDays(end, -7 * BASELINE_WEEKS)),
    to: addDays(end, 7),
  };
}

/** 一周的计数，本周和用来比的几周都这样算。 */
interface WeekStats {
  /** 按原计划那天分好的“剩几条”，一条任务一天只算一次（同一天处理了几次取最后一次） */
  leftovers: Map<DateString, Map<string, WeekEvent>>;
  leftoverTotal: number;
  completed: number;
  tags: Map<string, number>;
  added: Map<Pool, number>;
  digested: Map<Pool, number>;
}

/** 是不是“到期没做成”：计划在那天，在那天或之后被顺延、改期、拆分、放回、放弃。 */
export function isLeftover(
  event: Pick<WeekEvent, "action" | "from_date" | "logical_date">,
): boolean {
  return (
    LEFTOVER_ACTIONS.has(event.action) &&
    event.from_date !== "" &&
    event.from_date <= event.logical_date
  );
}

function inWeek(date: DateString, start: DateString, end: DateString) {
  return date !== "" && date >= start && date <= end;
}

function bump<K>(map: Map<K, number>, key: K, by = 1) {
  map.set(key, (map.get(key) ?? 0) + by);
}

/**
 * 完成、放弃算哪个池子的消化：在池子里处理的写着原池；排进日程后处理的按条目所属的池子，
 * 但日程里直接新建的（没进过池子，入池时间是空的）不算。
 */
function digestedPool(
  event: WeekEvent,
  items: ReadonlyMap<string, WeekItem>,
): Pool | null {
  if (event.from_pool !== "") return event.from_pool;
  const item = items.get(event.item);
  return item && item.pooled_at !== "" ? item.pool : null;
}

function weekStats(
  events: readonly WeekEvent[],
  items: ReadonlyMap<string, WeekItem>,
  start: DateString,
  end: DateString,
): WeekStats {
  const leftovers = new Map<DateString, Map<string, WeekEvent>>();
  const tags = new Map<string, number>();
  const added = new Map<Pool, number>();
  const digested = new Map<Pool, number>();
  // 完成减取消完成，按条目算；上周完成、本周取消的不让本周变成负数
  const completions = new Map<string, { net: number; event: WeekEvent }>();

  for (const event of events) {
    const leftover = isLeftover(event);
    if (leftover && inWeek(event.from_date, start, end)) {
      let day = leftovers.get(event.from_date);
      if (!day)
        leftovers.set(event.from_date, (day = new Map<string, WeekEvent>()));
      day.set(event.item, event);
    }
    const day = leftover ? event.from_date : event.logical_date;
    if (inWeek(day, start, end)) {
      for (const tag of event.tags) bump(tags, tag);
      if (event.tags.length === 0 && event.note !== "") bump(tags, UNTAGGED);
    }

    if (!inWeek(event.logical_date, start, end)) continue;
    switch (event.action) {
      case "create":
        if (event.to_pool !== "") bump(added, event.to_pool);
        break;
      case "move_pool":
        if (event.to_pool !== "") bump(added, event.to_pool);
        if (event.from_pool !== "") bump(digested, event.from_pool);
        break;
      case "archive":
        if (event.from_pool !== "") bump(digested, event.from_pool);
        break;
      case "abandon": {
        const pool = digestedPool(event, items);
        if (pool) bump(digested, pool);
        break;
      }
      case "complete":
      case "uncomplete": {
        const entry = completions.get(event.item);
        const delta = event.action === "complete" ? 1 : -1;
        completions.set(event.item, {
          net: (entry?.net ?? 0) + delta,
          // 记下完成的那条，原池从它上面读
          event: delta > 0 ? event : (entry?.event ?? event),
        });
        break;
      }
    }
  }

  let completed = 0;
  for (const { net, event } of completions.values()) {
    if (net <= 0) continue;
    completed += 1;
    const pool = digestedPool(event, items);
    if (pool) bump(digested, pool);
  }
  let leftoverTotal = 0;
  for (const day of leftovers.values()) leftoverTotal += day.size;
  return { leftovers, leftoverTotal, completed, tags, added, digested };
}

const average = (values: readonly number[]) =>
  values.length === 0
    ? null
    : values.reduce((sum, value) => sum + value, 0) / values.length;

/**
 * 截至 end 的这一周的周报。
 * events 是 reportFetchRange(end) 那些日子的操作记录（多给了也没关系，按日期筛），按发生时间排；
 * items 是这些记录指向的条目（缺了的条目，它的“剩几条”和“拖延最久”不列出来）；
 * firstDate 是最早一条操作记录的所属日期，没有记录是 null：这之前的周不拿来比。
 */
export function weeklyReport(input: {
  end: DateString;
  events: readonly WeekEvent[];
  items: readonly WeekItem[];
  tags: readonly Tag[];
  firstDate: DateString | null;
}): WeeklyReport {
  const { end, events, firstDate } = input;
  const start = weekStartOf(end);
  const items = new Map(input.items.map((item) => [item.id, item]));
  const tagNames = new Map(input.tags.map((tag) => [tag.id, tag.name]));
  const current = weekStats(events, items, start, end);

  const baseline: WeekStats[] = [];
  for (let back = 1; back <= BASELINE_WEEKS; back++) {
    const pastEnd = addDays(end, -7 * back);
    if (firstDate === null || pastEnd < firstDate) break;
    baseline.push(weekStats(events, items, weekStartOf(pastEnd), pastEnd));
  }
  const averageOf = (pick: (week: WeekStats) => number) =>
    average(baseline.map(pick));

  const days: DayLeftovers[] = [];
  for (let offset = 0; offset < 7; offset++) {
    const date = addDays(start, offset);
    const leftovers: Leftover[] = [];
    for (const event of current.leftovers.get(date)?.values() ?? []) {
      const item = items.get(event.item);
      if (!item) continue;
      leftovers.push({
        item: item.id,
        title: item.title,
        action: event.action,
        tags: event.tags,
        tagNames: event.tags.map((tag) => tagNames.get(tag) ?? ""),
        note: event.note,
      });
    }
    days.push({ date, leftovers });
  }

  const reasons = [...current.tags]
    .map(([tag, count]) => ({
      tag,
      name: tagNames.get(tag) ?? "",
      count,
      average: averageOf((week) => week.tags.get(tag) ?? 0),
    }))
    .sort(
      (a, b) =>
        // “没选标签”排在最后，不和标签比次数
        Number(a.tag === UNTAGGED) - Number(b.tag === UNTAGGED) ||
        b.count - a.count ||
        a.name.localeCompare(b.name, "zh-CN"),
    );

  return {
    start,
    end,
    days,
    leftoverTotal: current.leftoverTotal,
    completed: current.completed,
    reasons,
    longest: longestDelays(current, items),
    pools: POOLS.map((pool) => ({
      pool,
      added: current.added.get(pool) ?? 0,
      digested: current.digested.get(pool) ?? 0,
      averageAdded: averageOf((week) => week.added.get(pool) ?? 0),
      averageDigested: averageOf((week) => week.digested.get(pool) ?? 0),
    })),
    baselineWeeks: baseline.length,
    averageLeftoverTotal: averageOf((week) => week.leftoverTotal),
    averageCompleted: averageOf((week) => week.completed),
  };
}

function longestDelays(
  week: WeekStats,
  items: ReadonlyMap<string, WeekItem>,
): LongestDelay[] {
  const byItem = new Map<string, { lastDay: DateString; days: number }>();
  for (const [date, day] of week.leftovers) {
    for (const id of day.keys()) {
      const seen = byItem.get(id);
      byItem.set(id, {
        lastDay: seen && seen.lastDay > date ? seen.lastDay : date,
        days: (seen?.days ?? 0) + 1,
      });
    }
  }
  const rows: LongestDelay[] = [];
  for (const [id, { lastDay, days }] of byItem) {
    const item = items.get(id);
    if (!item || item.original_date === "") continue;
    rows.push({
      item: id,
      title: item.title,
      delayDays: Math.max(0, diffDays(item.original_date, lastDay)),
      days,
      state: item.state,
    });
  }
  return rows
    .sort(
      (a, b) =>
        b.delayDays - a.delayDays ||
        b.days - a.days ||
        a.title.localeCompare(b.title, "zh-CN"),
    )
    .slice(0, LONGEST_COUNT);
}

/** 最早能翻到哪一周：最早一条操作记录所在的那周；没有记录就只有本周。 */
export function firstWeekEnd(
  firstDate: DateString | null,
  thisWeekEnd: DateString,
  reportDay: number,
): DateString {
  if (firstDate === null) return thisWeekEnd;
  const end = weekEndOf(firstDate, reportDay);
  return end < thisWeekEnd ? end : thisWeekEnd;
}
