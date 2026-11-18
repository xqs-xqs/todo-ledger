// 周视图（宽屏）和本周列表（手机）共用的几样。
import { copy } from "@/copy";
import { addDays, type DateString } from "@/domain/dates";

/** 从今天起连续几天，不显示过去的日子 */
export const WEEK_DAYS = 7;

/** 从今天起的一周，第一天是今天 */
export function weekDays(today: DateString): DateString[] {
  return Array.from({ length: WEEK_DAYS }, (_, index) => addDays(today, index));
}

/** 日期旁边的小字：今天、明天，别的日子没有 */
export function dayBadge(
  date: DateString,
  today: DateString,
): string | undefined {
  if (date === today) return copy.board.today;
  if (date === addDays(today, 1)) return copy.board.tomorrow;
  return undefined;
}
