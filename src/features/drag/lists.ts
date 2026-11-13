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
export type DropIntent = "move" | "schedule" | "move_pool";

/**
 * - 日程里的任务拖到另一天：挪日期（到期前算调整计划，到期后算改期，要标签）。
 * - 池子里的条目拖到某一天：排进那天，和“安排到”一样。
 * - 池子里的条目拖到另一个池子：换池，满了一进一出。
 * - 日程里的任务拖到池子：不做。放回要选标签，而且只能回它来的那个池子，
 *   拖到哪一列都回同一个地方会让人误会；放回用“更多操作”。
 * - 放回原来那一列什么都不做。
 */
export function dropIntent(from: ListRef, to: ListRef): DropIntent | null {
  if (listKey(from) === listKey(to)) return null;
  if (from.kind === "day") return to.kind === "day" ? "move" : null;
  return to.kind === "day" ? "schedule" : "move_pool";
}
