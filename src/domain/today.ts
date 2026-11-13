// 今天列表：计划日期不晚于逻辑今天、还没处理的任务，加上今天完成的（误勾了可以取消完成）。
// 顺延不做定时任务，过期没处理的任务自然留在这里。
// 每一天里的先后按列表的顺序（rank，一样的按原定日期，见 order.ts）。

import type { DateString } from "./dates";
import { byDayOrder } from "./order";
import type { Item } from "./types";

/** 判断在不在今天、以后用到的字段 */
type Dated = Pick<Item, "state" | "planned_date" | "done_date">;
/** 排先后还要原定日期和顺序值 */
type Listable = Dated & Pick<Item, "original_date" | "rank">;

/** 还没处理、计划日期不晚于今天。 */
export function isPendingToday(item: Dated, today: DateString): boolean {
  return (
    item.state === "scheduled" &&
    item.planned_date !== "" &&
    item.planned_date <= today
  );
}

/** 今天完成的日程任务。池子里直接完成的没有计划日期，不算日程，不在这里。 */
export function isDoneToday(item: Dated, today: DateString): boolean {
  return (
    item.state === "done" &&
    item.planned_date !== "" &&
    item.done_date === today
  );
}

/** 以后的：计划在今天之后、还没处理。 */
export function isUpcoming(item: Dated, today: DateString): boolean {
  return item.state === "scheduled" && item.planned_date > today;
}

/**
 * 某一天要做的：计划在那天、还没处理的，按列表的顺序。
 * 看板里的一天一列用它；今天那一列用 todayList，下面还要列出今天做完的。
 */
export function dayList<T extends Listable>(
  items: readonly T[],
  date: DateString,
): T[] {
  return items
    .filter((item) => item.state === "scheduled" && item.planned_date === date)
    .sort(byDayOrder);
}

/**
 * 分出今天要做的和今天做完的。先按计划日期（补做时有之前几天的），同一天里按列表的顺序；
 * 都一样的保持传进来的顺序（调用方按创建时间取）。
 */
export function todayList<T extends Listable>(
  items: readonly T[],
  today: DateString,
): { pending: T[]; done: T[] } {
  return {
    pending: items.filter((item) => isPendingToday(item, today)).sort(byDay),
    done: items.filter((item) => isDoneToday(item, today)).sort(byDay),
  };
}

/** 以后的任务按计划日期分组，日期早的在前；组内按列表的顺序。 */
export function upcomingByDate<T extends Listable>(
  items: readonly T[],
  today: DateString,
): { date: DateString; items: T[] }[] {
  const groups = new Map<DateString, T[]>();
  for (const item of items.filter((item) => isUpcoming(item, today))) {
    groups.set(item.planned_date, [
      ...(groups.get(item.planned_date) ?? []),
      item,
    ]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => compareDates(a, b))
    .map(([date, group]) => ({ date, items: group.sort(byDayOrder) }));
}

function compareDates(a: DateString, b: DateString): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** 先按计划日期，同一天里按列表的顺序 */
function byDay(a: Listable, b: Listable): number {
  return compareDates(a.planned_date, b.planned_date) || byDayOrder(a, b);
}
