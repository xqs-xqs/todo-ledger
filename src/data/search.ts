// 全局搜索的查询（M27）。词怎么拆、结果怎么分组在 src/domain/search.ts。
import type PocketBase from "pocketbase";

import type { Item } from "../domain/types";

/** 一次最多列出几条（最近改过的在前）。再多就让人多写几个字缩小范围。 */
export const SEARCH_LIMIT = 50;

export interface SearchResult {
  /** 最近改过的在前，最多 SEARCH_LIMIT 条 */
  items: Item[];
  /** 一共匹配了几条 */
  total: number;
}

/**
 * 所有条目里（不管在池子、日程，还是已经处理掉的），每个词都出现在标题或备注里的。
 * 不搜链接：网址不明文显示，搜“com”会把带链接的全搜出来。
 * 英文不分大小写（SQLite 的 LIKE 只认英文字母的大小写）。
 */
export async function searchItems(
  pb: PocketBase,
  terms: readonly string[],
): Promise<SearchResult> {
  const params: Record<string, string> = {};
  const conditions = terms.map((term, index) => {
    params[`t${index}`] = likePattern(term);
    return `(title ~ {:t${index}} || note ~ {:t${index}})`;
  });
  const page = await pb.collection("items").getList<Item>(1, SEARCH_LIMIT, {
    filter: pb.filter(conditions.join(" && "), params),
    sort: "-updated",
  });
  return { items: page.items, total: page.totalItems };
}

/**
 * “包含这个词”的 LIKE 模式：词里的 \ % _ 都转义，两头加 %。
 * 不能把词直接交给 PocketBase 的 ~：它只在词里没有 % 时才转义并在两头补 %，
 * 有 % 时整个词原样当模式用，搜“100%”会搜出“100 分”（% 成了通配符，而且两头没补 %）。
 * 自己拼好、两头带 % 的模式，PocketBase 原样使用（转义符是 \）。见 docs/hard-problems.md。
 */
export function likePattern(term: string): string {
  return `%${term.replace(/[\\%_]/g, "\\$&")}%`;
}
