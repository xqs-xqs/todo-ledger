import { describe, expect, test } from "vitest";

import { checkProgress, nextProgress, progressRatio } from "./progress";

describe("checkProgress：只收非负整数", () => {
  test("0 和正整数都行，已完成数可以超过目标数", () => {
    expect(checkProgress(0, 0)).toBeNull();
    expect(checkProgress(20, 3)).toBeNull();
    expect(checkProgress(20, 21)).toBeNull();
  });

  test("负数、小数、不是数的都不行", () => {
    for (const [target, done] of [
      [-1, 0],
      [20, -1],
      [2.5, 0],
      [20, 0.5],
      [Number.NaN, 0],
      [Number.POSITIVE_INFINITY, 0],
    ] as const) {
      expect(checkProgress(target, done), `${target} ${done}`).toBe(
        "invalid_progress",
      );
    }
  });
});

describe("nextProgress：编辑后的两个数", () => {
  const item = { target_count: 20, done_count: 3 };

  test("没给的用原来的", () => {
    expect(nextProgress(item, { done_count: 5 })).toEqual({
      target_count: 20,
      done_count: 5,
    });
    expect(nextProgress(item, { target_count: 30 })).toEqual({
      target_count: 30,
      done_count: 3,
    });
  });

  test("清掉目标数时已完成数一起清掉", () => {
    expect(nextProgress(item, { target_count: 0, done_count: 7 })).toEqual({
      target_count: 0,
      done_count: 0,
    });
  });

  test("没设目标数时填已完成数也不留", () => {
    expect(
      nextProgress({ target_count: 0, done_count: 0 }, { done_count: 4 }),
    ).toEqual({ target_count: 0, done_count: 0 });
  });
});

describe("progressRatio：进度条填满几成", () => {
  test("3 / 20 是 15%", () => {
    expect(progressRatio({ target_count: 20, done_count: 3 })).toBeCloseTo(
      0.15,
    );
  });

  test("超过目标的满格", () => {
    expect(progressRatio({ target_count: 20, done_count: 21 })).toBe(1);
  });

  test("没设目标数的不显示", () => {
    expect(progressRatio({ target_count: 0, done_count: 0 })).toBeNull();
  });
});
