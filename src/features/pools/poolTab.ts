// 手机上按池子分页的标签：十个池子，最后加一个周期事项（v0.2，不是池子，没有名额）。
import { isPool, type Pool } from "@/domain/types";

export const RECURRING_TAB = "recurring";

export type PoolTab = Pool | typeof RECURRING_TAB;

/** 本机存的“停在哪个标签”认不认（可能是旧的或坏的）。 */
export function isPoolTab(value: unknown): value is PoolTab {
  return value === RECURRING_TAB || isPool(value);
}

/** 宽屏上停在哪个池子自己的一页（v0.5 1.6），null 是在看板上。 */
export function isPoolTabOrNull(value: unknown): value is PoolTab | null {
  return value === null || isPoolTab(value);
}
