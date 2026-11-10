import { expect, test } from "vitest";

import { batchSteps } from "./writes";

test("先建条目、再改条目、最后写操作记录；更新带上读到的版本号", () => {
  const steps = batchSteps({
    creates: [
      {
        id: "new1",
        pool: "unscheduled",
        state: "scheduled",
        title: "买牛奶",
        planned_date: "2026-11-10",
        original_date: "2026-11-10",
      },
    ],
    updates: [{ id: "old1", version: 3, changes: { state: "done" } }],
    events: [
      {
        item: "new1",
        action: "create",
        at: "2026-11-10T04:00:00.000Z",
        logical_date: "2026-11-10",
        to_date: "2026-11-10",
      },
    ],
  });

  expect(steps.map((step) => [step.collection, step.method])).toEqual([
    ["items", "create"],
    ["items", "update"],
    ["events", "create"],
  ]);
  expect(steps[1]).toEqual({
    collection: "items",
    method: "update",
    id: "old1",
    body: { state: "done", version: 3 },
  });
});

test("当场新建的标签排在最前面，操作记录才能指向它", () => {
  const steps = batchSteps({
    creates: [],
    updates: [{ id: "old1", version: 0, changes: { state: "abandoned" } }],
    events: [
      {
        item: "old1",
        action: "abandon",
        at: "2026-11-10T04:00:00.000Z",
        logical_date: "2026-11-10",
        tag: "tag1",
      },
    ],
    tags: [{ id: "tag1", name: "不想做了" }],
  });

  expect(steps[0]).toEqual({
    collection: "tags",
    method: "create",
    body: { id: "tag1", name: "不想做了" },
  });
  expect(steps.map((step) => step.collection)).toEqual([
    "tags",
    "items",
    "events",
  ]);
});
