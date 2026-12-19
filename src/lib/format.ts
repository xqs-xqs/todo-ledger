// 日期和卡片信息的显示格式。日期本身的计算在 src/domain/dates.ts。
import { copy } from "@/copy";
import { diffDays, weekday, type DateString } from "@/domain/dates";
import type { Deadline } from "@/domain/due";
import type { HistoryEvent } from "@/domain/history";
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

/** 日历选好的日子（v0.4）：“12月5日 周六”；和今天不是同一年时带上年份，“2027年1月5日 周二”。 */
export function formatPickedDate(date: DateString, today: DateString): string {
  const { year } = parts(date);
  const long = formatLongDate(date);
  return year === parts(today).year
    ? long
    : copy.dates.longWithYear(year, long);
}

/** “11/3”；和今天不是同一年时带上年份，“2025/12/28”。 */
export function formatShortDate(date: DateString, today: DateString): string {
  const { year, month, day } = parts(date);
  return year === parts(today).year
    ? copy.dates.short(month, day)
    : copy.dates.shortWithYear(year, month, day);
}

/**
 * 操作记录里一次处理改了什么（v0.5 2.3）：“12/1 → 12/3”“待安排 → 12/3”“12/3 → 待安排”“待安排 → 想做”，
 * 只有一头的写“排在 12/3”“进了待安排”“原排 12/3”“原在待安排”；什么都没变的（完成、续期这些）是空字符串。
 */
export function formatEventChange(
  event: Pick<HistoryEvent, "from_date" | "to_date" | "from_pool" | "to_pool">,
  today: DateString,
): string {
  const text = copy.history;
  const from =
    event.from_date !== ""
      ? formatShortDate(event.from_date, today)
      : event.from_pool !== ""
        ? copy.pools.names[event.from_pool]
        : "";
  const to =
    event.to_date !== ""
      ? formatShortDate(event.to_date, today)
      : event.to_pool !== ""
        ? copy.pools.names[event.to_pool]
        : "";
  if (from !== "" && to !== "") return text.change(from, to);
  if (to !== "") {
    return event.to_date !== "" ? text.placedOn(to) : text.enteredPool(to);
  }
  if (from !== "") {
    return event.from_date !== "" ? text.wasOn(from) : text.wasIn(from);
  }
  return "";
}

/**
 * 卡片上的一行：“原定 11/3 · 已拖 6 天 · 改期 1 次 · 曾放回 1 次”。
 * 拖延、改期、放回是 0 时不显示，免得每张卡片都挂着“已拖 0 天 · 改期 0 次”。
 * 原定日期就是截止日期的（池子里到了截止自动进来的，v0.3）不写“原定”“已拖”：
 * 截止那一段（formatDeadline）已经写了同一天，过了截止的天数就是拖延天数。
 * 周期事项的那一期（原定日期就是到期日）：v0.3 起截止日期就是到期日，和别的截止日期一个写法（见上一条）。
 * 上线前就进了日程的那一期没有截止日期（迁移没补），还是旧写法：没做完的写“还有 3 天到期”“今天到期”
 * “逾期 2 天”（逾期就是拖延，不再写“已拖”），做完的写“11/13 到期”，后面照样是拖延和改期。
 */
export function formatTaskMeta(
  item: Pick<Item, "original_date" | "reschedule_count" | "return_count"> &
    Partial<Pick<Item, "state" | "recurring" | "due_date">>,
  delay: number,
  today: DateString,
): string {
  const { task } = copy;
  if (item.recurring && !item.due_date) {
    const done = item.state === "done";
    return [
      done
        ? task.dueOn(formatShortDate(item.original_date, today))
        : task.dueIn(diffDays(today, item.original_date)),
      done && delay > 0 && task.delayed(delay),
      item.reschedule_count > 0 && task.rescheduled(item.reschedule_count),
    ]
      .filter(Boolean)
      .join(task.separator);
  }
  const onDeadline =
    item.due_date !== undefined &&
    item.due_date !== "" &&
    item.due_date === item.original_date;
  return [
    !onDeadline && task.original(formatShortDate(item.original_date, today)),
    !onDeadline && delay > 0 && task.delayed(delay),
    item.reschedule_count > 0 && task.rescheduled(item.reschedule_count),
    item.return_count > 0 && task.returnedCount(item.return_count),
  ]
    .filter(Boolean)
    .join(task.separator);
}

/**
 * 截止日期那一段（v0.3）：“截止 12/1 · 还有 3 天”“截止 12/1 · 今天截止”，过了截止写“已过截止 2 天”。
 * 做完的只写“截止 12/1”：还剩几天对它没意义了。
 */
export function formatDeadline(
  deadline: Deadline,
  today: DateString,
  done = false,
): string {
  const { due } = copy;
  const on = due.on(formatShortDate(deadline.due, today));
  if (done) return on;
  if (deadline.days < 0) return due.over(-deadline.days);
  return [on, due.left(deadline.days)].join(copy.task.separator);
}

/**
 * 池子卡片上的一行：“入池 10/1 · 已放 39 天 · 续期 2 次 · 曾放回 1 次 · 放太久（超过 14 天）”。
 * 已放、续期、放回是 0 时不显示，没过期时不写最后一段。
 */
export function formatPoolMeta(
  item: Pick<Item, "renew_count" | "return_count">,
  aging: {
    pooledDate: DateString;
    days: number;
    /** 过期了的写这个池子的过期天数，没过期是 null */
    expiredAfter: number | null;
  },
  today: DateString,
): string {
  const { meta } = copy.pools;
  return [
    meta.pooled(formatShortDate(aging.pooledDate, today)),
    aging.days > 0 && meta.days(aging.days),
    item.renew_count > 0 && meta.renewed(item.renew_count),
    item.return_count > 0 && copy.task.returnedCount(item.return_count),
    aging.expiredAfter !== null && meta.expired(aging.expiredAfter),
  ]
    .filter(Boolean)
    .join(copy.task.separator);
}

/** 平均数最多一位小数，整数不带“.0”：“2.5”“3”。 */
export function formatAverage(value: number): string {
  return String(Math.round(value * 10) / 10);
}

/**
 * 一个时间点在本机时间里是几点：“09:05”；不是 now 那天的带上日期，“11/24 21:05”（离线时“数据截至”用）。
 * 按日历日比，不按日界线：这里说的是钟点，凌晨 1 点存的写“01:00”比写成前一天更好懂。
 */
export function formatClock(at: number, now: Date): string {
  const time = new Date(at);
  const pad = (value: number) => String(value).padStart(2, "0");
  const clock = `${pad(time.getHours())}:${pad(time.getMinutes())}`;
  const sameDay =
    time.getFullYear() === now.getFullYear() &&
    time.getMonth() === now.getMonth() &&
    time.getDate() === now.getDate();
  if (sameDay) return clock;
  const date =
    time.getFullYear() === now.getFullYear()
      ? copy.dates.short(time.getMonth() + 1, time.getDate())
      : copy.dates.shortWithYear(
          time.getFullYear(),
          time.getMonth() + 1,
          time.getDate(),
        );
  return `${date} ${clock}`;
}
