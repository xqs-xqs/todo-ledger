// pb_hooks/items.pb.js：池子的名额上限复核。每条用例用不同的池子，互不占名额。
import { afterAll, beforeAll, expect, test } from "vitest";

import { countInPool } from "../../src/domain/pools.ts";
import { POOLS, type Item, type Pool } from "../../src/domain/types.ts";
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
  "id" | "pool" | "state" | "title" | "planned_date" | "version"
>;

interface Rejection {
  data: Record<string, { code: string }>;
}

interface BatchFailure {
  data: { requests: Record<string, { response: Rejection }> };
}

/** 把某个池子的上限设成 limit，其余池子 50。 */
async function setPoolLimit(pool: Pool, limit: number) {
  const list = await pb.user<{ items: { id: string }[] }>(
    "GET",
    `${records("settings")}?filter=${encodeURIComponent("key='pool_limits'")}`,
  );
  const value = Object.fromEntries(
    POOLS.map((name) => [name, name === pool ? limit : 50]),
  );
  const { status } = await pb.user(
    "PATCH",
    records("settings", list.body.items[0]?.id),
    { value },
  );
  expect(status).toBe(200);
}

const pooledItem = (pool: Pool, fields: Partial<ItemRecord> = {}) => ({
  pool,
  state: "pooled",
  title: "条目",
  ...fields,
});

const add = (pool: Pool, fields: Partial<ItemRecord> = {}) =>
  pb.user<ItemRecord & Rejection>(
    "POST",
    records("items"),
    pooledItem(pool, fields),
  );

async function created(pool: Pool, fields: Partial<ItemRecord> = {}) {
  const { status, body } = await add(pool, fields);
  expect(status).toBe(200);
  return body;
}

const update = (item: ItemRecord, body: Partial<ItemRecord>) =>
  pb.user<ItemRecord & Rejection>("PATCH", records("items", item.id), {
    version: item.version,
    ...body,
  });

const batch = (requests: { method: string; url: string; body: unknown }[]) =>
  pb.user<BatchFailure>("POST", "/api/batch", { requests });

test("池子满了就不能再新建进去，响应里能认出是池子满了；别的池子不受影响", async () => {
  await setPoolLimit("question", 2);
  await created("question");
  await created("question");

  const third = await add("question");
  expect(third.status).toBe(400);
  expect(third.body.data.pool?.code).toBe("pool_full");

  await created("ponder");
});

test("拖进日程就空出名额；放回已满的池子被拒绝", async () => {
  await setPoolLimit("ask_ai", 2);
  const first = await created("ask_ai");
  await created("ask_ai");

  const scheduled = await update(first, {
    state: "scheduled",
    planned_date: "2027-02-01",
  });
  expect(scheduled.status).toBe(200);
  const filler = await created("ask_ai");

  const returned = await update(scheduled.body, {
    state: "pooled",
    planned_date: "",
  });
  expect(returned.status).toBe(400);
  expect(returned.body.data.pool?.code).toBe("pool_full");

  // 处理掉一条，就放得回去
  await update(filler, { state: "done" });
  expect(
    (await update(scheduled.body, { state: "pooled", planned_date: "" }))
      .status,
  ).toBe(200);
});

test("一进一出：同一个 batch 里先关掉一条再进新的，成功；顺序反了整批失败", async () => {
  await setPoolLimit("answer", 1);
  const old = await created("answer");

  const reversed = await batch([
    { method: "POST", url: records("items"), body: pooledItem("answer") },
    {
      method: "PATCH",
      url: records("items", old.id),
      body: { state: "done", version: old.version },
    },
  ]);
  expect(reversed.status).toBe(400);
  expect(reversed.body.data.requests["0"]?.response.data.pool?.code).toBe(
    "pool_full",
  );

  const result = await batch([
    {
      method: "PATCH",
      url: records("items", old.id),
      body: { state: "done", version: old.version },
    },
    { method: "POST", url: records("items"), body: pooledItem("answer") },
  ]);
  expect(result.status).toBe(200);
});

test("换池进已满的池子被拒绝；同一个池子里改文字、满了以后取消完成，都不拦", async () => {
  await setPoolLimit("video", 1);
  const inVideo = await created("video");
  const inArticle = await created("article");

  const moved = await update(inArticle, { pool: "video" });
  expect(moved.status).toBe(400);
  expect(moved.body.data.pool?.code).toBe("pool_full");

  // 完成后池子空出来，另一条进去，池子又满了
  const done = await update(inVideo, { state: "done" });
  const other = await created("video");
  expect((await update(other, { title: "满了也能改名字" })).status).toBe(200);
  // 误勾了，取消完成回到池子：纠错，不拦
  expect((await update(done.body, { state: "pooled" })).status).toBe(200);
});

test("调低上限后已经超出的不动，但回到上限以下之前进不来", async () => {
  await setPoolLimit("want", 3);
  const items = [
    await created("want"),
    await created("want"),
    await created("want"),
  ];
  await setPoolLimit("want", 1);

  expect((await add("want")).status).toBe(400);
  // 关掉一条还剩 2 条，仍超出
  await update(items[0]!, { state: "abandoned" });
  expect((await add("want")).status).toBe(400);
  await update(items[1]!, { state: "abandoned" });
  expect((await add("want")).status).toBe(400);
  await update(items[2]!, { state: "abandoned" });
  expect((await add("want")).status).toBe(200);
});

test("两台设备同时往同一个池子加：不会超出上限", async () => {
  await setPoolLimit("buy", 3);

  const results = await Promise.all(
    Array.from({ length: 8 }, () => add("buy")),
  );

  expect(results.filter((result) => result.status === 200)).toHaveLength(3);
});

test("钩子和 domain 数名额的方法一致", async () => {
  // 同一个池子里各种状态的条目，外加别的池子的
  const mixed: Pick<Item, "id" | "pool" | "state" | "planned_date">[] = [
    { id: "", pool: "idea", state: "pooled", planned_date: "" },
    { id: "", pool: "idea", state: "pooled", planned_date: "" },
    { id: "", pool: "idea", state: "scheduled", planned_date: "2027-02-02" },
    { id: "", pool: "idea", state: "done", planned_date: "" },
    { id: "", pool: "idea", state: "abandoned", planned_date: "" },
    { id: "", pool: "idea", state: "archived", planned_date: "" },
    { id: "", pool: "unscheduled", state: "pooled", planned_date: "" },
  ];
  await setPoolLimit("idea", 50);
  for (const { pool, state, planned_date } of mixed) {
    await created(pool, { state, planned_date });
  }
  const counted = countInPool(mixed, "idea");
  expect(counted).toBe(2);

  // 上限正好等于 domain 数出来的数：服务器认为满了
  await setPoolLimit("idea", counted);
  expect((await add("idea")).status).toBe(400);

  // 上限多一个：服务器放行
  await setPoolLimit("idea", counted + 1);
  await created("idea");
});
