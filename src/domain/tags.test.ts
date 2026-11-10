import { describe, expect, test } from "vitest";

import { normalizeTagName, pickTagByName, rankTags, type TagUse } from "./tags";

const tags = [
  { id: "t1", name: "没时间" },
  { id: "t2", name: "太累" },
  { id: "t3", name: "不想做了" },
  { id: "t4", name: "等别人" },
];

const uses = (action: TagUse["action"], ...ids: string[]): TagUse[] =>
  ids.map((tag) => ({ tag, action }));

describe("rankTags：按这个动作下的使用次数排", () => {
  test("次数多的在前；只数同一个动作的", () => {
    const history = [
      ...uses("reschedule", "t2", "t2", "t1"),
      ...uses("abandon", "t3", "t3", "t3", "t1"),
    ];

    expect(rankTags(tags, history, "reschedule").map((t) => t.id)).toEqual([
      "t2",
      "t1",
      "t3",
      "t4",
    ]);
    expect(rankTags(tags, history, "abandon").map((t) => t.id)).toEqual([
      "t3",
      "t1",
      "t4",
      "t2",
    ]);
  });

  test("没用过的也列出来，次数一样按名字排（拼音顺序）", () => {
    expect(rankTags(tags, [], "defer").map((t) => t.name)).toEqual([
      "不想做了",
      "等别人",
      "没时间",
      "太累",
    ]);
  });

  test("不改传进来的数组", () => {
    const copy = [...tags];
    rankTags(copy, uses("abandon", "t4"), "abandon");
    expect(copy).toEqual(tags);
  });
});

describe("pickTagByName：当场新建", () => {
  test("和已有的重名就用已有的，不新建", () => {
    expect(pickTagByName("  太累 ", tags, "new1")).toEqual({
      tag: { id: "t2", name: "太累" },
      create: null,
    });
  });

  test("没有就新建，名字去掉多余空白，id 用调用方给的", () => {
    expect(pickTagByName(" 下雨  了 ", tags, "new1")).toEqual({
      tag: { id: "new1", name: "下雨 了" },
      create: { id: "new1", name: "下雨 了" },
    });
  });

  test("空的不算", () => {
    expect(pickTagByName("   ", tags, "new1")).toBeNull();
  });
});

test("normalizeTagName", () => {
  expect(normalizeTagName("\t没 \n 时间 ")).toBe("没 时间");
});
