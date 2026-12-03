// 拖拽时条目从哪一列来、放到哪一列去，以及松手时该做哪个动作。动作本身的规则在 domain。
import type { ListRef } from "@/domain/order";
import type { Item, Recurring } from "@/domain/types";

/** 看板里的一列就是 domain 里的一个列表：某一天，或者某个池子。 */
export type { ListRef };

/**
 * 拖着的东西从哪来：某个列表，或者周期事项那一列（v0.5 1.7）。
 * 周期事项按到期日排，不是能排顺序的列表，只能拖进某一天（提前安排）。
 */
export type DragSource = ListRef | { kind: "recurring" };

/** 拖着的那条：条目本身和它所在的列；或者一条周期事项（组合视图里拖进今天、明天）。 */
export type Dragged =
  | { item: Item; from: ListRef }
  | { recurring: Recurring; from: { kind: "recurring" } };

export function listKey(list: DragSource): string {
  switch (list.kind) {
    case "day":
      return `day:${list.date}`;
    case "pool":
      return `pool:${list.pool}`;
    case "recurring":
      return "recurring";
  }
}

/** 拖着的那条叫什么（拖着走的卡片上写它） */
export function draggedTitle(dragged: Dragged): string {
  return "item" in dragged ? dragged.item.title : dragged.recurring.name;
}

/** 松手时做什么；null 是什么都不做。 */
export type DropIntent =
  "reorder" | "move" | "schedule" | "move_pool" | "schedule_recurring";

/**
 * - 在原来那一列里：排顺序。
 * - 日程里的任务拖到另一天：挪日期（到期前算调整计划，到期后算改期，要标签）。
 * - 池子里的条目拖到某一天：排进那天，和“安排到”一样。
 * - 池子里的条目拖到另一个池子：换池，满了一进一出。
 * - 日程里的任务拖到池子：不做。放回要选标签，而且只能回它来的那个池子，
 *   拖到哪一列都回同一个地方会让人误会；放回用“更多操作”。
 * - 周期事项拖到某一天：提前安排这一期（v0.5 1.7）；拖到池子不做。
 */
export function dropIntent(from: DragSource, to: ListRef): DropIntent | null {
  if (from.kind === "recurring") {
    return to.kind === "day" ? "schedule_recurring" : null;
  }
  if (listKey(from) === listKey(to)) return "reorder";
  if (from.kind === "day") return to.kind === "day" ? "move" : null;
  return to.kind === "day" ? "schedule" : "move_pool";
}
