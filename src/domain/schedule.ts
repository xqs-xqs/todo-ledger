// 日程动作：新建、排期、挪日期（调整计划 / 改期）、完成、取消完成、放弃，以及每日上限。
// 每个动作返回一组一起提交的写入（条目 + 操作记录），或者拒绝原因。

import { isValidDate, logicalDate, type DateString } from "./dates";
import type {
  ActionContext,
  ActionResult,
  EventAction,
  Item,
  ItemUpdate,
  NewEvent,
  NewItem,
  RejectReason,
} from "./types";

type Countable = Pick<Item, "state" | "planned_date">;

/** 某天占了几个名额：计划日期正好是那天、还没处理的任务。 */
export function countOnDay(items: readonly Countable[], date: DateString) {
  return items.filter(
    (item) => item.state === "scheduled" && item.planned_date === date,
  ).length;
}

/** 那天是否已经到每日上限。 */
export function isDayFull(
  items: readonly Countable[],
  date: DateString,
  dailyLimit: number,
): boolean {
  return countOnDay(items, date) >= dailyLimit;
}

/** 现在挪这条任务算什么：原定日期还没到是调整计划，到了或过了是改期。 */
export function moveKind(
  item: Pick<Item, "original_date">,
  today: DateString,
): "adjust" | "reschedule" {
  return today < item.original_date ? "adjust" : "reschedule";
}

/** 直接新建一条日程任务。它的“家”是待安排池。 */
export function createTask(
  input: { id: string; title: string; date: DateString },
  ctx: ActionContext,
): ActionResult {
  const title = input.title.trim();
  if (title === "") return reject("empty_title");
  const today = todayOf(ctx);
  const reason = checkTargetDate(input.date, today, ctx);
  if (reason) return reject(reason);

  const item: NewItem = {
    id: input.id,
    pool: "unscheduled",
    state: "scheduled",
    title,
    planned_date: input.date,
    original_date: input.date,
  };
  const event = newEvent(item.id, "create", ctx, today, {
    to_date: input.date,
  });
  return { ok: true, creates: [item], updates: [], events: [event] };
}

/** 把池子里的条目排进某一天：原定日期、改期次数、连续顺延次数都重新算。 */
export function scheduleItem(
  item: Item,
  input: { date: DateString },
  ctx: ActionContext,
): ActionResult {
  if (item.state !== "pooled") return reject("wrong_state");
  const today = todayOf(ctx);
  const reason = checkTargetDate(input.date, today, ctx);
  if (reason) return reject(reason);

  return updated(
    item,
    {
      state: "scheduled",
      planned_date: input.date,
      original_date: input.date,
      reschedule_count: 0,
      defer_streak: 0,
    },
    newEvent(item.id, "schedule", ctx, today, { to_date: input.date }),
  );
}

/**
 * 把日程里的任务挪到另一天。
 * 原定日期还没到：调整计划，原定日期跟着变，不要标签。
 * 到了或过了：改期，改期次数 +1，连续顺延次数清零，要标签。
 */
export function moveTask(
  item: Item,
  input: { date: DateString; tag?: string },
  ctx: ActionContext,
): ActionResult {
  if (item.state !== "scheduled") return reject("wrong_state");
  if (input.date === item.planned_date) return reject("same_date");
  const today = todayOf(ctx);
  const reason = checkTargetDate(input.date, today, ctx);
  if (reason) return reject(reason);

  const dates = { from_date: item.planned_date, to_date: input.date };
  if (moveKind(item, today) === "adjust") {
    return updated(
      item,
      { planned_date: input.date, original_date: input.date },
      newEvent(item.id, "adjust", ctx, today, dates),
    );
  }

  if (!input.tag) return reject("tag_required");
  return updated(
    item,
    {
      planned_date: input.date,
      reschedule_count: item.reschedule_count + 1,
      defer_streak: 0,
    },
    newEvent(item.id, "reschedule", ctx, today, { ...dates, tag: input.tag }),
  );
}

/** 完成一条日程任务，记下完成那天。不要标签。 */
export function completeTask(item: Item, ctx: ActionContext): ActionResult {
  if (item.state !== "scheduled") return reject("wrong_state");
  const today = todayOf(ctx);
  return updated(
    item,
    { state: "done", done_date: today },
    newEvent(item.id, "complete", ctx, today),
  );
}

/** 取消完成：回到原来的计划日期，清掉完成日期。这是纠错，不受每日上限拦截。 */
export function uncompleteTask(item: Item, ctx: ActionContext): ActionResult {
  if (item.state !== "done" || item.planned_date === "") {
    return reject("wrong_state");
  }
  return updated(
    item,
    { state: "scheduled", done_date: "" },
    newEvent(item.id, "uncomplete", ctx, todayOf(ctx)),
  );
}

/** 放弃：关闭，不再出现。要标签。计划日期留着，记录里写上原来排在哪天。 */
export function abandonTask(
  item: Item,
  input: { tag?: string },
  ctx: ActionContext,
): ActionResult {
  if (item.state !== "scheduled") return reject("wrong_state");
  if (!input.tag) return reject("tag_required");
  return updated(
    item,
    { state: "abandoned" },
    newEvent(item.id, "abandon", ctx, todayOf(ctx), {
      from_date: item.planned_date,
      tag: input.tag,
    }),
  );
}

function todayOf(ctx: ActionContext): DateString {
  return logicalDate(ctx.now, ctx.settings.day_boundary);
}

/** 新建、排期、挪动共用：目标日期不能早于今天，也不能已经满了。 */
function checkTargetDate(
  date: DateString,
  today: DateString,
  ctx: ActionContext,
): RejectReason | null {
  if (!isValidDate(date)) return "invalid_date";
  if (date < today) return "past_date";
  if (isDayFull(ctx.items, date, ctx.settings.daily_limit)) return "day_full";
  return null;
}

function newEvent(
  item: string,
  action: EventAction,
  ctx: ActionContext,
  today: DateString,
  extra: Pick<NewEvent, "from_date" | "to_date" | "tag"> = {},
): NewEvent {
  return {
    item,
    action,
    at: ctx.now.toISOString(),
    logical_date: today,
    ...extra,
  };
}

function updated(
  item: Item,
  changes: ItemUpdate["changes"],
  event: NewEvent,
): ActionResult {
  const update: ItemUpdate = { id: item.id, version: item.version, changes };
  return { ok: true, creates: [], updates: [update], events: [event] };
}

function reject(reason: RejectReason): ActionResult {
  return { ok: false, reason };
}
