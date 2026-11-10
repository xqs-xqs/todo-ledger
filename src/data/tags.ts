import type PocketBase from "pocketbase";

import type { TagUse } from "../domain/tags";
import type { Tag } from "../domain/types";

export function fetchTags(pb: PocketBase): Promise<Tag[]> {
  return pb
    .collection("tags")
    .getFullList<Tag>({ fields: "id,name", sort: "created" });
}

/** 带标签的操作记录，只取排序要用的两个字段。 */
export function fetchTagUses(pb: PocketBase): Promise<TagUse[]> {
  return pb.collection("events").getFullList<TagUse>({
    filter: "tag != ''",
    fields: "tag,action",
  });
}
