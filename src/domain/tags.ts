// 标签：除“完成”外每个处理动作都要选一个。可以当场新建；
// 列表按“这个动作下用过几次”排，不预选任何一个，免得顺手点第一个。

import type { EventAction, NewTag, Tag } from "./types";

/** 操作记录里和排序有关的两个字段 */
export interface TagUse {
  tag: string;
  action: EventAction;
}

/** 标签名：去掉首尾空白，中间连续的空白合成一个空格。 */
export function normalizeTagName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

/** 按这个动作下的使用次数排，多的在前；次数一样按名字排。没用过的也列出来。 */
export function rankTags(
  tags: readonly Tag[],
  uses: readonly TagUse[],
  action: EventAction,
): Tag[] {
  const counts = new Map<string, number>();
  for (const use of uses) {
    if (use.action === action) {
      counts.set(use.tag, (counts.get(use.tag) ?? 0) + 1);
    }
  }
  const countOf = (tag: Tag) => counts.get(tag.id) ?? 0;
  return [...tags].sort(
    (a, b) => countOf(b) - countOf(a) || a.name.localeCompare(b.name, "zh-CN"),
  );
}

/**
 * 用输入的名字选标签：和已有的重名就用已有的，否则新建一个（id 由调用方先生成，
 * 和动作放进同一次提交）。名字是空的返回 null。
 */
export function pickTagByName(
  name: string,
  tags: readonly Tag[],
  newId: string,
): { tag: Tag; create: NewTag | null } | null {
  const normalized = normalizeTagName(name);
  if (normalized === "") return null;
  const existing = tags.find(
    (tag) => normalizeTagName(tag.name) === normalized,
  );
  if (existing) return { tag: existing, create: null };
  const created = { id: newId, name: normalized };
  return { tag: created, create: created };
}
