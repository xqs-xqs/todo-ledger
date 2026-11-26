// 删除建错的条目（v0.3，M52）：服务器在一个事务里核对、连同操作记录一起删（pb_hooks/deletion.pb.js）。
import type PocketBase from "pocketbase";

import type { EventAction } from "../domain/types";

/** 一条的全部操作记录的动作：判断能不能删（domain/deletion.ts 的 deleteBlocker）。只取这一个字段。 */
export async function fetchItemActions(
  pb: PocketBase,
  id: string,
): Promise<EventAction[]> {
  const events = await pb.collection("events").getFullList<{
    action: EventAction;
  }>({ filter: pb.filter("item = {:id}", { id }), fields: "action" });
  return events.map((event) => event.action);
}

/**
 * 删掉一条建错的条目和它的操作记录。别处刚处理过（不能删了）、已经删了，都按“别处改过”（stale）处理。
 */
export async function deleteItem(pb: PocketBase, id: string): Promise<void> {
  await pb.send("/api/items/delete", { method: "POST", body: { id } });
}
