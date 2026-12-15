import type { ListRef } from "./order";
import { addToPool } from "./pools";
import { createTask } from "./schedule";
import type {
  ActionContext,
  ActionResult,
  NewEvent,
  NewItem,
  PoolContext,
} from "./types";

export function nonEmptyLines(value: string) {
  return value
    .split(/\r\n|\n|\r/)
    .map((line) => line.trim())
    .filter(Boolean);
}

/** 逐行走原来的新建动作，上一行也占名额、参与排序。任何一行不通过就不提交整组。 */
export function createLines(
  lines: readonly { id: string; title: string }[],
  list: ListRef,
  context: ActionContext & PoolContext,
): ActionResult {
  const items = [...context.items];
  const creates: NewItem[] = [];
  const events: NewEvent[] = [];
  for (const line of lines) {
    const ctx = { ...context, items };
    const result =
      list.kind === "day"
        ? createTask({ ...line, date: list.date }, ctx)
        : addToPool({ ...line, pool: list.pool }, ctx);
    if (!result.ok) return result;
    creates.push(...result.creates);
    events.push(...result.events);
    for (const item of result.creates)
      items.push({ ...item, pooled_at: item.pooled_at ?? "" });
  }
  return { ok: true, creates, events, updates: [] };
}
