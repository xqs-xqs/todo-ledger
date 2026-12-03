// 删除建错的条目（v0.3 M52）：pb_hooks/deletion.pb.js 的删除接口，用应用里的读写（src/data/）
// 和规则（src/domain/deletion.ts）对真实的 PocketBase 跑一遍：domain 说能删的，服务器删得掉；说不能删的，服务器也拦下。
import PocketBase from "pocketbase";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import {
  deleteItem,
  deleteRecurring,
  fetchActionsByItem,
  fetchItemActions,
} from "../../src/data/deletion.ts";
import { classifyError } from "../../src/data/errors.ts";
import { newRecordId } from "../../src/data/ids.ts";
import { fetchTagUses } from "../../src/data/tags.ts";
import { submitWrites } from "../../src/data/writes.ts";
import { canDelete, recurringDeletion } from "../../src/domain/deletion.ts";
import { addDays } from "../../src/domain/dates.ts";
import { addToPool, editItem } from "../../src/domain/pools.ts";
import {
  createRecurring,
  enterSchedule,
  setStopped,
  type RecurringInput,
} from "../../src/domain/recurring.ts";
import {
  abandonTask,
  completeTask,
  createTask,
  deferTask,
  moveTask,
  scheduleItem,
  splitTask,
} from "../../src/domain/schedule.ts";
import type { ActionResult, Item, Recurring } from "../../src/domain/types.ts";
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
    await submit(abandonTask(task, { tags: [tag] }, ctx));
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
          tags: [tag],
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
    await submit(deferTask(deferred, { tags: [tag] }, ctx));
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
    await submit(deferTask(task, { tags: [tag] }, ctx));
    await submit(abandonTask(await read(task.id), { tags: [tag] }, ctx));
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

// ---- 整条删除周期事项（M54） ----

/** 第 offset 天中午（DAY 是第 0 天） */
const on = (offset: number) => {
  const now = new Date(NOW.getTime() + offset * 86_400_000);
  return { ...ctx, now };
};

async function newRecurring(overrides: Partial<RecurringInput> = {}) {
  const id = newRecordId();
  await submit(
    createRecurring(
      {
        id,
        name: "浇花",
        rule: { kind: "every_days", days: 2 },
        next_due: DAY,
        remind_days: [],
        note: "",
        ...overrides,
      },
      ctx,
    ),
  );
  return readRecurring(id);
}

const readRecurring = (id: string) =>
  pb.collection("recurring").getOne<Recurring>(id);

/** 这一期进日程，返回那条任务 */
async function enter(recurring: Recurring, offset: number): Promise<Item> {
  const id = newRecordId();
  const at = { ...on(offset), recurring: [recurring] };
  await submit(enterSchedule(await readRecurring(recurring.id), { id }, at));
  return read(id);
}

const recurringFailure = (id: string) =>
  deleteRecurring(pb, id).then(
    () => null,
    (error: unknown) => classifyError(error),
  );

describe("整条删除周期事项（M54）", () => {
  test("日程里没动过的那一期一起删；以前完成、跳过的几期留着，不再指向它", async () => {
    const tag = await newTag("出差");
    const water = await newRecurring();
    // 第 0 天那期完成，第 2 天那期跳过，第 4 天那期进了日程还没动
    const first = await enter(water, 0);
    await submit(
      completeTask(first, {
        ...on(0),
        recurring: [await readRecurring(water.id)],
      }),
    );
    const second = await enter(water, 2);
    await submit(
      abandonTask(
        second,
        { tags: [tag] },
        { ...on(2), recurring: [await readRecurring(water.id)] },
      ),
    );
    const third = await enter(water, 4);

    // domain 怎么判断，和服务器怎么做对照
    const ids = [first.id, second.id, third.id];
    const actions = await fetchActionsByItem(pb, ids);
    const instances = await Promise.all(
      ids.map(async (id) => ({
        item: await read(id),
        actions: actions.get(id) ?? [],
      })),
    );
    expect(recurringDeletion(instances)).toEqual({
      remove: [third.id],
      detach: [first.id, second.id],
    });

    expect(await deleteRecurring(pb, water.id)).toEqual({
      removed: 1,
      kept: 2,
    });

    expect(await readRecurring(water.id).catch(() => null)).toBeNull();
    expect(await exists(third.id)).toBe(false);
    expect(await eventCount(third.id)).toBe(0);
    for (const kept of [first, second]) {
      const now = await read(kept.id);
      expect(now.recurring).toBe("");
      expect(now.version).toBe(kept.version + 2); // 完成或跳过时 +1，删周期事项时又 +1
      expect(await eventCount(kept.id)).toBe(2);
    }
    expect((await read(first.id)).state).toBe("done");
    expect((await read(second.id)).state).toBe("abandoned");
  });

  test("挪过日期的那一期留在日程里，变成普通任务：完成时不再推下一期", async () => {
    // 提前 2 天进日程：第 0 天进来，到期是第 2 天
    const water = await newRecurring({
      next_due: addDays(DAY, 2),
      remind_days: [2],
    });
    const period = await enter(water, 0);
    // 到期前挪：调整计划，只改哪天做
    await submit(moveTask(period, { date: addDays(DAY, 1) }, on(0)));

    expect(await deleteRecurring(pb, water.id)).toEqual({
      removed: 0,
      kept: 1,
    });
    const kept = await read(period.id);
    expect(kept).toMatchObject({
      state: "scheduled",
      recurring: "",
      planned_date: addDays(DAY, 1),
    });
    // 没有周期事项也能完成，只改它自己
    const done = completeTask(kept, on(1));
    expect(done.ok && done.recurringUpdates).toBeFalsy();
    await submit(done);
  });

  test("拿着删除前的版本号改留下的那一期：版本冲突，刷新后是普通任务", async () => {
    // 提前 2 天进日程：第 0 天进来，到期是第 2 天
    const water = await newRecurring({
      next_due: addDays(DAY, 2),
      remind_days: [2],
    });
    const period = await enter(water, 0);
    await submit(moveTask(period, { date: addDays(DAY, 1) }, on(0)));
    const stale = await read(period.id);
    await deleteRecurring(pb, water.id);

    const failure = await submitWrites(pb, {
      creates: [],
      updates: [
        { id: stale.id, version: stale.version, changes: { title: "改名" } },
      ],
      events: [],
    }).then(
      () => null,
      (error: unknown) => classifyError(error),
    );
    expect(failure).toEqual({ kind: "stale" });
  });

  test("停用的、一期都没进过日程的也能删", async () => {
    const water = await newRecurring({ next_due: addDays(DAY, 20) });
    await submit(setStopped(water, true, ctx));
    expect(await deleteRecurring(pb, water.id)).toEqual({
      removed: 0,
      kept: 0,
    });
    expect(await readRecurring(water.id).catch(() => null)).toBeNull();
  });

  test("已经删掉的再删一次：算别处改过", async () => {
    const water = await newRecurring();
    await deleteRecurring(pb, water.id);
    expect(await recurringFailure(water.id)).toEqual({ kind: "stale" });
  });

  test("要登录；经普通的记录接口照旧删不了周期事项", async () => {
    const water = await newRecurring();
    expect(
      (
        await server.anonymous("POST", "/api/recurring/delete", {
          id: water.id,
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await server.user(
          "DELETE",
          `/api/collections/recurring/records/${water.id}`,
        )
      ).status,
    ).toBe(403);
    expect((await readRecurring(water.id)).id).toBe(water.id);
  });
});
