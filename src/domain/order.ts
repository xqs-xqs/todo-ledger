// 列表里的顺序。每条有一个存在服务器上的顺序值 rank，两台设备看到的顺序一样。
// - 显示按 rank 从小到大；rank 一样的按规则排：日程按原定日期，早的在前；池子按入池时间，新的在上。
//   再一样的保持传进来的顺序（日程的任务按创建时间取）。没排过的条目 rank 都是 0，所以就是按规则排。
// - 新进入列表的条目按规则插进去，只给它自己算 rank，不动别的条目，手动排过的顺序不会被打乱。
// - 列表里拖动一条：rank 取新位置前后两条的中间值；中间没有空了，整列按新的顺序重新编号。
// - 按规则重排：整列按规则排好，重新编号。
// 重新编号只改 rank 变了的条目。排顺序不是处理动作，不写操作记录。

import type { DateString } from "./dates";
import type { Item, ItemUpdate, Placed, Pool } from "./types";

/** 一个列表：日程里的某一天，或者某个池子。 */
export type ListRef =
  { kind: "day"; date: DateString } | { kind: "pool"; pool: Pool };

type Member = Pick<Item, "state" | "pool" | "planned_date">;
type RuleKeys = Pick<Item, "original_date" | "pooled_at">;
type Ordered = Pick<Placed, "rank" | "original_date" | "pooled_at">;
type Numbered = Pick<Item, "id" | "version" | "rank">;

/** 在不在这个列表里：某一天还没处理的任务，或者还在某个池子里的条目。 */
export function inList(item: Member, list: ListRef): boolean {
  return list.kind === "day"
    ? item.state === "scheduled" && item.planned_date === list.date
    : item.state === "pooled" && item.pool === list.pool;
}

/** 规则的先后：日程按原定日期，早的在前；池子按入池时间，新的在上。一样是 0。 */
export function byRule(
  kind: ListRef["kind"],
): (a: RuleKeys, b: RuleKeys) => number {
  return kind === "day" ? byOriginalDate : byNewerPooledAt;
}

/** 显示的先后：rank 小的在前，一样的按规则。 */
export function byOrder(
  kind: ListRef["kind"],
): (a: Ordered, b: Ordered) => number {
  const rule = byRule(kind);
  return (a, b) => a.rank - b.rank || rule(a, b);
}

/** 日程里的显示先后（不用知道入池时间）：rank 小的在前，一样的按原定日期。今天列表、“以后”也用它。 */
export function byDayOrder(
  a: Pick<Item, "rank" | "original_date">,
  b: Pick<Item, "rank" | "original_date">,
): number {
  return a.rank - b.rank || byOriginalDate(a, b);
}

/** 列表里的条目，按显示的顺序。 */
export function orderedList<T extends Member & Ordered>(
  items: readonly T[],
  list: ListRef,
): T[] {
  return items.filter((item) => inList(item, list)).sort(byOrder(list.kind));
}

/**
 * 进入列表的条目排在哪：插到第一条“按规则该排在它后面”的前面，没有就放最后。
 * 列表手动排过也一样，只给它自己算 rank，别的条目不动。
 * rank 取前后两条的中间值；中间没有空了，就和后面那条一样：一样的按规则排，正好排在那条前面。
 */
export function entryRank(
  items: readonly Placed[],
  list: ListRef,
  entering: Pick<Item, "id"> & RuleKeys,
): number {
  const listed = orderedList(
    items.filter((item) => item.id !== entering.id),
    list,
  );
  const rule = byRule(list.kind);
  const index = listed.findIndex((item) => rule(entering, item) < 0);
  const after = index === -1 ? undefined : listed[index];
  const before = index === -1 ? listed.at(-1) : listed[index - 1];
  return between(before?.rank, after?.rank) ?? after?.rank ?? 0;
}

/**
 * 列表里拖动一条：把 id 挪到第 index 位（按挪完以后的顺序数）。
 * rank 取新位置前后两条的中间值，只改这一条；中间没有空了，整列按新的顺序重新编号。
 * 位置没变、或者它不在这个列表里，返回空。
 */
export function moveWithin<T extends Placed & Numbered>(
  items: readonly T[],
  list: ListRef,
  id: string,
  index: number,
): ItemUpdate[] {
  const listed = orderedList(items, list);
  const from = listed.findIndex((item) => item.id === id);
  const moving = listed[from];
  if (!moving || from === index) return [];
  const rest = listed.filter((item) => item.id !== id);
  const target = Math.max(0, Math.min(index, rest.length));
  const rank = between(rest[target - 1]?.rank, rest[target]?.rank);
  if (rank !== null) {
    return [{ id, version: moving.version, changes: { rank } }];
  }
  return renumber([...rest.slice(0, target), moving, ...rest.slice(target)]);
}

/** 按规则重排：整列按规则排好，重新编号。已经是按规则的顺序时返回空。 */
export function sortByRule<T extends Placed & Numbered>(
  items: readonly T[],
  list: ListRef,
): ItemUpdate[] {
  return inRuleOrder(items, list) ? [] : renumber(ruleList(items, list));
}

/** 列表现在的顺序是不是就是规则的顺序（是的话“按规则重排”没有可做的）。 */
export function inRuleOrder(items: readonly Placed[], list: ListRef): boolean {
  const ruled = ruleList(items, list);
  return orderedList(items, list).every(
    (item, index) => item.id === ruled[index]?.id,
  );
}

/** 只按规则排（不看 rank），一样的保持传进来的顺序。 */
function ruleList<T extends Placed>(items: readonly T[], list: ListRef): T[] {
  return items.filter((item) => inList(item, list)).sort(byRule(list.kind));
}

/** 按给定的顺序编成 1、2、3……，只改 rank 变了的。 */
function renumber(ordered: readonly Numbered[]): ItemUpdate[] {
  return ordered.flatMap((item, index) =>
    item.rank === index + 1
      ? []
      : [{ id: item.id, version: item.version, changes: { rank: index + 1 } }],
  );
}

/**
 * 两个顺序值中间的一个。只有一边的，往外走 1；两边都没有（空列表）是 0。
 * 中间没有空了（一样，或者挨得太近、小数位用完了）返回 null。
 */
function between(before?: number, after?: number): number | null {
  if (before === undefined) return after === undefined ? 0 : after - 1;
  if (after === undefined) return before + 1;
  const middle = before + (after - before) / 2;
  return before < middle && middle < after ? middle : null;
}

function byOriginalDate(
  a: Pick<Item, "original_date">,
  b: Pick<Item, "original_date">,
): number {
  return compare(a.original_date, b.original_date);
}

function byNewerPooledAt(
  a: Pick<Item, "pooled_at">,
  b: Pick<Item, "pooled_at">,
): number {
  return compare(instant(b.pooled_at), instant(a.pooled_at));
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** 服务器返回的时间点中间是空格，本机生成的是 T，统一后再按文本比 */
function instant(time: string): string {
  return time.replace(" ", "T");
}
