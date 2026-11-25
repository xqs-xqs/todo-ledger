import { beforeEach, describe, expect, test } from "vitest";

import type { NewEvent, NewItem } from "../domain/types";
import type { Failure } from "./errors";
import {
  afterUpload,
  canQueue,
  createOutbox,
  pendingItems,
  type OutboxEntry,
} from "./outbox";
import type { Writes } from "./writes";

const task = (id: string, date = "2026-11-26"): NewItem => ({
  id,
  pool: "unscheduled",
  state: "scheduled",
  title: `任务 ${id}`,
  planned_date: date,
  original_date: date,
  rank: 0,
});

const created = (item: NewItem): NewEvent => ({
  item: item.id,
  action: "create",
  at: "2026-11-25 10:00:00.000Z",
  logical_date: "2026-11-25",
  to_date: item.planned_date,
});

const adding = (item: NewItem): Writes => ({
  creates: [item],
  updates: [],
  events: [created(item)],
});

describe("canQueue", () => {
  test("单纯新建一条：能进队列", () => {
    expect(canQueue(adding(task("a")))).toBe(true);
  });

  test("要改已有条目（腾名额）、建标签：不能，离线做不了", () => {
    expect(
      canQueue({
        ...adding(task("a")),
        updates: [{ id: "old", version: 1, changes: { state: "done" } }],
      }),
    ).toBe(false);
    expect(
      canQueue({ ...adding(task("a")), tags: [{ id: "t", name: "忙" }] }),
    ).toBe(false);
    expect(canQueue({ creates: [], updates: [], events: [] })).toBe(false);
  });
});

describe("afterUpload", () => {
  test("传上了、服务器说 id 已存在（其实早就存上了）：从队列里拿掉", () => {
    expect(afterUpload(null)).toBe("remove");
    expect(afterUpload({ kind: "already_saved" })).toBe("remove");
  });

  test("没连上、登录失效：停下，留着下次再传", () => {
    expect(afterUpload({ kind: "network" })).toBe("stop");
    expect(afterUpload({ kind: "auth" })).toBe("stop");
  });

  test("那天满了、池子满了、别的错：标上原因留着，交给人决定", () => {
    expect(afterUpload({ kind: "day_full" })).toEqual({
      fail: { kind: "day_full" },
    });
    expect(afterUpload({ kind: "pool_full" })).toEqual({
      fail: { kind: "pool_full" },
    });
    expect(afterUpload({ kind: "unknown", message: "坏了" })).toEqual({
      fail: { kind: "unknown", message: "坏了" },
    });
  });
});

test("还在等的几条当成已有的条目，数名额时算上；被拦下的不算", () => {
  const entries: OutboxEntry[] = [
    { id: "a", writes: adding(task("a")), addedAt: 1 },
    {
      id: "b",
      writes: adding(task("b")),
      addedAt: 2,
      failure: { kind: "day_full" },
    },
  ];
  const items = pendingItems(entries);
  expect(items.map((item) => item.id)).toEqual(["a"]);
  expect(items[0]).toMatchObject({
    state: "scheduled",
    planned_date: "2026-11-26",
    done_date: "",
    version: 0,
  });
});

describe("队列", () => {
  let map: Map<string, string>;
  let queue: ReturnType<typeof createOutbox>;

  beforeEach(() => {
    map = new Map();
    queue = createOutbox(() => ({
      getItem: (key) => map.get(key) ?? null,
      setItem: (key, value) => void map.set(key, value),
    }));
  });

  test("加进去的存在本机，重新打开（新的队列对象）还在；同一个 id 不重复加", () => {
    queue.add(adding(task("a")), 1);
    queue.add(adding(task("a")), 2);
    const reopened = createOutbox(() => ({
      getItem: (key) => map.get(key) ?? null,
      setItem: (key, value) => void map.set(key, value),
    }));
    expect(reopened.read()).toEqual([
      { id: "a", writes: adding(task("a")), addedAt: 1 },
    ]);
  });

  test("不是单纯新建的不收", () => {
    expect(() =>
      queue.add({ creates: [], updates: [], events: [] }, 1),
    ).toThrow();
  });

  test("按加的先后补传，传上的拿掉；被拦下的标上原因，接着传下一条", async () => {
    for (const id of ["a", "b", "c"]) queue.add(adding(task(id)), 1);
    const sent: string[] = [];
    const uploaded = await queue.upload(
      (writes) => {
        const id = writes.creates[0]!.id;
        sent.push(id);
        return id === "b"
          ? Promise.reject(new Error("day_full"))
          : Promise.resolve();
      },
      (): Failure => ({ kind: "day_full" }),
    );
    expect(sent).toEqual(["a", "b", "c"]);
    expect(uploaded).toEqual({ uploaded: 2, stoppedBy: null });
    expect(queue.read()).toEqual([
      {
        id: "b",
        writes: adding(task("b")),
        addedAt: 1,
        failure: { kind: "day_full" },
      },
    ]);
  });

  test("没连上：停下，后面的不传，都留着", async () => {
    for (const id of ["a", "b"]) queue.add(adding(task(id)), 1);
    const sent: string[] = [];
    const uploaded = await queue.upload(
      (writes) => {
        sent.push(writes.creates[0]!.id);
        return Promise.reject(new Error("offline"));
      },
      (): Failure => ({ kind: "network" }),
    );
    expect(uploaded).toEqual({ uploaded: 0, stoppedBy: { kind: "network" } });
    expect(sent).toEqual(["a"]);
    expect(queue.read().map((entry) => entry.id)).toEqual(["a", "b"]);
    expect(queue.read().every((entry) => !entry.failure)).toBe(true);
  });

  test("被拦下的不自动重传；人点了重试（清掉原因）才再传", async () => {
    queue.add(adding(task("a")), 1);
    queue.setFailure("a", { kind: "pool_full" });
    const sent: string[] = [];
    const submit = (writes: Writes) => {
      sent.push(writes.creates[0]!.id);
      return Promise.resolve();
    };
    const classify = (): Failure => ({ kind: "unknown", message: "" });
    await queue.upload(submit, classify);
    expect(sent).toEqual([]);
    queue.setFailure("a", undefined);
    await queue.upload(submit, classify);
    expect(sent).toEqual(["a"]);
    expect(queue.read()).toEqual([]);
  });

  test("传的过程中又加了一条：接着传，不用等下一次", async () => {
    queue.add(adding(task("a")), 1);
    const sent: string[] = [];
    await queue.upload(
      (writes) => {
        const id = writes.creates[0]!.id;
        sent.push(id);
        if (id === "a") queue.add(adding(task("b")), 2);
        return Promise.resolve();
      },
      (): Failure => ({ kind: "network" }),
    );
    expect(sent).toEqual(["a", "b"]);
    expect(queue.read()).toEqual([]);
  });

  test("同时要传两次：只传一轮，不会把同一条交两次", async () => {
    queue.add(adding(task("a")), 1);
    let calls = 0;
    const submit = () => {
      calls += 1;
      return Promise.resolve();
    };
    const classify = (): Failure => ({ kind: "network" });
    await Promise.all([
      queue.upload(submit, classify),
      queue.upload(submit, classify),
    ]);
    expect(calls).toBe(1);
  });

  test("存的东西坏了：当队列是空的", () => {
    map.set("todo-ledger:outbox", "{坏了");
    expect(queue.read()).toEqual([]);
  });
});
