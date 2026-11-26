import { describe, expect, test } from "vitest";

import {
  completionRate,
  heatLevel,
  heatmap,
  heatmapRange,
  HEATMAP_WEEKS,
  type HeatmapDone,
  type HeatmapEvent,
} from "./heatmap";

// 今天是 11/26（星期四），周报那天是星期日：本周是 11/23（一）到 11/29（日）
const SUNDAY = 0;
const TODAY = "2026-11-26";

const done = (id: string, done_date: string): HeatmapDone => ({
  id,
  done_date,
});

/** 计划在 from_date、在 logical_date 那天被处理掉的一条记录 */
const event = (
  item: string,
  action: HeatmapEvent["action"],
  from_date: string,
  logical_date = from_date,
): HeatmapEvent => ({ item, action, from_date, logical_date });

const build = (
  input: { done?: HeatmapDone[]; events?: HeatmapEvent[] },
  today = TODAY,
  reportDay = SUNDAY,
) =>
  heatmap({
    today,
    reportDay,
    done: input.done ?? [],
    events: input.events ?? [],
  });

/** 找出某一天的格子 */
function day(map: ReturnType<typeof heatmap>, date: string) {
  for (const week of map)
    for (const cell of week.days) if (cell?.date === date) return cell;
  throw new Error(`热力图里没有 ${date}`);
}

describe("范围和排列", () => {
  test("26 列，最后一列是本周；每列是截至周报那天的 7 天，从星期一排到星期日", () => {
    const map = build({});
    expect(map).toHaveLength(HEATMAP_WEEKS);
    expect(map.at(-1)?.end).toBe("2026-11-29");
    expect(map[0]?.end).toBe("2026-06-07");
    expect(map[0]?.days[0]?.date).toBe("2026-06-01"); // 星期一
    expect(map[1]?.days[0]?.date).toBe("2026-06-08");
    expect(map.every((week) => week.days.length === 7)).toBe(true);
  });

  test("取数从最早那一列的第一天到今天", () => {
    expect(heatmapRange(TODAY, SUNDAY)).toEqual({
      from: "2026-06-01",
      to: TODAY,
    });
  });

  test("周报在星期三：每列是星期四到星期三，和周报的一周对齐", () => {
    const map = build({}, TODAY, 3);
    expect(map.at(-1)?.end).toBe("2026-12-02");
    expect(map.at(-1)?.days[0]?.date).toBe("2026-11-26"); // 今天是本周第一天
    expect(heatmapRange(TODAY, 3).from).toBe("2026-06-04");
  });

  test("今天之后的几天是 null，不画；今天照常有格子", () => {
    const week = build({}).at(-1)!;
    expect(week.days.map((cell) => cell?.date ?? null)).toEqual([
      "2026-11-23",
      "2026-11-24",
      "2026-11-25",
      "2026-11-26",
      null,
      null,
      null,
    ]);
  });

  test("今天就是周报那天：最后一列七天都有", () => {
    const week = build({}, "2026-11-29").at(-1)!;
    expect(week.days.every((cell) => cell !== null)).toBe(true);
  });
});

describe("每天的完成率", () => {
  test("完成 5 条、到期没做成 2 条：完成 5/7", () => {
    const map = build({
      done: ["a", "b", "c", "d", "e"].map((id) => done(id, "2026-11-24")),
      events: [
        event("f", "defer", "2026-11-24"),
        event("g", "abandon", "2026-11-24"),
      ],
    });
    expect(day(map, "2026-11-24")).toEqual({
      date: "2026-11-24",
      done: 5,
      total: 7,
      level: 3,
    });
  });

  test("那天两样都没有：留空，不算 0%", () => {
    expect(day(build({}), "2026-11-24")).toMatchObject({
      done: 0,
      total: 0,
      level: 0,
    });
  });

  test("只有没做成的：0%，是最浅的一档，不是留空", () => {
    const map = build({ events: [event("a", "defer", "2026-11-24")] });
    expect(day(map, "2026-11-24")).toMatchObject({
      done: 0,
      total: 1,
      level: 1,
    });
  });

  test("顺延、改期、拆分、放回、放弃都算到期没做成", () => {
    const actions = [
      "defer",
      "reschedule",
      "split",
      "return",
      "abandon",
    ] as const;
    const map = build({
      events: actions.map((action, n) => event(`t${n}`, action, "2026-11-24")),
    });
    expect(day(map, "2026-11-24").total).toBe(5);
  });

  test("还没到期就放弃的、到期前挪的（调整计划）不算：不是那天没做成", () => {
    const map = build({
      events: [
        event("a", "abandon", "2026-11-25", "2026-11-23"),
        event("b", "adjust", "2026-11-25", "2026-11-23"),
      ],
    });
    expect(day(map, "2026-11-25").total).toBe(0);
    expect(day(map, "2026-11-23").total).toBe(0);
  });

  test("补做里第二天才顺延的：算原计划那天", () => {
    const map = build({
      events: [event("a", "defer", "2026-11-24", "2026-11-25")],
    });
    expect(day(map, "2026-11-24").total).toBe(1);
    expect(day(map, "2026-11-25").total).toBe(0);
  });

  test("补做里补勾的：完成日期就是计划那天，算那天", () => {
    // completeTask 给过期补勾的记 done_date = 计划日期，这里只看 done_date
    const map = build({ done: [done("a", "2026-11-24")] });
    expect(day(map, "2026-11-24")).toMatchObject({ done: 1, total: 1 });
  });

  test("同一条那天被处理了几次：只算一次", () => {
    const map = build({
      events: [
        event("a", "reschedule", "2026-11-24"),
        event("a", "reschedule", "2026-11-24"),
      ],
    });
    expect(day(map, "2026-11-24").total).toBe(1);
  });

  test("那天顺延了、当天又挪回来做完：只算完成", () => {
    const map = build({
      done: [done("a", "2026-11-24")],
      events: [event("a", "defer", "2026-11-24")],
    });
    expect(day(map, "2026-11-24")).toMatchObject({ done: 1, total: 1 });
  });

  test("顺延到第二天做完：前一天没做成，第二天完成", () => {
    const map = build({
      done: [done("a", "2026-11-25")],
      events: [event("a", "defer", "2026-11-24")],
    });
    expect(day(map, "2026-11-24")).toMatchObject({ done: 0, total: 1 });
    expect(day(map, "2026-11-25")).toMatchObject({ done: 1, total: 1 });
  });

  test("范围以外的、日期空着的不算", () => {
    const map = build({
      done: [done("a", "2026-05-31"), done("b", "")],
      events: [event("c", "defer", "2026-05-31"), event("d", "defer", "")],
    });
    const total = map
      .flatMap((week) => week.days)
      .reduce((sum, cell) => sum + (cell?.total ?? 0), 0);
    expect(total).toBe(0);
  });
});

describe("分档", () => {
  test("四档：0–25%、25–50%、50–75%、75–100%，分界那一点归上面一档", () => {
    expect(heatLevel(null)).toBe(0);
    expect(heatLevel(0)).toBe(1);
    expect(heatLevel(0.24)).toBe(1);
    expect(heatLevel(0.25)).toBe(2);
    expect(heatLevel(0.49)).toBe(2);
    expect(heatLevel(0.5)).toBe(3);
    expect(heatLevel(0.74)).toBe(3);
    expect(heatLevel(0.75)).toBe(4);
    expect(heatLevel(1)).toBe(4);
  });

  test("完成率：没有要做的是 null", () => {
    expect(completionRate(0, 0)).toBeNull();
    expect(completionRate(0, 3)).toBe(0);
    expect(completionRate(3, 4)).toBe(0.75);
  });
});
