import { describe, expect, test } from "vitest";

import {
  clampSplit,
  comboRoom,
  DEFAULT_SPLITS,
  KEY_STEP,
  keySplit,
  moveSplit,
  normalizeSplits,
} from "./boardSplits";

describe("normalizeSplits：整理本机存的值", () => {
  test("没存过、形状不对，用默认", () => {
    expect(normalizeSplits(undefined)).toEqual(DEFAULT_SPLITS);
    expect(normalizeSplits(null)).toEqual(DEFAULT_SPLITS);
    expect(normalizeSplits("wide")).toEqual(DEFAULT_SPLITS);
    expect(normalizeSplits([300])).toEqual(DEFAULT_SPLITS);
  });

  test("存了的照用，没存的（以后新加的）、不是数的用默认", () => {
    expect(normalizeSplits({ idea: 400, rows: "0.6", combo: null })).toEqual({
      ...DEFAULT_SPLITS,
      idea: 400,
    });
    expect(normalizeSplits({ rows: Number.NaN, combo: Infinity })).toEqual(
      DEFAULT_SPLITS,
    );
  });

  test("超出上下限的收回来", () => {
    expect(normalizeSplits({ combo: 50, idea: 5000, rows: 1.5 })).toEqual({
      combo: 208,
      idea: 640,
      rows: 0.8,
    });
  });
});

describe("clampSplit：收进上下限", () => {
  test("上下限", () => {
    expect(clampSplit("idea", 100)).toBe(208);
    expect(clampSplit("idea", 300)).toBe(300);
    expect(clampSplit("idea", 900)).toBe(640);
    expect(clampSplit("rows", 0.1)).toBe(0.2);
  });

  test("放得下的最大值比上限小时按它，比下限还小时还是下限", () => {
    expect(clampSplit("combo", 400, 350)).toBe(350);
    expect(clampSplit("combo", 300, 350)).toBe(300);
    expect(clampSplit("combo", 400, 600)).toBe(400);
    expect(clampSplit("combo", 400, 150)).toBe(208);
  });
});

describe("comboRoom：组合视图右边每列最宽多少", () => {
  test("左边看板留 288，减去分界线和两列之间的空，剩下的两列平分", () => {
    // 1600 - 288 - 24 - 12 = 1276
    expect(comboRoom(1600)).toBe(638);
  });

  test("宽屏最窄时，默认宽度放不下就收窄，但两边的下限放得下", () => {
    // 768 - 288 - 24 - 12 = 444
    expect(comboRoom(768)).toBe(222);
    expect(clampSplit("combo", 288, comboRoom(768))).toBe(222);
  });
});

describe("moveSplit：拖动", () => {
  test("组合视图：分界线往左，右边每列分一半", () => {
    expect(moveSplit("combo", 288, -100, 0)).toBe(338);
    expect(moveSplit("combo", 288, 60, 0)).toBe(258);
  });

  test("灵感：分界线往右变宽", () => {
    expect(moveSplit("idea", 288, 100, 0)).toBe(388);
  });

  test("上下两排：按两排的总高度换成比例", () => {
    expect(moveSplit("rows", 0.5, 100, 800)).toBe(0.625);
    expect(moveSplit("rows", 0.5, -200, 800)).toBe(0.25);
    // 还没量到高度时不动
    expect(moveSplit("rows", 0.5, 100, 0)).toBe(0.5);
  });
});

describe("keySplit：键盘调", () => {
  test("左右分的认左右键，分界线往那个方向挪一步", () => {
    expect(keySplit("idea", 288, "ArrowRight", 0)).toBe(288 + KEY_STEP);
    expect(keySplit("idea", 288, "ArrowLeft", 0)).toBe(288 - KEY_STEP);
    // 组合视图的分界线往左，右边变宽
    expect(keySplit("combo", 288, "ArrowLeft", 0)).toBe(288 + KEY_STEP / 2);
    expect(keySplit("idea", 288, "ArrowUp", 0)).toBeNull();
  });

  test("上下分的认上下键", () => {
    expect(keySplit("rows", 0.5, "ArrowDown", 480)).toBeCloseTo(0.55);
    expect(keySplit("rows", 0.5, "ArrowUp", 480)).toBeCloseTo(0.45);
    expect(keySplit("rows", 0.5, "ArrowRight", 480)).toBeNull();
  });

  test("Home、End 到最小、最大，最大受放得下的限制", () => {
    expect(keySplit("idea", 288, "Home", 0)).toBe(208);
    expect(keySplit("idea", 288, "End", 0)).toBe(640);
    expect(keySplit("combo", 288, "End", 0, 300)).toBe(300);
  });

  test("到头了不再动，别的键不处理", () => {
    expect(keySplit("idea", 640, "ArrowRight", 0)).toBe(640);
    expect(keySplit("rows", 0.2, "ArrowUp", 480)).toBe(0.2);
    expect(keySplit("idea", 288, "Enter", 0)).toBeNull();
  });
});
