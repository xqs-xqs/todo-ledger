import { expect, test } from "vitest";

import { completeTask, uncompleteTask } from "../domain/schedule";
import type { Item, Recurring } from "../domain/types";
import {
  batchSteps,
  MAX_BATCH_REQUESTS,
  reorderBatches,
  savedItem,
  savedRecurring,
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
        tags: ["tag1"],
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

test("周期事项：新建排在条目前面（条目要指向它），改动排在条目后面、操作记录前面，带版本号", () => {
  const steps = batchSteps({
    creates: [
      {
        id: "inst1",
        pool: "unscheduled",
        state: "scheduled",
        title: "房租",
        planned_date: "2026-11-13",
        original_date: "2026-11-13",
        rank: 0,
        recurring: "rent1",
      },
    ],
    updates: [],
    events: [
      {
        item: "inst1",
        action: "create",
        at: "2026-11-10T04:00:00.000Z",
        logical_date: "2026-11-10",
      },
    ],
    recurringCreates: [
      {
        id: "rent2",
        name: "宽带",
        rule: { kind: "monthly", day: 1 },
        next_due: "2026-12-01",
        remind_days: [3],
        note: "",
        stopped: false,
      },
    ],
    recurringUpdates: [{ id: "rent1", version: 2, changes: {} }],
  });

  expect(steps.map((step) => [step.collection, step.method])).toEqual([
    ["recurring", "create"],
    ["items", "create"],
    ["recurring", "update"],
    ["events", "create"],
  ]);
  expect(steps[2]).toEqual({
    collection: "recurring",
    method: "update",
    id: "rent1",
    body: { version: 2 },
  });
});

test("savedItem：改动生效，版本号 +1，其余字段不动", () => {
  const item = {
    id: "old1",
    pool: "unscheduled" as const,
    state: "scheduled" as const,
    title: "写周报",
    note: "",
    url: "",
    platform: "" as const,
    pooled_at: "",
    renew_count: 0,
    renewed_date: "",
    planned_date: "2026-11-09",
    original_date: "2026-11-09",
    due_date: "",
    done_date: "",
    target_count: 0,
    done_count: 0,
    reschedule_count: 0,
    return_count: 0,
    defer_streak: 0,
    rank: 0,
    parent: "",
    recurring: "",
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

const rent: Recurring = {
  id: "rent1",
  name: "房租",
  rule: { kind: "monthly", day: 13 },
  next_due: "2026-11-13",
  remind_days: [3],
  note: "",
  stopped: false,
  version: 2,
};

test("savedRecurring：只改这次改到的周期事项，改动生效、版本号 +1", () => {
  const broadband: Recurring = { ...rent, id: "net1", name: "宽带" };

  expect(
    savedRecurring(
      [rent, broadband],
      [{ id: "rent1", version: 2, changes: { next_due: "2026-12-13" } }],
    ),
  ).toEqual([{ ...rent, next_due: "2026-12-13", version: 3 }, broadband]);
  expect(savedRecurring([rent], [])).toEqual([rent]);
});

test("完成周期事项的那一期后紧接着撤销：拿完成后的周期事项，版本号对得上，推回这一期", () => {
  const period: Item = {
    id: "item1",
    pool: "unscheduled",
    state: "scheduled",
    title: "交房租",
    note: "",
    url: "",
    platform: "",
    pooled_at: "",
    renew_count: 0,
    renewed_date: "",
    planned_date: "2026-11-10",
    original_date: "2026-11-13",
    due_date: "",
    done_date: "",
    target_count: 0,
    done_count: 0,
    reschedule_count: 0,
    return_count: 0,
    defer_streak: 0,
    rank: 0,
    parent: "",
    recurring: "rent1",
    version: 5,
  };
  const ctx = {
    now: new Date(2026, 10, 10, 12),
    settings: { day_boundary: "04:00" },
    recurring: [rent],
  };
  const done = completeTask(period, ctx);
  if (!done.ok) throw Error(done.reason);
  const item = savedItem(period, done.updates[0]!);
  const recurring = savedRecurring([rent], done.recurringUpdates ?? []);

  const undo = uncompleteTask(item, { ...ctx, recurring });

  expect(undo.ok && undo.updates[0]?.version).toBe(6);
  expect(undo.ok && undo.recurringUpdates).toEqual([
    { id: "rent1", version: 3, changes: { next_due: "2026-11-13" } },
  ]);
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
