import { expect, test } from "vitest";

import {
  batchSteps,
  hasWritesInFlight,
  MAX_BATCH_REQUESTS,
  reorderBatches,
  savedItem,
  sendBatch,
} from "./writes";

test("先改条目、再建条目、最后写操作记录；更新带上读到的版本号", () => {
  const steps = batchSteps({
    creates: [
      {
        id: "new1",
        pool: "unscheduled",
        state: "scheduled",
        title: "买牛奶",
        planned_date: "2026-11-10",
        original_date: "2026-11-10",
        rank: 0,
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
    ["items", "update"],
    ["items", "create"],
    ["events", "create"],
  ]);
  expect(steps[0]).toEqual({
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

test("savedItem：改动生效，版本号 +1，其余字段不动", () => {
  const item = {
    id: "old1",
    pool: "unscheduled" as const,
    state: "scheduled" as const,
    title: "写周报",
    note: "",
    url: "",
    pooled_at: "",
    planned_date: "2026-11-09",
    original_date: "2026-11-09",
    done_date: "",
    reschedule_count: 0,
    return_count: 0,
    defer_streak: 0,
    rank: 0,
    parent: "",
    version: 3,
  };

  expect(
    savedItem(item, {
      id: "old1",
      version: 3,
      changes: { state: "done", done_date: "2026-11-09" },
    }),
  ).toEqual({ ...item, state: "done", done_date: "2026-11-09", version: 4 });
});

test("排顺序的写入按 batch 的上限分批，顺序不变；没有要改的就是空", () => {
  const updates = Array.from(
    { length: MAX_BATCH_REQUESTS + 3 },
    (_, index) => ({
      id: `item${index}`,
      version: 1,
      changes: { rank: index + 1 },
    }),
  );

  const batches = reorderBatches(updates);

  expect(batches.map((batch) => batch.updates.length)).toEqual([
    MAX_BATCH_REQUESTS,
    3,
  ]);
  expect(batches.flatMap((batch) => batch.updates)).toEqual(updates);
  expect(batches.every((batch) => batch.events.length === 0)).toBe(true);
  expect(reorderBatches([])).toEqual([]);
});

test("写入发出去、还没等到服务器回复时算在路上；成功、失败之后都不算", async () => {
  expect(hasWritesInFlight()).toBe(false);

  let reply = () => {};
  const saved = sendBatch({
    send: () =>
      new Promise((resolve) => {
        reply = () => resolve([]);
      }),
  });
  expect(hasWritesInFlight()).toBe(true);
  reply();
  await saved;
  expect(hasWritesInFlight()).toBe(false);

  const failed = sendBatch({
    send: () => Promise.reject(new Error("没连上")),
  });
  expect(hasWritesInFlight()).toBe(true);
  await expect(failed).rejects.toThrow("没连上");
  expect(hasWritesInFlight()).toBe(false);
});
