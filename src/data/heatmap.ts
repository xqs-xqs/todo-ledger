// 完成率热力图的查询（v0.3，M49）：两个只取几项字段的列表，交给 src/domain/heatmap.ts 现算。
// 不在服务器上按天汇总：6 个月压缩后只有几十 KB（量过，见 docs/milestones-archive.md 阶段 19），
// 省下的不值得 pb_hooks 多一件事、规则在钩子里再写一份。
import type PocketBase from "pocketbase";

import type { DateString } from "../domain/dates";
import type { HeatmapDone, HeatmapEvent } from "../domain/heatmap";
import { LEFTOVER_ACTIONS } from "../domain/weekly";

export interface HeatmapData {
  done: HeatmapDone[];
  events: HeatmapEvent[];
}

/**
 * from 到 to 之间（含两头）：
 * - 完成的日程任务，按完成日期；池子里直接完成的（计划日期是空的）不取。
 * - 原计划在这些日子、到期没做成的操作记录（动作和日期先在服务器上筛一遍，domain 照样按口径再筛）。
 */
export async function fetchHeatmapData(
  pb: PocketBase,
  range: { from: DateString; to: DateString },
): Promise<HeatmapData> {
  const actions = [...LEFTOVER_ACTIONS]
    .map((action) => `action = "${action}"`)
    .join(" || ");
  const [done, events] = await Promise.all([
    pb.collection("items").getFullList<HeatmapDone>({
      filter: pb.filter(
        'state = "done" && planned_date != "" && done_date >= {:from} && done_date <= {:to}',
        range,
      ),
      sort: "done_date,id",
      fields: "id,done_date",
    }),
    pb.collection("events").getFullList<HeatmapEvent>({
      filter: pb.filter(
        `from_date >= {:from} && from_date <= {:to} && from_date <= logical_date && (${actions})`,
        range,
      ),
      sort: "from_date,id",
      fields: "item,action,logical_date,from_date",
    }),
  ]);
  return { done, events };
}
