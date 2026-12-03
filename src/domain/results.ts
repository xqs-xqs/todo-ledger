// 动作函数共用的小工具：今天是哪天、拼操作记录、拼结果。日程（schedule.ts）和池子（pools.ts）都用。

import { logicalDate, type DateString } from "./dates";
import type {
  ActionResult,
  ClockContext,
  EventAction,
  Item,
  ItemUpdate,
  NewEvent,
  RejectReason,
} from "./types";

export type ActionSuccess = Extract<ActionResult, { ok: true }>;

export function todayOf(ctx: ClockContext): DateString {
  return logicalDate(ctx.now, ctx.settings.day_boundary);
}

export function newEvent(
  item: string,
  action: EventAction,
  ctx: ClockContext,
  today: DateString,
  extra: Pick<
    NewEvent,
    "from_date" | "to_date" | "from_pool" | "to_pool" | "tags" | "note"
  > = {},
): NewEvent {
  return {
    item,
    action,
    at: ctx.now.toISOString(),
    logical_date: today,
    ...extra,
  };
}

/** 改一条已有条目、记一条操作记录。 */
export function updated(
  item: Pick<Item, "id" | "version">,
  changes: ItemUpdate["changes"],
  event: NewEvent,
): ActionSuccess {
  const update: ItemUpdate = { id: item.id, version: item.version, changes };
  return { ok: true, creates: [], updates: [update], events: [event] };
}

/** 几个动作合成一次提交，按传入的顺序排（池满时先腾出名额的那条排在前面）。 */
export function merged(...results: ActionSuccess[]): ActionSuccess {
  const recurringCreates = results.flatMap(
    (result) => result.recurringCreates ?? [],
  );
  const recurringUpdates = results.flatMap(
    (result) => result.recurringUpdates ?? [],
  );
  return {
    ok: true,
    creates: results.flatMap((result) => result.creates),
    updates: results.flatMap((result) => result.updates),
    events: results.flatMap((result) => result.events),
    // 周期事项的写入只有和它有关的动作才有，没有就不带这两项
    ...(recurringCreates.length > 0 && { recurringCreates }),
    ...(recurringUpdates.length > 0 && { recurringUpdates }),
  };
}

export function reject(reason: RejectReason): ActionResult {
  return { ok: false, reason };
}
