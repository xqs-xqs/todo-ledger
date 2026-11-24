// 收尾提醒（PRD：每天 22:30，只在今天还有没处理的任务、或者事项池里有放太久的条目时才提醒）。
// 这里只数任务；放太久的由 expiry.ts 的 expiredQueue 数，在 useReviewReminder 里合起来。
// 每台设备上，同一天、同一个提醒时间只判定一次：过了提醒时间后第一次检查时，
// 有没处理的任务就提醒，没有就算了。电脑睡着或程序没开，过了提醒时间才检查到的，日界线之前照样判定。
// 改了提醒时间等于重新定了闹钟，当天会按新的时间再判定一次。

import { logicalDate, parseTimeOfDay, type DateString } from "./dates";
import { isPendingToday } from "./today";
import type { Item, Settings } from "./types";

const MINUTES_PER_DAY = 24 * 60;

export interface ReminderCheck {
  /** 判定的是哪天（逻辑今天），用它取任务 */
  today: DateString;
  /** 判定完存起来，下次检查时传回来：同一天、同一个提醒时间不再判定 */
  key: string;
}

/**
 * 现在该不该做提醒判定：过了今天的提醒时间，并且还没判定过。不该判定时返回 null。
 * 提醒时间按“从日界线起过了多久”比较，所以 22:30 的提醒到了凌晨 1 点（还是同一个逻辑日）也算过了。
 */
export function dueReminderCheck(
  now: Date,
  settings: Pick<Settings, "day_boundary" | "review_reminder_time">,
  lastKey: string | null,
): ReminderCheck | null {
  const today = logicalDate(now, settings.day_boundary);
  const key = `${today} ${settings.review_reminder_time}`;
  if (key === lastKey) return null;

  const boundary = parseTimeOfDay(settings.day_boundary);
  const sinceBoundary = (minutes: number) =>
    (minutes - boundary + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const reminderMinutes = parseTimeOfDay(settings.review_reminder_time);

  return sinceBoundary(nowMinutes) >= sinceBoundary(reminderMinutes)
    ? { today, key }
    : null;
}

/** 提醒里的“还剩 N 条”：计划不晚于今天、还没处理的任务，补做没做完的也算。是 0 就不提醒。 */
export function reminderRemaining(
  items: readonly Pick<
    Item,
    "state" | "planned_date" | "original_date" | "done_date"
  >[],
  today: DateString,
): number {
  return items.filter((item) => isPendingToday(item, today)).length;
}
