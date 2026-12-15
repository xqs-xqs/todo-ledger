import { describe, expect, test } from "vitest";
import { DEFAULT_SPLITS, SPLIT_RULES } from "@/features/pools/boardSplits";
import { gridShape } from "@/features/pools/boardColumns";
import { fitBoard } from "./fit";

describe("把可见的列都排在窗口内", () => {
  test("默认的组合看板显示两天和完整的池子，窄桌面上下排列两天", () => {
    for (const [width, dayColumns] of [
      [930, 1],
      [1050, 1],
      [1140, 2],
      [1308, 2],
      [1860, 2],
    ] as const) {
      const g = fitBoard(width, true, 10, true, DEFAULT_SPLITS);
      expect(g).toMatchObject({ columns: 5, rows: 2, dayColumns });
      const unit =
        (width - (5 + dayColumns) * g.gap - g.dayWidth - g.ideaWidth) / 5;
      expect(unit).toBeGreaterThanOrEqual(115);
      expect(g.ideaWidth).toBeGreaterThan(unit);
      expect(g.dayWidth / dayColumns).toBeGreaterThan(unit);
    }
  });
  test("给触屏常驻按钮留出一列文字的宽度，也同时显示两天", () => {
    expect(
      fitBoard(1150, true, 10, true, DEFAULT_SPLITS, true).dayColumns,
    ).toBe(1);
    expect(
      fitBoard(1308, true, 10, true, DEFAULT_SPLITS, true).dayColumns,
    ).toBe(2);
  });
  test("只保留灵感或只保留一个池子时不留无用空列", () => {
    for (const idea of [true, false]) {
      const g = fitBoard(1300, idea, Number(!idea), false, DEFAULT_SPLITS);
      expect(g.tracks).toBe("minmax(0,1fr)");
      expect(g.dayWidth).toBe(0);
    }
  });
  test.each([true, false])(
    "任意合法列数和分隔线极值均留有显示标题的空间，组合=%s",
    (combo) => {
      let min = Infinity;
      for (const width of [
        930, 1000, 1139, 1140, 1240, 1308, 1499, 1500, 1820, 2500,
      ]) {
        for (const idea of [true, false]) {
          for (let visible = idea ? 0 : 1; visible <= 10; visible++) {
            const { columns, rows } = gridShape(visible);
            for (const spot of ["min", "default", "max"] as const)
              for (const pos of ["min", "default", "max"] as const) {
                const g = fitBoard(width, idea, visible, combo, {
                  idea: SPLIT_RULES.idea[spot],
                  combo: SPLIT_RULES.combo[pos],
                  rows: 0.5,
                });
                if (
                  g.columns !== columns ||
                  g.rows !== rows ||
                  !g.tracks ||
                  /NaN|Infinity|-\d+px/u.test(g.tracks)
                )
                  throw new Error(JSON.stringify(g));
                const gapWidth =
                  (Number(idea) + columns + g.dayColumns - 1) * g.gap;
                const center = width - g.ideaWidth - g.dayWidth - gapWidth;
                if (idea) min = Math.min(min, g.ideaWidth);
                if (combo) min = Math.min(min, g.dayWidth / g.dayColumns);
                if (columns) min = Math.min(min, center / columns);
                else if (Math.abs(center) > 0.01)
                  throw new Error(JSON.stringify(g));
              }
          }
        }
      }
      expect(min).toBeGreaterThan(90);
    },
  );
});
