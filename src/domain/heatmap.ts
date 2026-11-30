// 完成率热力图（v0.3，M49）：周报页最上面，一眼看完过去 6 个月每天做得怎么样。不另外存，每次现算。
// - 每天的完成率 = 那天完成的 ÷（那天完成的 + 那天到期没做成的）。
// - 完成的：日程里的任务，按完成日期（done_date）归那天。补做里补勾的完成日期本来就记在计划那天
//   （schedule.ts 的 completeTask），所以算计划那天；操作记录里“完成”那条的所属日期是补勾那天，
//   也没记原来计划在哪天，这里不用它。池子里直接完成的没有计划日期，不算：它不是日程上的承诺。
//   取消完成了的状态不是已完成，自然不算。
// - 到期没做成的：和周报的“每天剩几条”同一个口径（weekly.ts 的 isLeftover），归原计划那天，
//   同一条一天只算一次。那天没做成、当天又挪回来做完了的，只算完成。
// - 那天两样都没有的留空，不算 0%。
// - 一列一周、一行一个星期几，和周报的一周对齐：每一列是截至“周报在星期几”那天的 7 天。
// - 分档是画法，不是规则的阈值，不进设置（和周报“拖延最久列 5 条”同理）。

import { addDays, type DateString } from "./dates";
import { isLeftover, weekEndOf, weekStartOf, type WeekEvent } from "./weekly";

/** 画几周：26 周是 182 天，约 6 个月。版面，不进设置。 */
export const HEATMAP_WEEKS = 26;

/** 日程里完成的任务：计划日期不是空的、状态是已完成。 */
export interface HeatmapDone {
  id: string;
  done_date: DateString;
}

/** 热力图用到的操作记录字段（只要“到期没做成”的那几种） */
export type HeatmapEvent = Pick<
  WeekEvent,
  "item" | "action" | "logical_date" | "from_date"
>;

/** 格子的深浅：0 是留空（底色），1–4 是四档（0–25%、25–50%、50–75%、75–100%） */
export type HeatLevel = 0 | 1 | 2 | 3 | 4;

export interface HeatmapDay {
  date: DateString;
  /** 那天完成了几条 */
  done: number;
  /** 完成的加到期没做成的 */
  total: number;
  level: HeatLevel;
}

export interface HeatmapWeek {
  /** 这一周的最后一天（周报那天） */
  end: DateString;
  /** 七天，从早到晚；今天之后的是 null（还没到，不画） */
  days: (HeatmapDay | null)[];
}

/** 从早到晚 HEATMAP_WEEKS 列，最后一列是本周 */
export type Heatmap = HeatmapWeek[];

/**
 * 要取哪些日子的数据：从最早那一列的第一天到今天。
 * 完成的按完成日期、到期没做成的按原计划那天（from_date）在这个范围里取。
 */
export function heatmapRange(
  today: DateString,
  reportDay: number,
): { from: DateString; to: DateString } {
  const end = weekEndOf(today, reportDay);
  return {
    from: weekStartOf(addDays(end, -7 * (HEATMAP_WEEKS - 1))),
    to: today,
  };
}

/** 完成率；那天两样都没有是 null（留空）。 */
export function completionRate(done: number, total: number): number | null {
  return total === 0 ? null : done / total;
}

/** 完成率落在哪一档：0–25% 是 1，25–50% 是 2，50–75% 是 3，75–100% 是 4；分界那一点归上面一档。 */
export function heatLevel(rate: number | null): HeatLevel {
  if (rate === null) return 0;
  if (rate < 0.25) return 1;
  if (rate < 0.5) return 2;
  if (rate < 0.75) return 3;
  return 4;
}

function add(map: Map<DateString, Set<string>>, date: DateString, id: string) {
  let ids = map.get(date);
  if (!ids) map.set(date, (ids = new Set()));
  ids.add(id);
}

/**
 * 过去 HEATMAP_WEEKS 周每天的完成率。
 * done 是 heatmapRange 里完成的日程任务，events 是那些日子的操作记录（多给了也没关系，按口径筛）。
 */
export function heatmap(input: {
  today: DateString;
  reportDay: number;
  done: readonly HeatmapDone[];
  events: readonly HeatmapEvent[];
}): Heatmap {
  const { today, reportDay } = input;
  const { from } = heatmapRange(today, reportDay);
  const inRange = (date: DateString) =>
    date !== "" && date >= from && date <= today;

  const completed = new Map<DateString, Set<string>>();
  for (const item of input.done) {
    if (inRange(item.done_date)) add(completed, item.done_date, item.id);
  }
  const missed = new Map<DateString, Set<string>>();
  for (const event of input.events) {
    if (!isLeftover(event) || !inRange(event.from_date)) continue;
    // 那天没做成、当天又挪回来做完了的，只算完成
    if (completed.get(event.from_date)?.has(event.item)) continue;
    add(missed, event.from_date, event.item);
  }

  const weeks: Heatmap = [];
  for (let column = 0; column < HEATMAP_WEEKS; column++) {
    const start = addDays(from, 7 * column);
    const days: (HeatmapDay | null)[] = [];
    for (let row = 0; row < 7; row++) {
      const date = addDays(start, row);
      if (date > today) {
        days.push(null);
        continue;
      }
      const done = completed.get(date)?.size ?? 0;
      const total = done + (missed.get(date)?.size ?? 0);
      days.push({
        date,
        done,
        total,
        level: heatLevel(completionRate(done, total)),
      });
    }
    weeks.push({ end: addDays(start, 6), days });
  }
  return weeks;
}
