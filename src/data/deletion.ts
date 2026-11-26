// 删除建错的条目（v0.3，M52）：服务器在一个事务里核对、连同操作记录一起删（pb_hooks/deletion.pb.js）。
import type PocketBase from "pocketbase";

import type { EventAction } from "../domain/types";

/** 一条的全部操作记录的动作：判断能不能删（domain/deletion.ts 的 deleteBlocker）。 */
export async function fetchItemActions(
  pb: PocketBase,
  id: string,
): Promise<EventAction[]> {
  return (await fetchActionsByItem(pb, [id])).get(id) ?? [];
}

/**
 * 几条各自的全部操作记录的动作：打开“更多操作”时取那一条的，搜索结果里已放弃的那几条一次取（M53）。没有记录的条目不在结果里。
 * 只取 item、action 两个字段。
 */
export async function fetchActionsByItem(
  pb: PocketBase,
  ids: readonly string[],
): Promise<Map<string, EventAction[]>> {
  const byItem = new Map<string, EventAction[]>();
  if (ids.length === 0) return byItem;
  const filter = ids
    .map((id, index) =>
      pb.filter(`item = {:id${index}}`, { [`id${index}`]: id }),
    )
    .join(" || ");
  const events = await pb
    .collection("events")
    .getFullList<{ item: string; action: EventAction }>({
      filter,
      fields: "item,action",
    });
  for (const event of events) {
    byItem.set(event.item, [...(byItem.get(event.item) ?? []), event.action]);
  }
  return byItem;
}

/**
 * 删掉一条建错的条目和它的操作记录。别处刚处理过（不能删了）、已经删了，都按“别处改过”（stale）处理。
 */
export async function deleteItem(pb: PocketBase, id: string): Promise<void> {
  await pb.send("/api/items/delete", { method: "POST", body: { id } });
}

/**
 * 整条删掉一个周期事项（v0.3 M54）：日程里没动过的那一期一起删，别的几期留着、不再指向它（pb_hooks/deletion.js）。
 * 已经删了按“别处改过”（stale）处理。返回删了几期、留下几期。
 */
export function deleteRecurring(
  pb: PocketBase,
  id: string,
): Promise<{ removed: number; kept: number }> {
  return pb.send("/api/recurring/delete", { method: "POST", body: { id } });
}
