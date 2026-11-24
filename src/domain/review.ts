// 收尾仪式：第 1 步逐条处理还没做完的任务，第 2 步处理事项池里放太久的（v0.2，见 expiry.ts），第 4 步计划明天。
// 补做不另外记“昨天收尾过没有”：跨过日界线后还有计划在今天之前、没处理的任务，就是没收尾，先补做。
// 补做只有第 1 步：过期的池中条目不算“没收尾”，留到晚上的收尾。

import type { DateString } from "./dates";
import { expiredQueue } from "./expiry";
import { todayList } from "./today";
import type { Item, Settings } from "./types";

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

/**
 * 今天页收尾入口上的“剩 N”：第 1 步要处理的任务，加上第 2 步过期的池中条目。
 * poolItems 是池子里的条目，还没取到时传空的（先只数任务）。
 */
export function reviewRemaining(
  items: readonly Reviewable[],
  poolItems: readonly Pick<
    Item,
    "pool" | "state" | "pooled_at" | "renewed_date" | "renew_count"
  >[],
  today: DateString,
  settings: Pick<Settings, "day_boundary" | "pool_expiry_days">,
): number {
  return (
    reviewQueue(items, today).length +
    expiredQueue(poolItems, today, settings).length
  );
}
