import { describe, expect, test } from "vitest";

import { normalizeNote, reasonFields } from "./reason";

describe("reasonFields", () => {
  test("只选标签：标签照存，不带说明", () => {
    expect(reasonFields({ tags: ["busy"] })).toEqual({ tags: ["busy"] });
  });

  test("只写说明：标签是空的一组", () => {
    expect(reasonFields({ note: "1-A 里有 6 个点，没估好量" })).toEqual({
      tags: [],
      note: "1-A 里有 6 个点，没估好量",
    });
  });

  test("两样都有：都存；能选几个标签", () => {
    expect(
      reasonFields({ tags: ["busy", "underestimated"], note: "还想对照资料" }),
    ).toEqual({ tags: ["busy", "underestimated"], note: "还想对照资料" });
  });

  test("两样都空着、说明只有空白：要交代原因", () => {
    expect(reasonFields({})).toBeNull();
    expect(reasonFields({ tags: [], note: "" })).toBeNull();
    expect(reasonFields({ tags: [""], note: " \n " })).toBeNull();
  });

  test("重复的标签只留一个，按选的先后", () => {
    expect(reasonFields({ tags: ["b", "a", "b"] })).toEqual({
      tags: ["b", "a"],
    });
  });

  test("说明去掉首尾空白，中间的换行留着", () => {
    expect(reasonFields({ note: "  第一行\n第二行\n" })).toEqual({
      tags: [],
      note: "第一行\n第二行",
    });
    expect(normalizeNote("\t量太大 ")).toBe("量太大");
  });
});
