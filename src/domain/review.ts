// 收尾仪式：逐条处理还没做完的任务。
// 补做不另外记“昨天收尾过没有”：跨过日界线后还有计划在今天之前、没处理的任务，就是没收尾，先补做。

import type { DateString } from "./dates";
import { todayList } from "./today";
import type { Item } from "./types";

type Reviewable = Pick<
  Item,
  "state" | "planned_date" | "original_date" | "done_date" | "rank"
>;

/** 要不要先补做：还有计划日期早于今天、没处理的任务。 */
export function needsMakeup(
  items: readonly Reviewable[],
  today: DateString,
): boolean {
  return items.some(
    (item) =>
      item.state === "scheduled" &&
      item.planned_date !== "" &&
      item.planned_date < today,
  );
}

/**
 * 收尾要处理的任务，和今天列表的顺序一样（先按计划日期，同一天里按列表的顺序）。“还剩 N 条”就是它的长度。
 * 补做时只有计划在今天之前的（今天的留到今天收尾）；平时是今天还没处理的。
 */
export function reviewQueue<T extends Reviewable>(
  items: readonly T[],
  today: DateString,
): T[] {
  const { pending } = todayList(items, today);
  return needsMakeup(items, today)
    ? pending.filter((item) => item.planned_date < today)
    : pending;
}
