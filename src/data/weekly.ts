// 周报的查询（M38）：一次取全几周的操作记录，连同它们指向的条目（标题、池子、状态这几项）。
// 周报不另外存，每次从这里取回来现算（src/domain/weekly.ts）。
import type PocketBase from "pocketbase";

import type { DateString } from "../domain/dates";
import type { WeekEvent, WeekItem } from "../domain/weekly";

const EVENT_FIELDS = [
  "item",
  "action",
  "logical_date",
  "from_date",
  "from_pool",
  "to_pool",
  "tags",
  "note",
] as const;
const ITEM_FIELDS = [
  "id",
  "title",
  "pool",
  "state",
  "original_date",
  "pooled_at",
] as const;

/** 服务器返回的一条：记录的字段，加上展开的条目 */
type EventRow = WeekEvent & { expand?: { item?: WeekItem } };

export interface WeekData {
  /** 按发生时间从早到晚 */
  events: WeekEvent[];
  /** 这些记录指向的条目，一条只出现一次 */
  items: WeekItem[];
}

/**
 * 所属日期在 from 到 to 之间（含两头）的操作记录。条目随记录一起展开，只取周报要的几项；
 * 同一条目的字段在每条记录里重复，压缩后几乎不占流量（量过，见 docs/milestones-archive.md 阶段 13）。
 */
export async function fetchWeekData(
  pb: PocketBase,
  range: { from: DateString; to: DateString },
): Promise<WeekData> {
  const rows = await pb.collection("events").getFullList<EventRow>({
    filter: pb.filter(
      "logical_date >= {:from} && logical_date <= {:to}",
      range,
    ),
    sort: "at,created",
    expand: "item",
    fields: [
      ...EVENT_FIELDS,
      ...ITEM_FIELDS.map((field) => `expand.item.${field}`),
    ].join(","),
  });
  const items = new Map<string, WeekItem>();
  const events = rows.map(({ expand, ...event }) => {
    if (expand?.item) items.set(expand.item.id, expand.item);
    return event;
  });
  return { events, items: [...items.values()] };
}

/** 最早一条操作记录的所属日期：周报最早能翻到它那一周。还没有记录是 null。 */
export async function fetchFirstEventDate(
  pb: PocketBase,
): Promise<DateString | null> {
  const page = await pb
    .collection("events")
    .getList<Pick<WeekEvent, "logical_date">>(1, 1, {
      sort: "logical_date",
      fields: "logical_date",
      skipTotal: true,
    });
  return page.items[0]?.logical_date ?? null;
}
