import { describe, expect, test } from "vitest";

import { canEditNote, noteEdit } from "./history";

describe("canEditNote", () => {
  test("要交代原因的动作能写说明，别的不能", () => {
    for (const action of [
      "defer",
      "reschedule",
      "split",
      "return",
      "abandon",
      "renew",
      "archive",
    ] as const) {
      expect(canEditNote({ action })).toBe(true);
    }
    for (const action of [
      "create",
      "schedule",
      "adjust",
      "complete",
      "uncomplete",
      "move_pool",
    ] as const) {
      expect(canEditNote({ action })).toBe(false);
    }
  });
});

describe("noteEdit", () => {
  const rescheduled = { action: "reschedule" as const, tags: ["t1"], note: "" };

  test("v0.5 以前的改期补上说明：去掉首尾空白", () => {
    expect(noteEdit(rescheduled, "  1-A 里有 6 个点\n没估好量 ")).toEqual({
      ok: true,
      note: "1-A 里有 6 个点\n没估好量",
      changed: true,
    });
  });

  test("选了标签的能清空说明", () => {
    expect(noteEdit({ ...rescheduled, note: "写错了" }, " ")).toEqual({
      ok: true,
      note: "",
      changed: true,
    });
  });

  test("没选标签的不能清空（至少一样），能改成别的话", () => {
    const noteOnly = { action: "defer" as const, tags: [], note: "开会" };

    expect(noteEdit(noteOnly, "")).toEqual({
      ok: false,
      reason: "reason_required",
    });
    expect(noteEdit(noteOnly, "开会到很晚")).toMatchObject({ ok: true });
  });

  test("和原来一样：不用提交", () => {
    expect(noteEdit({ ...rescheduled, note: "开会" }, "开会 ")).toEqual({
      ok: true,
      note: "开会",
      changed: false,
    });
  });

  test("不要交代原因的动作不能写", () => {
    expect(noteEdit({ action: "create", tags: [], note: "" }, "x")).toEqual({
      ok: false,
      reason: "wrong_state",
    });
  });
});
