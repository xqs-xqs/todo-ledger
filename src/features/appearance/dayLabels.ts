import { copy } from "@/copy";
import { diffDays, weekday } from "@/domain/dates";

export const weekLabel = (d: string) => copy.dates.fullWeekdays[weekday(d)]!;
export const shortLabel = (d: string) =>
  copy.dates.monthDay(Number(d.slice(5, 7)), Number(d.slice(-2)));

export function dateName(date: string, today: string) {
  return (
    copy.dates.relative[diffDays(today, date) + 2] ??
    copy.dates.weekdays[weekday(date)]!
  );
}
