// 今天列表：计划日期不晚于逻辑今天、还没处理的任务，加上今天完成的（误勾了可以取消完成）。
// 顺延不做定时任务，过期没处理的任务自然留在这里。

import type { DateString } from "./dates";
import type { Item } from "./types";

type Listable = Pick<
  Item,
  "state" | "planned_date" | "original_date" | "done_date"
>;

/** 还没处理、计划日期不晚于今天。 */
export function isPendingToday(item: Listable, today: DateString): boolean {
  return (
    item.state === "scheduled" &&
    item.planned_date !== "" &&
    item.planned_date <= today
  );
}

/** 今天完成的。 */
export function isDoneToday(item: Listable, today: DateString): boolean {
  return item.state === "done" && item.done_date === today;
}

/**
 * 分出今天要做的和今天做完的，各自按原定日期排，早的在前。
 * 原定日期相同的保持传进来的顺序（调用方按创建时间取）。
 */
export function todayList<T extends Listable>(
  items: readonly T[],
  today: DateString,
): { pending: T[]; done: T[] } {
  const byOriginalDate = (a: T, b: T) =>
    a.original_date < b.original_date
      ? -1
      : a.original_date > b.original_date
        ? 1
        : 0;
  return {
    pending: items
      .filter((item) => isPendingToday(item, today))
      .sort(byOriginalDate),
    done: items.filter((item) => isDoneToday(item, today)).sort(byOriginalDate),
  };
}
