import { describe, expect, test } from "vitest";

import {
  activeTags,
  convertedReason,
  mergeBlocker,
  mergedTags,
  normalizeTagName,
  pickTagByName,
  rankTags,
  resolveTag,
  tagUseCounts,
  toNoteBlocker,
  type TagUse,
} from "./tags";
import type { Tag } from "./types";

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

describe("合并以后（v0.2）", () => {
  // “时间不够”并进了“没时间”，更早的“忙”并进了“时间不够”后又跟着改指向了“没时间”
  const merged: Tag[] = [
    { id: "t1", name: "没时间", merged_into: "" },
    { id: "t2", name: "太累", merged_into: "" },
    { id: "t5", name: "时间不够", merged_into: "t1" },
    { id: "t6", name: "忙", merged_into: "t1" },
  ];

  test("选择器里不列被合并的", () => {
    expect(rankTags(merged, [], "defer").map((t) => t.name)).toEqual([
      "没时间",
      "太累",
    ]);
    expect(activeTags(merged).map((t) => t.id)).toEqual(["t1", "t2"]);
  });

  test("输入被合并的名字，选中并进去的那个，不新建", () => {
    expect(pickTagByName("时间不够", merged, "new1")).toEqual({
      tag: { id: "t1", name: "没时间", merged_into: "" },
      create: null,
    });
  });

  test("顺着 merged_into 找到最后那个；指向不在的、绕成圈的停在能找到的最后一个", () => {
    const chain: Tag[] = [
      { id: "a", name: "甲", merged_into: "b" },
      { id: "b", name: "乙", merged_into: "c" },
      { id: "c", name: "丙" },
      { id: "x", name: "坏", merged_into: "gone" },
      { id: "p", name: "圈一", merged_into: "q" },
      { id: "q", name: "圈二", merged_into: "p" },
    ];
    const find = (id: string) => chain.find((tag) => tag.id === id)!;
    expect(resolveTag(chain, find("a")).id).toBe("c");
    expect(resolveTag(chain, find("x")).id).toBe("x");
    expect(resolveTag(chain, find("p")).id).toBe("q");
  });

  test("不能并进自己；已经被合并过的不能再并，也不能当目标", () => {
    const [busy, tired, short] = merged as [Tag, Tag, Tag];
    expect(mergeBlocker(busy, busy)).toBe("same_tag");
    expect(mergeBlocker(short, tired)).toBe("tag_merged");
    expect(mergeBlocker(tired, short)).toBe("tag_merged");
    expect(mergeBlocker(tired, busy)).toBeNull();
  });

  test("被合并了的列出来（能恢复），带上现在算哪个，按名字排", () => {
    expect(
      mergedTags(merged).map(({ tag, into }) => [tag.name, into.name]),
    ).toEqual([
      ["忙", "没时间"],
      ["时间不够", "没时间"],
    ]);
  });

  test("恢复以后（merged_into 清空）：重新进选择器，输入它的名字选中它自己", () => {
    const restored = merged.map((tag) =>
      tag.id === "t5" ? { ...tag, merged_into: "" } : tag,
    );
    expect(rankTags(restored, [], "defer").map((t) => t.name)).toContain(
      "时间不够",
    );
    expect(pickTagByName("时间不够", restored, "new1")).toEqual({
      tag: { id: "t5", name: "时间不够", merged_into: "" },
      create: null,
    });
    expect(mergedTags(restored).map(({ tag }) => tag.name)).toEqual(["忙"]);
  });

  test("每个标签一共用过几次（所有动作一起数）", () => {
    const counts = tagUseCounts([
      ...uses("defer", "t1", "t2"),
      ...uses("abandon", "t1"),
    ]);
    expect(counts.get("t1")).toBe(2);
    expect(counts.get("t2")).toBe(1);
    expect(counts.get("t3")).toBeUndefined();
  });
});

describe("转成说明（v0.5）", () => {
  const sentence = { id: "s", name: "量太大，只完成了(1/6)" };
  const short = { id: "low", name: "低估了量" };

  test("标签换成挂上的短标签，这句话进说明；原来有说明的接在后面", () => {
    expect(
      convertedReason({ tags: ["busy", "s"], note: "" }, sentence, "low"),
    ).toEqual({ tags: ["busy", "low"], note: "量太大，只完成了(1/6)" });
    expect(
      convertedReason(
        { tags: ["s"], note: "1-A 里有 6 个点" },
        sentence,
        "low",
      ),
    ).toEqual({
      tags: ["low"],
      note: "量太大，只完成了(1/6)\n1-A 里有 6 个点",
    });
  });

  test("不挂短标签就去掉；挂上的本来就在的只留一个，位置取靠前的", () => {
    expect(
      convertedReason({ tags: ["s", "busy"], note: "" }, sentence, null),
    ).toEqual({ tags: ["busy"], note: "量太大，只完成了(1/6)" });
    expect(
      convertedReason({ tags: ["s", "busy"], note: "" }, sentence, "busy"),
    ).toEqual({ tags: ["busy"], note: "量太大，只完成了(1/6)" });
    expect(
      convertedReason({ tags: ["busy", "s"], note: "" }, sentence, "busy"),
    ).toEqual({ tags: ["busy"], note: "量太大，只完成了(1/6)" });
  });

  test("被并掉的不能转，也不能挂；不能挂自己", () => {
    expect(toNoteBlocker(sentence, short)).toBeNull();
    expect(toNoteBlocker(sentence, null)).toBeNull();
    expect(toNoteBlocker(sentence, sentence)).toBe("same_tag");
    expect(toNoteBlocker({ ...sentence, merged_into: "busy" }, null)).toBe(
      "tag_merged",
    );
    expect(toNoteBlocker(sentence, { ...short, merged_into: "busy" })).toBe(
      "tag_merged",
    );
  });
});
