// 全局搜索（M27）：能搜到所有池子和日程里的条目，包括已处理的（完成、放弃、拆分、归档）。
// 匹配在服务器上做（src/data/search.ts）：每个词都要出现在标题或备注里。
// 这里管两件事：输入怎么拆成词，搜出来的怎么分组。

import type { DateString } from "./dates";
import { byDayOrder, byOrder } from "./order";
import { POOLS, type Item, type Pool } from "./types";

/**
 * 输入拆成几个词：按空白分开（全角空格也算），去掉重复的（英文不分大小写）。
 * 一个词都没有就不搜。
 */
export function searchTerms(query: string): string[] {
  const seen = new Set<string>();
  const terms: string[] = [];
  for (const term of query.split(/\s+/)) {
    const key = term.toLowerCase();
    if (term === "" || seen.has(key)) continue;
    seen.add(key);
    terms.push(term);
  }
  return terms;
}

type Sorted = Pick<
  Item,
  "state" | "pool" | "planned_date" | "original_date" | "pooled_at" | "rank"
>;

/** 搜索结果的一组。 */
export type SearchSection<T> =
  /** 日程里还没处理的，计划在这一天 */
  | { kind: "day"; date: DateString; items: T[] }
  /** 还在这个池子里的 */
  | { kind: "pool"; pool: Pool; items: T[] }
  /** 已经处理掉的：完成、放弃、拆分、归档 */
  | { kind: "closed"; items: T[] };

/**
 * 搜出来的条目分组：先是日程里没处理的，按计划日期一天一组（早的在前）；
 * 再是池子里的，按池子的顺序一池一组；最后是已处理的。
 * 日程和池子的组里按列表的顺序，和它们在日程、池子里看到的一样；
 * 已处理的保持传进来的顺序（服务器按最近改动排）。空的组不返回。
 */
export function searchSections<T extends Sorted>(
  items: readonly T[],
): SearchSection<T>[] {
  const days = new Map<DateString, T[]>();
  const pools = new Map<Pool, T[]>();
  const closed: T[] = [];
  for (const item of items) {
    if (item.state === "scheduled") {
      days.set(item.planned_date, [
        ...(days.get(item.planned_date) ?? []),
        item,
      ]);
    } else if (item.state === "pooled") {
      pools.set(item.pool, [...(pools.get(item.pool) ?? []), item]);
    } else {
      closed.push(item);
    }
  }

  const sections: SearchSection<T>[] = [...days.keys()].sort().map((date) => ({
    kind: "day",
    date,
    items: days.get(date)!.sort(byDayOrder),
  }));
  for (const pool of POOLS) {
    const group = pools.get(pool);
    if (group) {
      sections.push({ kind: "pool", pool, items: group.sort(byOrder("pool")) });
    }
  }
  if (closed.length > 0) sections.push({ kind: "closed", items: closed });
  return sections;
}
