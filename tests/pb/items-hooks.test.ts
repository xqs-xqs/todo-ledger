// pb_hooks/items.pb.js：版本号乐观锁、每日上限复核。
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import { countOnDay } from "../../src/domain/schedule.ts";
import type { Item } from "../../src/domain/types.ts";
import { startPocketBase, type TestServer } from "./server.ts";

let pb: TestServer;
beforeAll(async () => {
  pb = await startPocketBase();
});
afterAll(() => pb.stop());

const records = (table: string, id = "") =>
  `/api/collections/${table}/records${id && `/${id}`}`;

type ItemRecord = Pick<
  Item,
  "id" | "state" | "title" | "planned_date" | "version"
>;

/** 钩子拒绝时的响应体：data.<字段>.code 是给应用认的标识。 */
interface Rejection {
  data: Record<string, { code: string }>;
}

/** 每条用例用不同的日期，互不占名额。 */
let day = 0;
let DATE = "";
beforeEach(() => {
  day += 1;
  DATE = `2027-01-${String(day).padStart(2, "0")}`;
});

const newItem = (fields: Partial<ItemRecord> = {}) => ({
  pool: "unscheduled",
  state: "scheduled",
  title: "任务",
  planned_date: DATE,
  original_date: DATE,
  ...fields,
});

async function create(fields: Partial<ItemRecord> = {}) {
  const { status, body } = await pb.user<ItemRecord>(
    "POST",
    records("items"),
    newItem(fields),
  );
  expect(status).toBe(200);
  return body;
}

const update = (id: string, body: Partial<ItemRecord>, api = pb.user) =>
  api<ItemRecord & Rejection>("PATCH", records("items", id), body);

const read = async (id: string) =>
  (await pb.user<ItemRecord>("GET", records("items", id))).body;

async function setDailyLimit(limit: number) {
  const list = await pb.user<{ items: { id: string }[] }>(
    "GET",
    `${records("settings")}?filter=${encodeURIComponent("key='daily_limit'")}`,
  );
  const { status } = await pb.user(
    "PATCH",
    records("settings", list.body.items[0]?.id),
    { value: limit },
  );
  expect(status).toBe(200);
}

const event = (item: string, action: string) => ({
  item,
  action,
  at: new Date(2027, 0, 1, 12).toISOString(),
  logical_date: "2027-01-01",
});

interface BatchFailure {
  data: { requests: Record<string, { response: Rejection }> };
}

const batch = (requests: { method: string; url: string; body: unknown }[]) =>
  pb.user<BatchFailure>("POST", "/api/batch", { requests });

const completeInBatch = (item: ItemRecord, version: number) =>
  batch([
    {
      method: "PATCH",
      url: records("items", item.id),
      body: { state: "done", version },
    },
    {
      method: "POST",
      url: records("events"),
      body: event(item.id, "complete"),
    },
  ]);

const eventCount = async (item: string) =>
  (
    await pb.user<{ totalItems: number }>(
      "GET",
      `${records("events")}?filter=${encodeURIComponent(`item='${item}'`)}`,
    )
  ).body.totalItems;

// ---------- 版本号乐观锁 ----------

test("乐观锁：带上读到的版本号才能改，改完版本号 +1", async () => {
  const item = await create();
  expect(item.version).toBe(0);

  const first = await update(item.id, { title: "改一次", version: 0 });
  expect(first.status).toBe(200);
  expect(first.body.version).toBe(1);

  const second = await update(item.id, { title: "改两次", version: 1 });
  expect(second.status).toBe(200);
  expect(second.body.version).toBe(2);
});

test("乐观锁：别处已经改过，拿旧版本号来改被拒绝，内容不被覆盖", async () => {
  const item = await create();
  await update(item.id, { title: "另一台设备改的", version: 0 });

  const stale = await update(item.id, { title: "这台设备改的", version: 0 });

  expect(stale.status).toBe(409);
  expect(stale.body.data.version?.code).toBe("version_conflict");
  expect(await read(item.id)).toMatchObject({
    title: "另一台设备改的",
    version: 1,
  });
});

test("乐观锁：不带版本号、带比库里新的版本号，都被拒绝", async () => {
  const item = await create();

  const missing = await update(item.id, { title: "没带版本号" });
  expect(missing.status).toBe(400);
  expect(missing.body.data.version?.code).toBe("version_required");

  const ahead = await update(item.id, { title: "版本号超前", version: 5 });
  expect(ahead.status).toBe(409);

  expect((await read(item.id)).title).toBe("任务");
});

test("乐观锁：后台（超级用户）也一样，改成旧版本号被拒绝", async () => {
  const item = await create();
  await update(item.id, { title: "改过一次", version: 0 });

  const stale = await update(item.id, { version: 0 }, pb.superuser);
  expect(stale.status).toBe(409);

  // 后台只改别的字段时，表单里带的是当前版本号，照常放行
  const fresh = await update(
    item.id,
    { title: "后台改的", version: 1 },
    pb.superuser,
  );
  expect(fresh.status).toBe(200);
  expect(fresh.body.version).toBe(2);
});

test("batch 里的每一步也过钩子：版本号对，条目和操作记录一起成功", async () => {
  const item = await create();

  const result = await completeInBatch(item, 0);

  expect(result.status).toBe(200);
  expect(await read(item.id)).toMatchObject({ state: "done", version: 1 });
  expect(await eventCount(item.id)).toBe(1);
});

test("batch 里版本号旧了：整批失败，操作记录也不落库，响应里能认出是版本冲突", async () => {
  const item = await create();
  await update(item.id, { title: "别处改过", version: 0 });

  const result = await completeInBatch(item, 0);

  expect(result.status).toBe(400);
  expect(result.body.data.requests["0"]?.response.data.version?.code).toBe(
    "version_conflict",
  );
  expect(await read(item.id)).toMatchObject({ state: "scheduled", version: 1 });
  expect(await eventCount(item.id)).toBe(0);
});

test("两台设备同时处理同一条：只有一个成功，操作记录只有一条", async () => {
  const item = await create();

  const results = await Promise.all(
    Array.from({ length: 8 }, () => completeInBatch(item, 0)),
  );

  expect(results.filter((result) => result.status === 200)).toHaveLength(1);
  expect(await read(item.id)).toMatchObject({ state: "done", version: 1 });
  expect(await eventCount(item.id)).toBe(1);
});

test("不走 batch 的单条更新同时到：也只有一个成功", async () => {
  const item = await create();

  const results = await Promise.all(
    Array.from({ length: 8 }, (_, index) =>
      update(item.id, { title: `第 ${index} 个请求`, version: 0 }),
    ),
  );

  expect(results.filter((result) => result.status === 200)).toHaveLength(1);
  expect((await read(item.id)).version).toBe(1);
});

// ---------- 每日上限 ----------

test("每日上限：那天满了就不能再新建，别的日子不受影响", async () => {
  await setDailyLimit(2);
  await create();
  await create();

  const third = await pb.user<Rejection>("POST", records("items"), newItem());
  expect(third.status).toBe(400);
  expect(third.body.data.planned_date?.code).toBe("day_full");

  await create({ planned_date: "2027-03-01" });
});

test("同一条新建重试（上一次其实存上了），那天后来满了：仍报 id 重复，不报满了，应用才认得出已经存上", async () => {
  await setDailyLimit(2);
  const first = await create({ id: "retrytest000001" });
  await create();

  const retry = await pb.user<Rejection>(
    "POST",
    records("items"),
    newItem({ id: first.id }),
  );
  expect(retry.status).toBe(400);
  expect(retry.body.data.id?.code).toBe("validation_not_unique");
  expect(retry.body.data.planned_date).toBeUndefined();
});

test("每日上限：做完一条就空出一个名额", async () => {
  await setDailyLimit(2);
  const first = await create();
  await create();

  await update(first.id, { state: "done", version: 0 });

  await create();
});

test("每日上限：挪到已满的那天、从池子排进已满的那天，都被拒绝", async () => {
  await setDailyLimit(2);
  await create();
  await create();
  const elsewhere = await create({ planned_date: "2027-03-02" });
  const pooled = await create({ state: "pooled", planned_date: "" });

  const moved = await update(elsewhere.id, { planned_date: DATE, version: 0 });
  expect(moved.status).toBe(400);
  expect(moved.body.data.planned_date?.code).toBe("day_full");

  const scheduled = await update(pooled.id, {
    state: "scheduled",
    planned_date: DATE,
    version: 0,
  });
  expect(scheduled.status).toBe(400);
});

test("每日上限：取消完成不拦；满的那天改标题也不拦", async () => {
  await setDailyLimit(2);
  const done = await create();
  await update(done.id, { state: "done", version: 0 });
  const other = await create();
  await create();

  const uncomplete = await update(done.id, { state: "scheduled", version: 1 });
  expect(uncomplete.status).toBe(200);

  const rename = await update(other.id, { title: "改个名字", version: 0 });
  expect(rename.status).toBe(200);
});

test("每日上限：batch 里超了，整批失败，响应里能认出是那天满了", async () => {
  await setDailyLimit(1);
  await create();

  const id = "batchnewitem001";
  const result = await batch([
    { method: "POST", url: records("items"), body: newItem({ id }) },
    { method: "POST", url: records("events"), body: event(id, "create") },
  ]);

  expect(result.status).toBe(400);
  expect(result.body.data.requests["0"]?.response.data.planned_date?.code).toBe(
    "day_full",
  );
  expect((await pb.user("GET", records("items", id))).status).toBe(404);
});

test("两台设备同时往同一天加：不会超出上限", async () => {
  await setDailyLimit(3);

  const results = await Promise.all(
    Array.from({ length: 8 }, (_, index) => {
      const id = `concurrent${String(index).padStart(5, "0")}`;
      return batch([
        { method: "POST", url: records("items"), body: newItem({ id }) },
        { method: "POST", url: records("events"), body: event(id, "create") },
      ]);
    }),
  );

  expect(results.filter((result) => result.status === 200)).toHaveLength(3);
});

test("不走 batch 的单条新建同时到：也不会超出上限", async () => {
  await setDailyLimit(3);

  const results = await Promise.all(
    Array.from({ length: 8 }, () =>
      pb.user("POST", records("items"), newItem()),
    ),
  );

  expect(results.filter((result) => result.status === 200)).toHaveLength(3);
});

test("钩子和 domain 数名额的方法一致", async () => {
  // 同一天里各种状态的条目，外加别的日子和池子里的
  const mixed: Pick<Item, "state" | "planned_date">[] = [
    { state: "scheduled", planned_date: DATE },
    { state: "scheduled", planned_date: DATE },
    { state: "done", planned_date: DATE },
    { state: "abandoned", planned_date: DATE },
    { state: "split", planned_date: DATE },
    { state: "scheduled", planned_date: "2027-03-03" },
    { state: "pooled", planned_date: "" },
  ];
  await setDailyLimit(50);
  for (const fields of mixed) await create(fields);
  const counted = countOnDay(mixed, DATE);
  expect(counted).toBe(2);

  // 上限正好等于 domain 数出来的数：服务器认为满了
  await setDailyLimit(counted);
  const full = await pb.user("POST", records("items"), newItem());
  expect(full.status).toBe(400);

  // 上限多一个：服务器放行
  await setDailyLimit(counted + 1);
  await create();
});
