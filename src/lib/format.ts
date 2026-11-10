// 日期的显示格式。日期本身的计算在 src/domain/dates.ts。
import { copy } from "@/copy";
import { weekday, type DateString } from "@/domain/dates";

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
