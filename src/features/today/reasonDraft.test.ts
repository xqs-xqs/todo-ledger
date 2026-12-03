import { describe, expect, test } from "vitest";

import {
  addTypedTag,
  canConfirm,
  EMPTY_REASON,
  reasonOf,
  toggleTag,
} from "./reasonDraft";

const busy = { id: "busy", name: "没时间" };
const tired = { id: "tired", name: "累了" };
const merged = { id: "short", name: "时间不够", merged_into: "busy" };
const TAGS = [busy, tired, merged];

describe("toggleTag", () => {
  test("点了选上，再点取消；能选几个，按选的先后", () => {
    const one = toggleTag(EMPTY_REASON, tired);
    const two = toggleTag(one, busy);

    expect(two.picked).toEqual([tired, busy]);
    expect(toggleTag(two, tired).picked).toEqual([busy]);
  });

  test("取消当场新建的标签：不建它了", () => {
    const draft = addTypedTag(EMPTY_REASON, "低估了量", TAGS, "new1");

    expect(draft.creates).toEqual([{ id: "new1", name: "低估了量" }]);
    expect(toggleTag(draft, { id: "new1", name: "低估了量" })).toEqual(
      EMPTY_REASON,
    );
  });
});

describe("addTypedTag", () => {
  test("新名字：新建一个并选上，不提交", () => {
    const draft = addTypedTag(EMPTY_REASON, "  低估了 量 ", TAGS, "new1");

    expect(draft.picked).toEqual([{ id: "new1", name: "低估了 量" }]);
    expect(draft.creates).toEqual([{ id: "new1", name: "低估了 量" }]);
  });

  test("和已有的重名：选上已有的；被合并的选上并进去的那个", () => {
    expect(addTypedTag(EMPTY_REASON, "累了", TAGS, "new1")).toEqual({
      ...EMPTY_REASON,
      picked: [tired],
    });
    expect(addTypedTag(EMPTY_REASON, "时间不够", TAGS, "new1").picked).toEqual([
      busy,
    ]);
  });

  test("已经选上的不取消；刚新建的再打一次也不另建", () => {
    const picked = toggleTag(EMPTY_REASON, tired);
    expect(addTypedTag(picked, "累了", TAGS, "new1")).toBe(picked);

    const created = addTypedTag(EMPTY_REASON, "低估了量", TAGS, "new1");
    expect(addTypedTag(created, "低估了量", TAGS, "new2")).toBe(created);
  });

  test("空的名字不变", () => {
    expect(addTypedTag(EMPTY_REASON, "  ", TAGS, "new1")).toBe(EMPTY_REASON);
  });
});

describe("canConfirm、reasonOf", () => {
  test("什么都不填不能确定；只选标签、只写说明都能", () => {
    expect(canConfirm(EMPTY_REASON)).toBe(false);
    expect(canConfirm({ ...EMPTY_REASON, note: "  \n" })).toBe(false);
    expect(canConfirm(toggleTag(EMPTY_REASON, busy))).toBe(true);
    expect(canConfirm({ ...EMPTY_REASON, note: "开会到很晚" })).toBe(true);
  });

  test("交给动作的是标签 id 和说明", () => {
    const draft = { ...toggleTag(EMPTY_REASON, busy), note: "第一行\n第二行" };

    expect(reasonOf(draft)).toEqual({
      tags: ["busy"],
      note: "第一行\n第二行",
    });
  });
});
