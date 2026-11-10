import { diffDays, type DateString } from "./dates";
import type { Item } from "./types";

/** 设置项 delay_levels：黄、橙、红各从拖延第几天起。 */
export type DelayLevels = readonly [
  yellow: number,
  orange: number,
  red: number,
];

/** 0 正常，1 黄，2 橙，3 红；1–3 对应主题里的 --delay-1/2/3。 */
export type DelayLevel = 0 | 1 | 2 | 3;

/** 拖延天数：逻辑今天减原定日期；原定日期还没到算 0。 */
export function delayDays(originalDate: DateString, today: DateString): number {
  return Math.max(0, diffDays(originalDate, today));
}

/** 一条任务的拖延天数：已完成的定格在完成那天，其余的算到今天。 */
export function taskDelayDays(
  item: Pick<Item, "state" | "original_date" | "done_date">,
  today: DateString,
): number {
  const until =
    item.state === "done" && item.done_date !== "" ? item.done_date : today;
  return delayDays(item.original_date, until);
}

/** 拖延天数落在哪一级颜色。 */
export function delayLevel(days: number, levels: DelayLevels): DelayLevel {
  const [yellow, orange, red] = levels;
  if (days >= red) return 3;
  if (days >= orange) return 2;
  if (days >= yellow) return 1;
  return 0;
}
