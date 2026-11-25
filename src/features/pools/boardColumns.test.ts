import { describe, expect, test } from "vitest";

import {
  canHide,
  DEFAULT_GRID_ORDER,
  DEFAULT_LAYOUT,
  gridShape,
  isDefaultLayout,
  moveColumn,
  normalizeLayout,
  overviewPools,
  toggleColumn,
  visibleGrid,
  type ColumnLayout,
} from "./boardColumns";

describe("normalizeLayout：整理本机存的值", () => {
  test("没存过、形状不对，用默认", () => {
    expect(normalizeLayout(undefined)).toEqual(DEFAULT_LAYOUT);
    expect(normalizeLayout(null)).toEqual(DEFAULT_LAYOUT);
    expect(normalizeLayout("pools")).toEqual(DEFAULT_LAYOUT);
    expect(normalizeLayout({ order: "video" })).toEqual(DEFAULT_LAYOUT);
    expect(normalizeLayout({ order: [] })).toEqual(DEFAULT_LAYOUT);
  });

  test("存的顺序照用；不认识的去掉，重复的留第一个，没存到的列接在最后", () => {
    const layout = normalizeLayout({
      order: ["buy", "calendar", "video", "buy", "idea", "recurring"],
      hidden: ["question", "question", "calendar"],
    });
    expect(layout.order).toEqual([
      "buy",
      "video",
      "recurring",
      "unscheduled",
      "question",
      "ponder",
      "ask_ai",
      "answer",
      "article",
      "want",
    ]);
    expect(layout.hidden).toEqual(["question"]);
  });

  test("灵感能存成隐藏，但不进格子的顺序", () => {
    const layout = normalizeLayout({ order: ["idea"], hidden: ["idea"] });
    expect(layout.order).toEqual(DEFAULT_GRID_ORDER);
    expect(layout.hidden).toEqual(["idea"]);
  });

  test("全都隐藏了（坏数据）等于没隐藏", () => {
    const layout = normalizeLayout({
      order: DEFAULT_GRID_ORDER,
      hidden: ["idea", ...DEFAULT_GRID_ORDER],
    });
    expect(layout.hidden).toEqual([]);
  });
});

describe("隐藏和显示", () => {
  test("隐藏后再点一次显示回来", () => {
    const hidden = toggleColumn(DEFAULT_LAYOUT, "video");
    expect(hidden.hidden).toEqual(["video"]);
    expect(visibleGrid(hidden)).not.toContain("video");
    expect(toggleColumn(hidden, "video").hidden).toEqual([]);
  });

  test("至少留一列：最后一列不能隐藏", () => {
    let layout: ColumnLayout = DEFAULT_LAYOUT;
    for (const id of ["idea", ...DEFAULT_GRID_ORDER.slice(1)] as const) {
      layout = toggleColumn(layout, id);
    }
    expect(visibleGrid(layout)).toEqual(["unscheduled"]);
    expect(canHide(layout, "unscheduled")).toBe(false);
    expect(toggleColumn(layout, "unscheduled")).toBe(layout);
    // 隐藏着的照样能显示回来
    expect(canHide(layout, "idea")).toBe(false);
    expect(toggleColumn(layout, "idea").hidden).not.toContain("idea");
  });
});

describe("moveColumn：和旁边那列换位置", () => {
  test("往前、往后各挪一格", () => {
    const back = moveColumn(DEFAULT_LAYOUT, "unscheduled", 1);
    expect(back.order.slice(0, 3)).toEqual([
      "question",
      "unscheduled",
      "ponder",
    ]);
    const front = moveColumn(DEFAULT_LAYOUT, "recurring", -1);
    expect(front.order.slice(-2)).toEqual(["recurring", "buy"]);
  });

  test("已经在头上、尾上时不变", () => {
    expect(moveColumn(DEFAULT_LAYOUT, "unscheduled", -1)).toBe(DEFAULT_LAYOUT);
    expect(moveColumn(DEFAULT_LAYOUT, "recurring", 1)).toBe(DEFAULT_LAYOUT);
  });

  test("隐藏的列也在顺序里，不跳过", () => {
    const layout = toggleColumn(DEFAULT_LAYOUT, "question");
    const moved = moveColumn(layout, "unscheduled", 1);
    expect(moved.order.slice(0, 2)).toEqual(["question", "unscheduled"]);
    expect(visibleGrid(moved).slice(0, 2)).toEqual(["unscheduled", "ponder"]);
  });
});

test("isDefaultLayout：挪过或隐藏过就不是默认", () => {
  expect(isDefaultLayout(DEFAULT_LAYOUT)).toBe(true);
  expect(isDefaultLayout(normalizeLayout({ order: [], hidden: [] }))).toBe(
    true,
  );
  expect(isDefaultLayout(toggleColumn(DEFAULT_LAYOUT, "idea"))).toBe(false);
  expect(isDefaultLayout(moveColumn(DEFAULT_LAYOUT, "buy", -1))).toBe(false);
  // 挪过去再挪回来又是默认
  const back = moveColumn(moveColumn(DEFAULT_LAYOUT, "buy", -1), "buy", 1);
  expect(isDefaultLayout(back)).toBe(true);
});

test("overviewPools：缩略图和看板同一个顺序，隐藏的和周期事项不画", () => {
  expect(overviewPools(DEFAULT_LAYOUT)).toEqual([
    "idea",
    ...DEFAULT_GRID_ORDER.filter((id) => id !== "recurring"),
  ]);
  const layout = toggleColumn(
    toggleColumn(moveColumn(DEFAULT_LAYOUT, "question", -1), "idea"),
    "video",
  );
  expect(overviewPools(layout)).toEqual([
    "question",
    "unscheduled",
    "ponder",
    "ask_ai",
    "answer",
    "article",
    "want",
    "buy",
  ]);
});

test("gridShape：五列以内一行，多了两行", () => {
  expect(gridShape(10)).toEqual({ columns: 5, rows: 2 });
  expect(gridShape(7)).toEqual({ columns: 4, rows: 2 });
  expect(gridShape(6)).toEqual({ columns: 3, rows: 2 });
  expect(gridShape(5)).toEqual({ columns: 5, rows: 1 });
  expect(gridShape(1)).toEqual({ columns: 1, rows: 1 });
  expect(gridShape(0)).toEqual({ columns: 0, rows: 1 });
});
