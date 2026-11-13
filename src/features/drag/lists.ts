// 拖拽时条目从哪一列来、放到哪一列去，以及松手时该做哪个动作。动作本身的规则在 domain。
import type { DateString } from "@/domain/dates";
import type { Item, Pool } from "@/domain/types";

/** 看板里的一列：某一天，或者某个池子。 */
export type ListRef =
  { kind: "day"; date: DateString } | { kind: "pool"; pool: Pool };

/** 拖着的那条：条目本身和它所在的列。 */
export interface Dragged {
  item: Item;
  from: ListRef;
}

export function listKey(list: ListRef): string {
  return list.kind === "day" ? `day:${list.date}` : `pool:${list.pool}`;
}

/** 松手时做什么；null 是什么都不做。 */
export type DropIntent = "move";

/**
 * 日程里的任务拖到另一天：挪日期（到期前算调整计划，到期后算改期，要标签）。
 * 放回原来那一列什么都不做。
 */
export function dropIntent(from: ListRef, to: ListRef): DropIntent | null {
  if (listKey(from) === listKey(to)) return null;
  if (from.kind === "day" && to.kind === "day") return "move";
  return null;
}
