import type PocketBase from "pocketbase";

import type { TagUse } from "../domain/tags";
import type { Tag } from "../domain/types";

/** 全部标签，包括被合并了的（输入它的名字时要找到并进去的那个，见 domain/tags.ts）。 */
export function fetchTags(pb: PocketBase): Promise<Tag[]> {
  return pb
    .collection("tags")
    .getFullList<Tag>({ fields: "id,name,merged_into", sort: "created" });
}

/**
 * 把 from 并进 into（v0.2，M40）：服务器在一个事务里改掉历史操作记录的标签（pb_hooks/tags.pb.js）。
 * 返回改了几条操作记录。
 */
export function mergeTags(
  pb: PocketBase,
  from: string,
  into: string,
): Promise<{ events: number }> {
  return pb.send("/api/tags/merge", { method: "POST", body: { from, into } });
}

/**
 * 把被合并了的标签恢复成独立的：清掉 merged_into。合并时改过去的历史记录不回来。
 * 只能清空，不能经这里设上（钩子拦着，合并要走 mergeTags）。
 */
export async function restoreTag(pb: PocketBase, id: string): Promise<void> {
  await pb.collection("tags").update(id, { merged_into: "" });
}

/** 带标签的操作记录，只取排序要用的两个字段。 */
export function fetchTagUses(pb: PocketBase): Promise<TagUse[]> {
  return pb.collection("events").getFullList<TagUse>({
    filter: "tag != ''",
    fields: "tag,action",
  });
}
