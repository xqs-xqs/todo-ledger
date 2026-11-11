// 日期和卡片信息的显示格式。日期本身的计算在 src/domain/dates.ts。
import { copy } from "@/copy";
import { weekday, type DateString } from "@/domain/dates";
import type { Item } from "@/domain/types";

function parts(date: DateString) {
  const [year, month, day] = date.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  return { year, month, day };
}

/** “11月10日 周二” */
export function formatLongDate(date: DateString): string {
  const { month, day } = parts(date);
  return copy.dates.long(month, day, copy.dates.weekdays[weekday(date)]!);
}

/** “11/3”；和今天不是同一年时带上年份，“2025/12/28”。 */
export function formatShortDate(date: DateString, today: DateString): string {
  const { year, month, day } = parts(date);
  return year === parts(today).year
    ? copy.dates.short(month, day)
    : copy.dates.shortWithYear(year, month, day);
}

/**
 * 卡片上的一行：“原定 11/3 · 已拖 6 天 · 改期 1 次 · 曾放回 1 次”。
 * 拖延、改期、放回是 0 时不显示，免得每张卡片都挂着“已拖 0 天 · 改期 0 次”。
 */
export function formatTaskMeta(
  item: Pick<Item, "original_date" | "reschedule_count" | "return_count">,
  delay: number,
  today: DateString,
): string {
  const { task } = copy;
  return [
    task.original(formatShortDate(item.original_date, today)),
    delay > 0 && task.delayed(delay),
    item.reschedule_count > 0 && task.rescheduled(item.reschedule_count),
    item.return_count > 0 && task.returnedCount(item.return_count),
  ]
    .filter(Boolean)
    .join(task.separator);
}
