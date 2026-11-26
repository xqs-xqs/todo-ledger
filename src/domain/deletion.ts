// 删除建错的条目（v0.3，M52）。规则见 docs/PRD.md“删除建错的条目”。
// - 删掉后像没建过一样：条目和它的操作记录一起删，不选标签，周报、热力图里也就没有它。
// - 能删的是建了以后没处理过的：只有一条“新建”记录，池子里的、日程里的都算，不限时间。
//   改标题、备注、截止日期不记操作记录，所以改过字的照样能删；排期、挪过日期、换过池、完成过的不能删，用“放弃”。
// - 误放弃的：已经放弃掉、只有“新建”“放弃”两条记录的也能删（原因排行跟着少一次）。
// - 拆分出来的子任务没处理过的能单独删；原任务记着“拆分”，不能删。
// - 周期事项的那一期不单独删（单删的话周期事项还在，马上又会建出一期），删的是整条周期事项（M54）：
//   日程里没动过的那一期一起删；挪过日期的那一期、以前做完和放弃的几期留着，不再指向它（recurringDeletion）。
// - 删除由服务器在一个事务里核对、删掉（pb_hooks/deletion.pb.js），钩子里的规则和这里一致，由集成测试对照。
//   设备上用它决定显不显示“删除”。

import type { EventAction, Item } from "./types";

/** 为什么不能删。 */
export type DeleteBlocker =
  /** 周期事项的那一期：要删就删整条周期事项 */
  | "recurring_item"
  /** 处理过了（排期、挪日期、换池、完成……），不要了用“放弃” */
  | "processed";

/** 建了以后没处理过：只有一条“新建”记录，还在池子里或日程里。 */
export function isUntouched(
  item: Pick<Item, "state">,
  actions: readonly EventAction[],
): boolean {
  const open = item.state === "pooled" || item.state === "scheduled";
  return open && actions.length === 1 && actions[0] === "create";
}

/**
 * 这一条能不能删。actions 是这一条全部操作记录的动作（顺序不论）。
 * 状态要和记录对得上：只有“新建”的应该还在池子里或日程里，“新建 + 放弃”的应该是已放弃；
 * 对不上说明数据被后台改过，不删，留给后台处理。
 */
export function deleteBlocker(
  item: Pick<Item, "state" | "recurring">,
  actions: readonly EventAction[],
): DeleteBlocker | null {
  if (item.recurring !== "") return "recurring_item";
  if (isUntouched(item, actions)) return null;
  const sorted = [...actions].sort();
  const misAbandoned =
    item.state === "abandoned" &&
    sorted.length === 2 &&
    sorted[0] === "abandon" &&
    sorted[1] === "create";
  return misAbandoned ? null : "processed";
}

/** 能删。 */
export function canDelete(
  item: Pick<Item, "state" | "recurring">,
  actions: readonly EventAction[],
): boolean {
  return deleteBlocker(item, actions) === null;
}

/** 周期事项的一期和它的操作记录的动作（删整条周期事项时用）。 */
export interface Instance {
  item: Pick<Item, "id" | "state">;
  actions: readonly EventAction[];
}

/**
 * 删整条周期事项时（M54），它的各期怎么办：日程里没动过的那一期（只有新建记录）一起删（remove）；
 * 别的留着、清掉 recurring（detach）——以前做完、放弃的几期是真做过的事，挪过日期的那一期算处理过，
 * 留在日程里变成普通任务，完成时不再推下一期。
 */
export function recurringDeletion(instances: readonly Instance[]): {
  remove: string[];
  detach: string[];
} {
  const remove: string[] = [];
  const detach: string[] = [];
  for (const { item, actions } of instances) {
    (isUntouched(item, actions) ? remove : detach).push(item.id);
  }
  return { remove, detach };
}
