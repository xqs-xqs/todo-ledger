// 一条的操作记录（v0.5 2.3）：显示、补写说明。
import type PocketBase from "pocketbase";

import type { HistoryEvent } from "../domain/history";

const FIELDS =
  "id,action,at,logical_date,from_date,to_date,from_pool,to_pool,tags,note";

/** 这一条的全部操作记录，按发生的时间先后（同一时间按存进去的先后）。 */
export function fetchItemHistory(
  pb: PocketBase,
  item: string,
): Promise<HistoryEvent[]> {
  return pb.collection("events").getFullList<HistoryEvent>({
    filter: pb.filter("item = {:item}", { item }),
    sort: "at,created",
    fields: FIELDS,
  });
}

/**
 * 改一条记录的说明（pb_hooks/event_notes.pb.js）。before 是改之前看到的说明：
 * 别处刚改过时服务器拒绝（409，按“别处已经改过”处理），不悄悄覆盖。
 */
export async function saveEventNote(
  pb: PocketBase,
  input: { id: string; note: string; before: string },
): Promise<void> {
  await pb.send("/api/events/note", { method: "POST", body: input });
}
