// 标签：除“完成”外每个处理动作都要交代原因，标签能选几个（v0.5）。可以当场新建；
// 列表按“这个动作下用过几次”排，不预选任何一个，免得顺手点第一个。
// 合并（v0.2，M40）：把一个标签并进另一个，历史操作记录的标签一起改过去（在服务器的钩子里，
// pb_hooks/tags.pb.js）。被并掉的标签留着、记下并进了哪个：选择器里不显示，
// 再输入它的名字时选中并进去的那个（标签名有唯一索引，也不能再建一个同名的）。
// 以后要重新单独用这个名字：恢复它（清掉 merged_into），它重新出现在选择器里；
// 合并时改过去的历史记录不回来（当时没记哪些原来是它），仍算在并进去的那个。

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

/** 没被合并的标签：选择器、合并的目标都从这里选。 */
export function activeTags(tags: readonly Tag[]): Tag[] {
  return tags.filter((tag) => !tag.merged_into);
}

/**
 * 一个标签现在算哪个：没被合并的是它自己，被合并的顺着 merged_into 找到最后那个。
 * 钩子合并时会把指向被并掉的标签的也改过去，正常只有一跳；数据坏了（指向不在的、绕成圈）就停在能找到的最后一个。
 */
export function resolveTag(tags: readonly Tag[], tag: Tag): Tag {
  const byId = new Map(tags.map((candidate) => [candidate.id, candidate]));
  let current = tag;
  const seen = new Set([current.id]);
  while (current.merged_into) {
    const next = byId.get(current.merged_into);
    if (!next || seen.has(next.id)) break;
    seen.add(next.id);
    current = next;
  }
  return current;
}

/** 被合并了的标签和它现在算哪个，按名字排：设置页列出来，能恢复成独立的。 */
export function mergedTags(tags: readonly Tag[]): { tag: Tag; into: Tag }[] {
  return tags
    .filter((tag) => tag.merged_into)
    .map((tag) => ({ tag, into: resolveTag(tags, tag) }))
    .sort((a, b) => a.tag.name.localeCompare(b.tag.name, "zh-CN"));
}

/** 合并为什么不行。 */
export type MergeBlocker =
  /** 并进自己 */
  | "same_tag"
  /** 其中一个已经被合并过了（比如另一台设备刚合并） */
  | "tag_merged";

/** 能不能把 from 并进 into。 */
export function mergeBlocker(from: Tag, into: Tag): MergeBlocker | null {
  if (from.id === into.id) return "same_tag";
  if (from.merged_into || into.merged_into) return "tag_merged";
  return null;
}

/** 每个标签一共用过几次（所有动作），合并前给人看：并掉的那个有几条记录要改。 */
export function tagUseCounts(uses: readonly TagUse[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const use of uses) counts.set(use.tag, (counts.get(use.tag) ?? 0) + 1);
  return counts;
}

/**
 * 按这个动作下的使用次数排，多的在前；次数一样按名字排。没用过的也列出来，被合并的不列。
 */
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
  return activeTags(tags).sort(
    (a, b) => countOf(b) - countOf(a) || a.name.localeCompare(b.name, "zh-CN"),
  );
}

/**
 * 用输入的名字选标签：和已有的重名就用已有的（被合并了的，用并进去的那个），否则新建一个
 * （id 由调用方先生成，和动作放进同一次提交）。名字是空的返回 null。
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
  if (existing) return { tag: resolveTag(tags, existing), create: null };
  const created = { id: newId, name: normalized };
  return { tag: created, create: created };
}

// 转成说明（v0.5 2.5）：v0.5 以前只能选标签，有些标签其实是一整句话。把它转成说明：用过它的每条记录，
// 这句话挪进说明（原来有说明的放在最前面，换行接原来的）；可以顺手挂一个短标签，换掉它，也可以不挂。
// 转完这个标签就删掉。以前并进它的标签：挂了短标签的改指向短标签，没挂的一起删掉。
// 和合并一样改的是历史记录，在服务器的钩子里一个事务做完（pb_hooks/tags.pb.js），转了不能撤回。

/** 能不能把 tag 转成说明、挂上 attach（不挂是 null）。被并掉的标签不在列表里，不能转，也不能挂。 */
export function toNoteBlocker(
  tag: Tag,
  attach: Tag | null,
): MergeBlocker | null {
  if (tag.merged_into) return "tag_merged";
  return attach ? mergeBlocker(tag, attach) : null;
}

/**
 * 转成说明后，一条用过 tag 的记录的标签和说明。标签里的 tag 换成 attach（不挂就去掉），
 * 换完重复的只留一个、位置取靠前的；说明是这句话，原来有说明的换行接在后面。
 */
export function convertedReason(
  event: { tags: readonly string[]; note: string },
  tag: Tag,
  attach: string | null,
): { tags: string[]; note: string } {
  const tags = event.tags.flatMap((id) =>
    id !== tag.id ? [id] : attach ? [attach] : [],
  );
  return {
    tags: [...new Set(tags)],
    note: event.note === "" ? tag.name : `${tag.name}\n${event.note}`,
  };
}
