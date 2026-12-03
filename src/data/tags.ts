import type PocketBase from "pocketbase";

import type { TagUse } from "../domain/tags";
import type { NewTag, Tag } from "../domain/types";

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
 * 把一个标签转成说明（v0.5 2.5）：服务器在一个事务里改掉用过它的操作记录、删掉它（pb_hooks/tags.pb.js）。
 * attach 是挂上的短标签（和 pickTagByName 返回的一样），不挂是 null；当场新建的（create）和转一起建。
 * 返回改了几条操作记录。
 */
export function convertTagToNote(
  pb: PocketBase,
  tag: string,
  attach: { tag: Tag; create: NewTag | null } | null,
): Promise<{ events: number }> {
  return pb.send("/api/tags/to-note", {
    method: "POST",
    body: {
      tag,
      attach: attach?.tag.id ?? "",
      ...(attach?.create && { name: attach.create.name }),
    },
  });
}

/**
 * 把被合并了的标签恢复成独立的：清掉 merged_into。合并时改过去的历史记录不回来。
 * 只能清空，不能经这里设上（钩子拦着，合并要走 mergeTags）。
 */
export async function restoreTag(pb: PocketBase, id: string): Promise<void> {
  await pb.collection("tags").update(id, { merged_into: "" });
}

/**
 * 标签的每次使用：带标签的操作记录只取排序要用的两个字段，一条记录选了几个标签就拆成几次（v0.5）。
 * 拆开再给 domain，存在本机的快照（snapshot.ts）也还是 v0.5 以前那样一次一个标签，更新后没网时照样能读。
 */
export async function fetchTagUses(pb: PocketBase): Promise<TagUse[]> {
  const rows = await pb
    .collection("events")
    .getFullList<{ tags: string[]; action: TagUse["action"] }>({
      filter: "tags:length > 0",
      fields: "tags,action",
    });
  return rows.flatMap(({ tags, action }) =>
    tags.map((tag) => ({ tag, action })),
  );
}
