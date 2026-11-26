// 截止日期（v0.3，M46）。规则见 docs/PRD.md“截止日期”。
// - 计划日期是“打算哪天做”，可以顺延、改期；截止日期是“最晚哪天要做完”，不跟着计划挪。可以不设（空的）。
// - 拖延天数照旧从原定日期算，顺延、改期、拆分的规则都不变；截止日期只另外显示、另外提醒。
// - 卡片上：进了“提前几天”（设置 due_lead_days）变色，过了截止颜色再重一档。和拖延变色各管各的。
// - 挪到截止之后只提示，不拦；收尾里的顺延不另外提示。
// - 池子里设了截止日期的条目，到了截止前“提前几天”自动进日程：计划日期、原定日期都是截止日，
//   不拦每日上限（名额算在截止那天），记一条排期。设的时候已经在提前天数之内的，马上进。
// - 拆出来的子任务继承截止日期；放回事项池时清空（不清的话放回后马上又自动进日程）。
// - 周期事项的那一期：截止日期就是到期日，进日程时填上，不能改。

import { addDays, diffDays, isValidDate, type DateString } from "./dates";
import { entryRank } from "./order";
import { newEvent, reject, todayOf, updated } from "./results";
import type {
  ActionResult,
  Item,
  Placed,
  RejectReason,
  Settings,
} from "./types";

/** 截止日期的显示档：还远、进了提前几天（含今天截止）、已过截止。 */
export type DeadlineLevel = "normal" | "near" | "overdue";

export interface Deadline {
  due: DateString;
  /**
   * 离截止还有几天：今天截止是 0，过了是负数。
   * 已完成的定格在完成那天（和拖延天数一样），看的是“完成时还差几天、晚了几天”
   */
  days: number;
  level: DeadlineLevel;
}

/** 一条的截止日期怎么显示；没设是 null。 */
export function deadlineOf(
  item: Pick<Item, "due_date" | "state" | "done_date">,
  today: DateString,
  lead: number,
): Deadline | null {
  if (item.due_date === "") return null;
  const until =
    item.state === "done" && item.done_date !== "" ? item.done_date : today;
  const days = diffDays(until, item.due_date);
  const level = days < 0 ? "overdue" : days <= lead ? "near" : "normal";
  return { due: item.due_date, days, level };
}

/** 截止日期进没进“提前几天”（含今天截止、已过截止）。没设的不算。 */
export function isNearDeadline(
  item: Pick<Item, "due_date">,
  today: DateString,
  lead: number,
): boolean {
  return item.due_date !== "" && diffDays(today, item.due_date) <= lead;
}

/** 挪到 date 那天是不是晚于截止日期：挪日期、改期、拖动、安排到时提示一句（不拦）。 */
export function isPastDeadline(
  item: Pick<Item, "due_date">,
  date: DateString,
): boolean {
  return item.due_date !== "" && date > item.due_date;
}

/** 新设或改了的截止日期对不对：空的是不设；不能早于今天。 */
export function checkDueDate(
  due: DateString,
  today: DateString,
): RejectReason | null {
  if (due === "") return null;
  if (!isValidDate(due)) return "invalid_date";
  if (due < today) return "past_date";
  return null;
}

/** 池子里的条目哪天自动进日程：截止日期往前推提前天数。 */
export function deadlineEntryDate(due: DateString, lead: number): DateString {
  return addDays(due, -lead);
}

type Waiting = Pick<Item, "state" | "due_date">;

/** 该自动进日程的池子条目：还在池子里、设了截止日期、到了截止前“提前几天”（截止已经过了的也算）。 */
export function deadlineEntries<T extends Waiting>(
  items: readonly T[],
  today: DateString,
  lead: number,
): T[] {
  return items.filter(
    (item) =>
      item.state === "pooled" &&
      item.due_date !== "" &&
      deadlineEntryDate(item.due_date, lead) <= today,
  );
}

/** 自动进日程要的上下文：items 是日程里的条目，算进入截止那天时排在哪。 */
export interface DeadlineContext {
  now: Date;
  settings: Pick<Settings, "day_boundary" | "due_lead_days">;
  items: readonly Placed[];
}

/**
 * 池子里的条目到了截止前“提前几天”，自动进日程：计划日期、原定日期都是截止日，
 * 改期次数、连续顺延次数重新算（和排期一样）；记一条排期，写上离开了哪个池子。
 * 不拦每日上限（PRD：自动进入的不拦，但计入那天的数量），服务器那边由钩子认出它放行。
 * 截止已经过了才进的（设备好几天没开），计划日期在今天之前，就是普通的过期任务，进补做。
 */
export function enterByDeadline(
  item: Item,
  ctx: DeadlineContext,
): ActionResult {
  if (item.state !== "pooled" || item.due_date === "") {
    return reject("wrong_state");
  }
  const today = todayOf(ctx);
  if (deadlineEntryDate(item.due_date, ctx.settings.due_lead_days) > today) {
    return reject("not_due");
  }
  const due = item.due_date;
  return updated(
    item,
    {
      state: "scheduled",
      planned_date: due,
      original_date: due,
      reschedule_count: 0,
      defer_streak: 0,
      rank: entryRank(
        ctx.items,
        { kind: "day", date: due },
        { id: item.id, original_date: due, pooled_at: "" },
      ),
    },
    newEvent(item.id, "schedule", ctx, today, {
      to_date: due,
      from_pool: item.pool,
    }),
  );
}
