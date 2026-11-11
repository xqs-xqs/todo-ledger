import type PocketBase from "pocketbase";

import type { DateString } from "../domain/dates";
import type { Item } from "../domain/types";

/**
 * 日程里还没处理的全部任务（过期的、今天的、以后的），加上今天完成的日程任务。
 * 今天列表从里面挑；数某天的名额也要用到以后的日子，所以一起取。按创建时间排。
 * 池子里直接完成的没有计划日期，不取。
 */
export function fetchActiveItems(
  pb: PocketBase,
  today: DateString,
): Promise<Item[]> {
  return pb.collection("items").getFullList<Item>({
    filter: pb.filter(
      "state = 'scheduled' || (state = 'done' && planned_date != '' && done_date = {:today})",
      { today },
    ),
    sort: "created",
  });
}

/** 池子里的全部条目（各池一起取，数名额、列最旧几条都要用）。池子的列表在 domain 里排。 */
export function fetchPoolItems(pb: PocketBase): Promise<Item[]> {
  return pb.collection("items").getFullList<Item>({
    filter: "state = 'pooled'",
    sort: "-pooled_at",
  });
}
