// 删除建错的条目（v0.3 M52）：pb_hooks/deletion.pb.js 的删除接口，用应用里的读写（src/data/）
// 和规则（src/domain/deletion.ts）对真实的 PocketBase 跑一遍：domain 说能删的，服务器删得掉；说不能删的，服务器也拦下。
import PocketBase from "pocketbase";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { deleteItem, fetchItemActions } from "../../src/data/deletion.ts";
import { classifyError } from "../../src/data/errors.ts";
import { newRecordId } from "../../src/data/ids.ts";
import { fetchTagUses } from "../../src/data/tags.ts";
import { submitWrites } from "../../src/data/writes.ts";
import { canDelete } from "../../src/domain/deletion.ts";
import { addToPool, editItem } from "../../src/domain/pools.ts";
import {
  abandonTask,
  completeTask,
  createTask,
  deferTask,
  moveTask,
  scheduleItem,
  splitTask,
} from "../../src/domain/schedule.ts";
import type { ActionResult, Item } from "../../src/domain/types.ts";
import { startPocketBase, USER, type TestServer } from "./server.ts";

let server: TestServer;
let pb: PocketBase;
beforeAll(async () => {
  server = await startPocketBase();
  pb = new PocketBase(server.url);
  pb.autoCancellation(false); // 和 src/data/client.ts 一致
  await pb.collection("users").authWithPassword(USER.email, USER.password);
});
afterAll(() => server.stop());

const DAY = "2027-03-10";
const NOW = new Date(2027, 2, 10, 12);
const ctx = {
  now: NOW,
  settings: {
    day_boundary: "04:00",
    daily_limit: 8,
    defer_threshold: 5,
    defer_basis: "delay_days" as const,
    pool_limits: {
      idea: 99,
      unscheduled: 99,
      question: 99,
      ponder: 99,
      ask_ai: 99,
      answer: 99,
      video: 99,
      article: 99,
      want: 99,
      buy: 99,
    },
  },
  items: [],
};

async function submit(result: ActionResult) {
  if (!result.ok) throw new Error(`domain 拒绝了：${result.reason}`);
  await submitWrites(pb, result);
}

const read = (id: string) => pb.collection("items").getOne<Item>(id);

async function newTask(date = DAY): Promise<Item> {
  const id = newRecordId();
  await submit(createTask({ id, title: "写周报", date }, ctx));
  return read(id);
}

async function newPoolItem(): Promise<Item> {
  const id = newRecordId();
  await submit(addToPool({ id, pool: "buy", title: "买电池" }, ctx));
  return read(id);
}

async function newTag(name: string) {
  const tag = { id: newRecordId(), name };
  await pb.collection("tags").create(tag);
  return tag.id;
}

/** 删除失败时的分类，删掉了是 null */
const deleteFailure = (id: string) =>
  deleteItem(pb, id).then(
    () => null,
    (error: unknown) => classifyError(error),
  );

const exists = (id: string) =>
  read(id).then(
    () => true,
    () => false,
  );

const eventCount = async (id: string) =>
  (
    await pb
      .collection("events")
      .getFullList({ filter: pb.filter("item = {:id}", { id }) })
  ).length;

/** domain 怎么判断（设备上显不显示“删除”）：按服务器上的操作记录 */
const domainSays = async (id: string) =>
  canDelete(await read(id), await fetchItemActions(pb, id));

describe("能删的：条目和它的操作记录一起没了", () => {
  test("日程里新建、没处理过的任务", async () => {
    const task = await newTask();
    expect(await fetchItemActions(pb, task.id)).toEqual(["create"]);
    expect(await domainSays(task.id)).toBe(true);

    expect(await deleteFailure(task.id)).toBeNull();
    expect(await exists(task.id)).toBe(false);
    expect(await eventCount(task.id)).toBe(0);
  });

  test("池子里新建、没处理过的条目", async () => {
    const item = await newPoolItem();
    expect(await domainSays(item.id)).toBe(true);
    expect(await deleteFailure(item.id)).toBeNull();
    expect(await exists(item.id)).toBe(false);
  });

  test("改过标题、截止日期的照样能删：改字不记操作记录", async () => {
    const item = await newPoolItem();
    await submit(
      editItem(item, { title: "买 5 号电池", due_date: "2027-03-20" }, ctx),
    );
    expect(await domainSays(item.id)).toBe(true);
    expect(await deleteFailure(item.id)).toBeNull();
  });

  test("误放弃的：只有新建、放弃两条，连同记录删掉，原因排行里少一次", async () => {
    const tag = await newTag("其实不用做");
    const task = await newTask();
    await submit(abandonTask(task, { tag }, ctx));
    const usesOf = async () =>
      (await fetchTagUses(pb)).filter((use) => use.tag === tag).length;
    expect(await usesOf()).toBe(1);
    expect(await domainSays(task.id)).toBe(true);

    expect(await deleteFailure(task.id)).toBeNull();
    expect(await exists(task.id)).toBe(false);
    expect(await usesOf()).toBe(0);
    // 标签本身留着
    expect((await pb.collection("tags").getOne(tag)).id).toBe(tag);
  });

  test("拆分出来的子任务能单独删，原任务不能删", async () => {
    const tag = await newTag("太大了");
    const task = await newTask();
    const [first, second] = [newRecordId(), newRecordId()];
    await submit(
      splitTask(
        task,
        {
          parts: [
            { id: first, title: "列提纲", date: DAY },
            { id: second, title: "写正文", date: DAY },
          ],
          tag,
        },
        ctx,
      ),
    );
    expect(await domainSays(first)).toBe(true);
    expect(await deleteFailure(first)).toBeNull();
    expect(await exists(first)).toBe(false);
    expect(await exists(second)).toBe(true);

    expect(await domainSays(task.id)).toBe(false);
    expect(await deleteFailure(task.id)).toEqual({ kind: "stale" });
    expect(await exists(task.id)).toBe(true);
  });
});

describe("不能删的：服务器拦下，什么都不动", () => {
  test("挪过日期、顺延过、完成过、从池子排进日程的", async () => {
    const tag = await newTag("没时间");
    // 到期前挪：调整计划，不要标签
    const moved = await newTask("2027-03-11");
    await submit(moveTask(moved, { date: "2027-03-12" }, ctx));
    const deferred = await newTask();
    await submit(deferTask(deferred, { tag }, ctx));
    const done = await newTask();
    await submit(completeTask(done, ctx));
    const scheduled = await newPoolItem();
    await submit(scheduleItem(scheduled, { date: DAY }, ctx));

    for (const { id } of [moved, deferred, done, scheduled]) {
      expect(await domainSays(id)).toBe(false);
      expect(await deleteFailure(id)).toEqual({ kind: "stale" });
      expect(await exists(id)).toBe(true);
      expect(await eventCount(id)).toBe(2);
    }
  });

  test("放弃前顺延过的：不算误放弃", async () => {
    const tag = await newTag("算了");
    const task = await newTask();
    await submit(deferTask(task, { tag }, ctx));
    await submit(abandonTask(await read(task.id), { tag }, ctx));
    expect(await domainSays(task.id)).toBe(false);
    expect(await deleteFailure(task.id)).toEqual({ kind: "stale" });
    expect(await eventCount(task.id)).toBe(3);
  });

  test("一台设备看到的还没处理过，另一台刚排进日程：删除被拦下，按别处改过刷新", async () => {
    const item = await newPoolItem();
    const seen = await fetchItemActions(pb, item.id);
    // 另一台设备先排进了日程
    await submit(scheduleItem(item, { date: DAY }, ctx));

    expect(canDelete(item, seen)).toBe(true); // 这台设备还以为能删
    expect(await deleteFailure(item.id)).toEqual({ kind: "stale" });
    expect(await exists(item.id)).toBe(true);
  });

  test("周期事项的那一期不单独删（删整条周期事项，M54）", async () => {
    const recurring = await pb.collection("recurring").create({
      name: "房租",
      rule: { kind: "monthly", day: 15 },
      next_due: "2027-03-15",
      remind_days: [],
    });
    const id = newRecordId();
    await pb.collection("items").create({
      id,
      pool: "unscheduled",
      state: "scheduled",
      title: "房租",
      planned_date: "2027-03-15",
      original_date: "2027-03-15",
      recurring: recurring.id,
    });
    await pb.collection("events").create({
      item: id,
      action: "create",
      at: NOW.toISOString(),
      logical_date: DAY,
    });

    expect(await domainSays(id)).toBe(false);
    const failure = await deleteFailure(id);
    expect(failure?.kind).toBe("unknown");
    expect(await exists(id)).toBe(true);
  });

  test("已经删掉的再删一次：记录不在了，算别处改过", async () => {
    const task = await newTask();
    await deleteItem(pb, task.id);
    expect(await deleteFailure(task.id)).toEqual({ kind: "stale" });
  });
});

describe("接口", () => {
  test("要登录", async () => {
    const task = await newTask();
    const response = await server.anonymous("POST", "/api/items/delete", {
      id: task.id,
    });
    expect(response.status).toBe(401);
    expect(await exists(task.id)).toBe(true);
  });

  test("经普通的记录接口照旧删不了条目和操作记录", async () => {
    const task = await newTask();
    const [event] = await pb
      .collection("events")
      .getFullList({ filter: pb.filter("item = {:id}", { id: task.id }) });
    expect(
      (
        await server.user(
          "DELETE",
          `/api/collections/events/records/${event!.id}`,
        )
      ).status,
    ).toBe(403);
    expect(
      (await server.user("DELETE", `/api/collections/items/records/${task.id}`))
        .status,
    ).toBe(403);
    expect(await exists(task.id)).toBe(true);
  });

  test("没给 id 是 400", async () => {
    const response = await server.user("POST", "/api/items/delete", {});
    expect(response.status).toBe(400);
  });
});
