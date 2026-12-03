// 查看过去某天的查询（v0.4 2.1）：先找出和那天有关的任务，再取这几条各自的全部操作记录和编辑历史，
// 交给 src/domain/pastDay.ts 推算。不从今天一路倒推回去：每条任务一共也就几条记录，
// 翻上周和翻去年取的量差不多（量过，见 tests/pb/past-day.test.ts）。
import type PocketBase from "pocketbase";

import type { DateString } from "../domain/dates";
import type { PastEdit, PastEvent } from "../domain/pastDay";
import type { Item } from "../domain/types";

export interface PastDayData {
  items: Item[];
  events: PastEvent[];
  edits: PastEdit[];
}

/** 一次请求最多带几个 id：过滤条件写在网址里，太长了服务器和代理会拒绝 */
const IDS_PER_REQUEST = 40;

/**
 * 那天有关的条目（现在的值）和它们各自的全部操作记录、编辑历史。
 *
 * 有关的：
 * - 那天有操作记录的（新建、排期、挪进挪出、完成、处理掉）。池子里才有的动作（换池、续期、归档、
 *   新建进池子）先在服务器上去掉，别的池子里的动作（完成、放弃）由 domain 筛掉。
 * - 那天开始时排在那天、那天没动过的：后来补做时离开的（记录的原日期是那天、所属日期在以后），
 *   到现在还排在那天的，补做里补勾的（完成日期是那天：“完成”那条记录不写原日期）。
 */
export async function fetchPastDay(
  pb: PocketBase,
  date: DateString,
): Promise<PastDayData> {
  const [touched, untouched] = await Promise.all([
    pb.collection("events").getFullList<{ item: string }>({
      filter: pb.filter(
        "(logical_date = {:date} && action != 'move_pool' && action != 'renew' && action != 'archive' && (action != 'create' || to_date != ''))" +
          " || (from_date = {:date} && logical_date > {:date})",
        { date },
      ),
      fields: "item",
    }),
    pb.collection("items").getFullList<{ id: string }>({
      filter: pb.filter(
        "(state = 'scheduled' && planned_date = {:date}) || (state = 'done' && planned_date != '' && done_date = {:date})",
        { date },
      ),
      fields: "id",
    }),
  ]);
  const ids = [
    ...new Set([
      ...touched.map((row) => row.item),
      ...untouched.map((row) => row.id),
    ]),
  ];
  const parts = await Promise.all(
    chunks(ids, IDS_PER_REQUEST).map((group) => fetchByIds(pb, group)),
  );
  return {
    items: parts.flatMap((part) => part.items),
    events: parts.flatMap((part) => part.events),
    edits: parts.flatMap((part) => part.edits),
  };
}

async function fetchByIds(
  pb: PocketBase,
  ids: readonly string[],
): Promise<PastDayData> {
  const params = Object.fromEntries(ids.map((id, index) => [`id${index}`, id]));
  const anyOf = (field: string) =>
    pb.filter(
      ids.map((_, index) => `${field} = {:id${index}}`).join(" || "),
      params,
    );
  const [items, events, edits] = await Promise.all([
    pb.collection("items").getFullList<Item>({ filter: anyOf("id") }),
    pb.collection("events").getFullList<PastEvent>({
      filter: anyOf("item"),
      fields: "item,action,at,logical_date,from_date,to_date,tags,note",
    }),
    pb.collection("item_edits").getFullList<PastEdit>({
      filter: anyOf("item"),
      fields: "item,at,before",
    }),
  ]);
  return { items, events, edits };
}

function chunks<T>(rows: readonly T[], size: number): T[][] {
  const groups: T[][] = [];
  for (let start = 0; start < rows.length; start += size) {
    groups.push(rows.slice(start, start + size));
  }
  return groups;
}
