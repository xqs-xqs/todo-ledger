// 日历（v0.4 1.5，src/components/date-picker.tsx）要的排版：一个月按周排成几行，星期一在最左边。
// 只是怎么摆，不是业务规则，所以放在 lib；日期的加减用 domain 的函数。
import { addDays, weekday, type DateString } from "@/domain/dates";

/** "YYYY-MM" */
export type MonthString = string;

export const monthOf = (date: DateString): MonthString => date.slice(0, 7);

/** 前后翻一个月 */
export function addMonths(month: MonthString, months: number): MonthString {
  const [year, index] = month.split("-").map(Number) as [number, number];
  const total = year * 12 + (index - 1) + months;
  const nextYear = Math.floor(total / 12);
  return `${String(nextYear).padStart(4, "0")}-${String((total % 12) + 1).padStart(2, "0")}`;
}

/** 这个月有几天 */
function daysIn(month: MonthString): number {
  const next = `${addMonths(month, 1)}-01`;
  return Number(addDays(next, -1).slice(8));
}

/** 翻月时停在同一个号：这个月没有那一天的（31 号翻到 2 月）停在月底 */
export function sameDayIn(date: DateString, month: MonthString): DateString {
  const day = Math.min(Number(date.slice(8)), daysIn(month));
  return `${month}-${String(day).padStart(2, "0")}`;
}

/**
 * 这个月按周排：每行 7 格，星期一到星期日；不属于这个月的格子是 null（日历上空着）。
 * 行数是 4 到 6，看这个月从星期几开始、有几天。
 */
export function monthWeeks(month: MonthString): (DateString | null)[][] {
  const first = `${month}-01`;
  // 星期一是 0
  const lead = (weekday(first) + 6) % 7;
  const cells: (DateString | null)[] = Array.from({ length: lead }, () => null);
  for (let day = 0; day < daysIn(month); day += 1) {
    cells.push(addDays(first, day));
  }
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (DateString | null)[][] = [];
  for (let start = 0; start < cells.length; start += 7) {
    weeks.push(cells.slice(start, start + 7));
  }
  return weeks;
}
