// 编辑历史（v0.4 1.3）：条目被改时，服务器把 title、note、url、platform、due_date、target_count、done_count（1.6）
// 里变了的几项改之前的值记进 item_edits。
// 用应用里的读写（src/data/）和规则（src/domain/）对真实的 PocketBase 跑一遍。
import PocketBase from "pocketbase";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { deleteItem, deleteRecurring } from "../../src/data/deletion.ts";
import { newRecordId } from "../../src/data/ids.ts";
import { reorderBatches, submitWrites } from "../../src/data/writes.ts";
import { addToPool, editItem, returnToPool } from "../../src/domain/pools.ts";
import { createRecurring, enterSchedule } from "../../src/domain/recurring.ts";
import {
  createTask,
  moveTask,
  scheduleItem,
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
const LIMITS = {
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
};
const ctx = {
  now: NOW,
  settings: { day_boundary: "04:00", daily_limit: 8, pool_limits: LIMITS },
  items: [],
};

async function submit(result: ActionResult) {
  if (!result.ok) throw new Error(`domain 拒绝了：${result.reason}`);
  await submitWrites(pb, result);
}

const read = (id: string) => pb.collection("items").getOne<Item>(id);

async function newPoolItem(title = "买电池"): Promise<Item> {
  const id = newRecordId();
  await submit(
    addToPool({ id, pool: "buy", title, note: "南孚", url: "" }, ctx),
  );
  return read(id);
}

async function newTask(date = DAY): Promise<Item> {
  const id = newRecordId();
  await submit(createTask({ id, title: "写周报", date }, ctx));
  return read(id);
}

interface Edit {
  id: string;
  item: string;
  at: string;
  before: Record<string, unknown>;
}

/** 这一条的编辑历史，早的在前 */
const editsOf = (id: string) =>
  pb.collection("item_edits").getFullList<Edit>({
    filter: pb.filter("item = {:id}", { id }),
    sort: "at,created",
  });

describe("记下改之前的值", () => {
  test("改标题和备注：一条记录，before 里是改之前的两项，at 是服务器收到的时间", async () => {
    const item = await newPoolItem();
    const start = Date.now();
    await submit(editItem(item, { title: "买 5 号电池", note: "" }, ctx));

    const [edit, ...rest] = await editsOf(item.id);
    expect(rest).toEqual([]);
    expect(edit?.before).toEqual({ title: "买电池", note: "南孚" });
    const at = new Date(edit?.at ?? "").getTime();
    expect(at).toBeGreaterThanOrEqual(start - 1000);
    expect(at).toBeLessThanOrEqual(Date.now() + 1000);
  });

  test("链接、来源、截止日期也记，没变的不记", async () => {
    const item = await newPoolItem();
    await submit(
      editItem(
        item,
        { url: "example.com/a", platform: "claude", due_date: "2027-03-20" },
        ctx,
      ),
    );
    const edited = await read(item.id);
    await submit(editItem(edited, { url: "example.com/b" }, ctx));

    const edits = await editsOf(item.id);
    expect(edits.map((edit) => edit.before)).toEqual([
      { url: "", platform: "", due_date: "" },
      { url: "https://example.com/a" },
    ]);
  });

  test("进度的两个数（1.6）也记；清掉目标数时两项一起记", async () => {
    const item = await newPoolItem();
    await submit(editItem(item, { target_count: 20 }, ctx));
    await submit(editItem(await read(item.id), { done_count: 3 }, ctx));
    await submit(editItem(await read(item.id), { target_count: 0 }, ctx));

    expect(await read(item.id)).toMatchObject({
      target_count: 0,
      done_count: 0,
    });
    expect((await editsOf(item.id)).map((edit) => edit.before)).toEqual([
      { target_count: 0 },
      { done_count: 0 },
      { target_count: 20, done_count: 3 },
    ]);
  });

  test("服务器也只收非负整数", async () => {
    const item = await newPoolItem();
    for (const bad of [{ target_count: -1 }, { done_count: 2.5 }]) {
      const response = await server.user(
        "PATCH",
        `/api/collections/items/records/${item.id}`,
        { ...bad, version: item.version },
      );
      expect(response.status, JSON.stringify(bad)).toBe(400);
    }
    expect(await editsOf(item.id)).toEqual([]);
  });

  test("放回事项池时清空截止日期：也记", async () => {
    const tag = { id: newRecordId(), name: "放一放" };
    await pb.collection("tags").create(tag);
    const item = await newPoolItem();
    await submit(editItem(item, { due_date: "2027-03-20" }, ctx));
    await submit(scheduleItem(await read(item.id), { date: DAY }, ctx));
    await submit(returnToPool(await read(item.id), { tags: [tag.id] }, ctx));

    const edits = await editsOf(item.id);
    expect(edits.map((edit) => edit.before)).toEqual([
      { due_date: "" },
      { due_date: "2027-03-20" },
    ]);
  });

  test("在后台直接改：也记", async () => {
    const item = await newPoolItem();
    const response = await server.superuser(
      "PATCH",
      `/api/collections/items/records/${item.id}`,
      { title: "后台改的", version: item.version },
    );
    expect(response.status).toBe(200);

    expect((await editsOf(item.id)).map((edit) => edit.before)).toEqual([
      { title: "买电池" },
    ]);
  });
});

describe("不记的", () => {
  test("只拖动排顺序、挪日期、排进日程：没有编辑历史", async () => {
    const task = await newTask("2027-03-11");
    await submit(moveTask(task, { date: "2027-03-12" }, ctx));
    const moved = await read(task.id);
    for (const batch of reorderBatches([
      { id: moved.id, version: moved.version, changes: { rank: 5 } },
    ])) {
      await submitWrites(pb, batch);
    }
    const item = await newPoolItem();
    await submit(scheduleItem(item, { date: DAY }, ctx));

    expect((await read(task.id)).rank).toBe(5);
    expect(await editsOf(task.id)).toEqual([]);
    expect(await editsOf(item.id)).toEqual([]);
  });

  test("改的值和原来一样：不记", async () => {
    const item = await newPoolItem();
    await pb
      .collection("items")
      .update(item.id, { title: item.title, version: item.version });

    expect(await editsOf(item.id)).toEqual([]);
  });

  test("版本冲突被拒绝的修改：不记", async () => {
    const item = await newPoolItem();
    await submit(editItem(item, { title: "第一次" }, ctx));
    // 拿着旧版本再改一次
    await expect(
      submit(editItem(item, { title: "第二次" }, ctx)),
    ).rejects.toThrow();

    expect((await editsOf(item.id)).map((edit) => edit.before)).toEqual([
      { title: "买电池" },
    ]);
  });
});

describe("接口上只能读", () => {
  test("登录后能读，不能新增、改、删；没登录读不到", async () => {
    const item = await newPoolItem();
    await submit(editItem(item, { title: "改过" }, ctx));
    const [edit] = await editsOf(item.id);
    const editPath = `/api/collections/item_edits/records/${edit?.id ?? ""}`;
    const path = "/api/collections/item_edits/records";

    expect(
      (
        await server.user("POST", path, {
          item: item.id,
          at: "2027-03-10 12:00:00.000Z",
          before: {},
        })
      ).status,
    ).toBeGreaterThanOrEqual(400);
    expect(
      (
        await server.user("PATCH", editPath, {
          before: {},
        })
      ).status,
    ).toBeGreaterThanOrEqual(400);
    expect(
      (await server.user("DELETE", editPath)).status,
    ).toBeGreaterThanOrEqual(400);
    expect(await editsOf(item.id)).toHaveLength(1);

    const anonymous = await server.anonymous<{ totalItems: number }>(
      "GET",
      path,
    );
    expect(anonymous.body.totalItems).toBe(0);
  });
});

describe("随条目一起删", () => {
  test("删掉一条改过字的建错条目：它的编辑历史也没了", async () => {
    const item = await newPoolItem();
    await submit(editItem(item, { title: "写错了", note: "再改" }, ctx));
    await submit(editItem(await read(item.id), { title: "又错了" }, ctx));
    expect(await editsOf(item.id)).toHaveLength(2);

    await deleteItem(pb, item.id);

    expect(await read(item.id).catch(() => null)).toBeNull();
    const all = await pb.collection("item_edits").getFullList<Edit>();
    expect(all.filter((edit) => edit.item === item.id)).toEqual([]);
  });

  test("整条删除周期事项：日程里没动过、改过字的那一期连同编辑历史一起删", async () => {
    const recurringId = newRecordId();
    await submit(
      createRecurring(
        {
          id: recurringId,
          name: "浇花",
          rule: { kind: "every_days", days: 2 },
          next_due: DAY,
          remind_days: [],
          note: "",
        },
        ctx,
      ),
    );
    const recurring = await pb
      .collection("recurring")
      .getOne<Recurring>(recurringId);
    const periodId = newRecordId();
    await submit(
      enterSchedule(
        recurring,
        { id: periodId },
        { ...ctx, recurring: [recurring] },
      ),
    );
    await submit(editItem(await read(periodId), { note: "阳台那盆" }, ctx));
    expect(await editsOf(periodId)).toHaveLength(1);

    expect(await deleteRecurring(pb, recurringId)).toEqual({
      removed: 1,
      kept: 0,
    });
    expect(await read(periodId).catch(() => null)).toBeNull();
  });
});
