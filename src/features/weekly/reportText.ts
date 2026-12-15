import { copy } from "@/copy";
import type { Leftover, PoolFlow } from "@/domain/weekly";

/** 本周有进出，或者过去几周有：都是 0 的池子不列 */
export function hasFlow(flow: PoolFlow): boolean {
  return [
    flow.added,
    flow.digested,
    flow.averageAdded ?? 0,
    flow.averageDigested ?? 0,
  ].some((value) => value > 0);
}

/** “每天剩几条”右边：怎么处理的、选的标签；只写了说明的只写怎么处理的（说明在下一行） */
export function leftoverReason(left: Leftover): string {
  const { weekly } = copy;
  const names = left.tagNames.filter((name) => name !== "").join("、");
  const action = weekly.actions[left.action] ?? "";
  if (names !== "") return `${action} · ${names}`;
  return left.note !== "" ? action : `${action} · ${weekly.noTag}`;
}
