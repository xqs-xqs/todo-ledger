import { describe, expect, test } from "vitest";

import {
  canDelete,
  deleteBlocker,
  isUntouched,
  recurringDeletion,
} from "./deletion";
import type { EventAction, Item } from "./types";

const item = (
  state: Item["state"],
  recurring = "",
): Pick<Item, "state" | "recurring"> => ({ state, recurring });

describe("deleteBlocker：建了以后没处理过的能删", () => {
  test("只有一条新建记录的：池子里的、日程里的都能删", () => {
    expect(deleteBlocker(item("pooled"), ["create"])).toBeNull();
    expect(deleteBlocker(item("scheduled"), ["create"])).toBeNull();
  });

  test("处理过的不能删：排期、调整计划、改期、顺延、换池、续期、放回", () => {
    const processed: EventAction[] = [
      "schedule",
      "adjust",
      "reschedule",
      "defer",
      "move_pool",
      "renew",
      "return",
    ];
    for (const action of processed) {
      expect(deleteBlocker(item("scheduled"), ["create", action])).toBe(
        "processed",
      );
      expect(deleteBlocker(item("pooled"), ["create", action])).toBe(
        "processed",
      );
    }
  });

  test("完成过的不能删：已完成的、完成又取消完成的", () => {
    expect(deleteBlocker(item("done"), ["create", "complete"])).toBe(
      "processed",
    );
    expect(
      deleteBlocker(item("scheduled"), ["create", "complete", "uncomplete"]),
    ).toBe("processed");
  });

  test("拆分过的原任务、归档的灵感不能删", () => {
    expect(deleteBlocker(item("split"), ["create", "split"])).toBe("processed");
    expect(deleteBlocker(item("archived"), ["create", "archive"])).toBe(
      "processed",
    );
  });
});

describe("deleteBlocker：误放弃的", () => {
  test("已放弃、只有新建和放弃两条的能删，记录的先后不论", () => {
    expect(deleteBlocker(item("abandoned"), ["create", "abandon"])).toBeNull();
    expect(deleteBlocker(item("abandoned"), ["abandon", "create"])).toBeNull();
  });

  test("放弃前处理过的不能删", () => {
    expect(
      deleteBlocker(item("abandoned"), ["create", "defer", "abandon"]),
    ).toBe("processed");
    expect(
      deleteBlocker(item("abandoned"), ["create", "schedule", "abandon"]),
    ).toBe("processed");
  });
});

describe("deleteBlocker：周期事项的那一期不单独删", () => {
  test("哪怕只有一条新建记录", () => {
    expect(deleteBlocker(item("scheduled", "r1"), ["create"])).toBe(
      "recurring_item",
    );
  });

  test("以前放弃掉的那几期也不能单独删：周期事项还在时它们是它的记录", () => {
    expect(deleteBlocker(item("abandoned", "r1"), ["create", "abandon"])).toBe(
      "recurring_item",
    );
  });
});

describe("deleteBlocker：状态和记录对不上（后台改过）的不删", () => {
  test("没有操作记录的", () => {
    expect(deleteBlocker(item("pooled"), [])).toBe("processed");
  });

  test("两条新建记录的", () => {
    expect(deleteBlocker(item("pooled"), ["create", "create"])).toBe(
      "processed",
    );
  });

  test("只有新建记录、状态却是已完成的；有放弃记录、状态却还在池子里的", () => {
    expect(deleteBlocker(item("done"), ["create"])).toBe("processed");
    expect(deleteBlocker(item("pooled"), ["create", "abandon"])).toBe(
      "processed",
    );
  });
});

test("canDelete 和 deleteBlocker 一致", () => {
  expect(canDelete(item("pooled"), ["create"])).toBe(true);
  expect(canDelete(item("scheduled"), ["create", "adjust"])).toBe(false);
});

describe("isUntouched：建了以后没处理过", () => {
  test("只有一条新建、还在池子里或日程里", () => {
    expect(isUntouched({ state: "scheduled" }, ["create"])).toBe(true);
    expect(isUntouched({ state: "pooled" }, ["create"])).toBe(true);
  });

  test("误放弃的不算没处理过", () => {
    expect(isUntouched({ state: "abandoned" }, ["create", "abandon"])).toBe(
      false,
    );
  });

  test("挪过日期的、完成的不算", () => {
    expect(isUntouched({ state: "scheduled" }, ["create", "adjust"])).toBe(
      false,
    );
    expect(isUntouched({ state: "done" }, ["create", "complete"])).toBe(false);
  });
});

describe("recurringDeletion：删整条周期事项时各期怎么办", () => {
  test("日程里没动过的那一期删掉；以前做完、放弃的几期留着", () => {
    expect(
      recurringDeletion([
        { item: { id: "p1", state: "done" }, actions: ["create", "complete"] },
        {
          item: { id: "p2", state: "abandoned" },
          actions: ["create", "abandon"],
        },
        { item: { id: "p3", state: "scheduled" }, actions: ["create"] },
      ]),
    ).toEqual({ remove: ["p3"], detach: ["p1", "p2"] });
  });

  test("挪过日期的那一期算处理过：留在日程里，变成普通任务", () => {
    expect(
      recurringDeletion([
        {
          item: { id: "p1", state: "scheduled" },
          actions: ["create", "adjust"],
        },
      ]),
    ).toEqual({ remove: [], detach: ["p1"] });
  });

  test("一期都还没进过日程的：什么都不用动", () => {
    expect(recurringDeletion([])).toEqual({ remove: [], detach: [] });
  });
});
