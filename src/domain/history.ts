// 查看一条的操作记录（v0.5 2.3）：这一条从新建起的每一次处理，按发生的时间先后。
// 要交代原因的那几种动作（顺延、改期、拆分、放回、放弃、续期、归档），说明事后能补写、修改，
// v0.5 以前的处理也能补。标签不能改：改了周报的数会跟着变，等于改历史。
// 操作记录只增不改，改说明是例外之一：经服务器的单独接口（pb_hooks/event_notes.pb.js），
// 带上改之前的说明，和库里的对不上就拒绝（两台设备同时改，后到的不悄悄覆盖）。规则和那里一致，由集成测试对照。

import type { DateString } from "./dates";
import { normalizeNote } from "./reason";
import type { EventAction, Pool, RejectReason } from "./types";

/** 操作记录里显示要用的字段。没填的是空字符串（和服务器返回的一样）。 */
export interface HistoryEvent {
  id: string;
  action: EventAction;
  /** 发生的时间点 */
  at: string;
  logical_date: DateString;
  from_date: DateString;
  to_date: DateString;
  from_pool: Pool | "";
  to_pool: Pool | "";
  tags: string[];
  note: string;
}

/** 要交代原因的动作：说明能补写、修改。 */
export const REASON_ACTIONS: ReadonlySet<EventAction> = new Set([
  "defer",
  "reschedule",
  "split",
  "return",
  "abandon",
  "renew",
  "archive",
]);

export function canEditNote(event: Pick<HistoryEvent, "action">): boolean {
  return REASON_ACTIONS.has(event.action);
}

/**
 * 把这条记录的说明改成 note：整理好的说明，或者为什么不行。
 * 不是要交代原因的动作不能写（wrong_state）；没选标签的，说明不能清空（reason_required，至少一样）。
 * 和原来一样时 changed 是 false，不用提交。
 */
export function noteEdit(
  event: Pick<HistoryEvent, "action" | "tags" | "note">,
  note: string,
):
  | { ok: true; note: string; changed: boolean }
  | { ok: false; reason: RejectReason } {
  if (!canEditNote(event)) return { ok: false, reason: "wrong_state" };
  const next = normalizeNote(note);
  if (next === "" && event.tags.length === 0) {
    return { ok: false, reason: "reason_required" };
  }
  return { ok: true, note: next, changed: next !== event.note };
}
