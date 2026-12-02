// 进度（v0.4 1.6）：有数量指标的事（“投 20 份简历”）挂一个目标数和已完成数，只用来一眼看出做到哪了。
// 改数字是编辑，不是处理动作：不要标签、不写操作记录、不进周报；填满了不自动完成。
// 目标数是 0 就是没设进度。已完成数可以超过目标数（21 / 20，进度条满格）。
import type { Item, RejectReason } from "./types";

/** 两个数都只收非负整数，目标数要么不设（0）要么至少 1：不合法是 invalid_progress。 */
export function checkProgress(
  target: number,
  done: number,
): RejectReason | null {
  const valid = (value: number) => Number.isSafeInteger(value) && value >= 0;
  return valid(target) && valid(done) ? null : "invalid_progress";
}

/**
 * 编辑后的两个数：没给的用原来的；目标数清空（0）时已完成数一起清空，
 * 不然以后再设目标数时冒出一个很久以前的已完成数。
 */
export function nextProgress(
  item: Pick<Item, "target_count" | "done_count">,
  input: { target_count?: number; done_count?: number },
): { target_count: number; done_count: number } {
  const target = input.target_count ?? item.target_count;
  const done = target === 0 ? 0 : (input.done_count ?? item.done_count);
  return { target_count: target, done_count: done };
}

/** 进度条填满几成（0–1），超过目标的算满格；没设进度是 null（卡片上不显示）。 */
export function progressRatio(
  item: Pick<Item, "target_count" | "done_count">,
): number | null {
  if (item.target_count <= 0) return null;
  return Math.min(item.done_count / item.target_count, 1);
}
