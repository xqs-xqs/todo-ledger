// 全局搜索（M27）：用应用里的查询（src/data/search.ts）对真实的 PocketBase 搜。
import PocketBase from "pocketbase";
import { afterAll, beforeAll, expect, test } from "vitest";

import { newRecordId } from "../../src/data/ids.ts";
import { SEARCH_LIMIT, searchItems } from "../../src/data/search.ts";
import { submitWrites, type Writes } from "../../src/data/writes.ts";
import { addToPool } from "../../src/domain/pools.ts";
import {
  abandonTask,
  completeTask,
  createTask,
} from "../../src/domain/schedule.ts";
import { searchTerms } from "../../src/domain/search.ts";
import type {
  ActionContext,
  ActionResult,
  Item,
  PoolContext,
} from "../../src/domain/types.ts";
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

const NOON = new Date(2027, 4, 1, 12);
const ctx: ActionContext = {
  now: NOON,
  settings: { day_boundary: "04:00", daily_limit: 99 },
  items: [],
};
const poolCtx: PoolContext = {
  now: NOON,
  settings: {
    day_boundary: "04:00",
    pool_limits: {
      idea: 50,
      unscheduled: 20,
      question: 30,
      ponder: 15,
      ask_ai: 20,
      answer: 15,
      video: 20,
      article: 20,
      want: 10,
      buy: 15,
    },
  },
  items: [],
};

function writesOf(result: ActionResult): Writes {
  if (!result.ok) throw new Error(`domain 拒绝了：${result.reason}`);
  return result;
}

async function task(title: string): Promise<Item> {
  const writes = writesOf(
    createTask({ id: newRecordId(), title, date: "2027-05-01" }, ctx),
  );
  await submitWrites(pb, writes);
  return pb.collection("items").getOne<Item>(writes.creates[0]!.id);
}

async function pooled(title: string, note = ""): Promise<Item> {
  const id = newRecordId();
  await submitWrites(
    pb,
    writesOf(addToPool({ id, pool: "question", title, note }, poolCtx)),
  );
  return pb.collection("items").getOne<Item>(id);
}

/** 关掉的条目：不占名额，造多少条都行 */
async function closed(title: string): Promise<Item> {
  return pb
    .collection("items")
    .create<Item>({ pool: "unscheduled", state: "abandoned", title });
}

const search = async (query: string) =>
  (await searchItems(pb, searchTerms(query))).items.map((item) => item.title);

test("搜一条已完成的任务：搜得到，状态是已完成；放弃的也搜得到", async () => {
  const done = await task("交十一月的水电费");
  await submitWrites(pb, writesOf(completeTask(done, ctx)));
  const dropped = await task("交水电费的发票");
  const tag = { id: newRecordId(), name: "不用了" };
  await submitWrites(pb, {
    ...writesOf(abandonTask(dropped, { tags: [tag.id] }, ctx)),
    tags: [tag],
  });

  const { items } = await searchItems(pb, ["水电费"]);
  expect(items.map((item) => [item.title, item.state])).toEqual(
    expect.arrayContaining([
      ["交十一月的水电费", "done"],
      ["交水电费的发票", "abandoned"],
    ]),
  );
  expect(items).toHaveLength(2);
});

test("每个词都要出现，标题和备注都算；英文不分大小写；不搜链接", async () => {
  await pooled("怎么写周报", "参考上周的 PR 列表");
  await pooled("周报模板");
  await pooled("PR 怎么拆小");
  await pb.collection("items").create({
    pool: "article",
    state: "abandoned",
    title: "一篇文章",
    url: "https://example.com/weekly-pr",
  });

  expect(await search("周报 pr")).toEqual(["怎么写周报"]);
  expect((await search("Pr")).sort()).toEqual(["PR 怎么拆小", "怎么写周报"]);
  expect(await search("example")).toEqual([]);
});

test("词里的 % _ \\ 照字面搜，不当通配符", async () => {
  for (const title of [
    "进度 100%",
    "100 分",
    "50%_off",
    "a_b",
    "axb",
    "C:\\x",
  ]) {
    await closed(title);
  }

  expect(await search("100%")).toEqual(["进度 100%"]);
  expect(await search("%")).toEqual(
    expect.arrayContaining(["进度 100%", "50%_off"]),
  );
  expect((await search("%")).length).toBe(2);
  expect(await search("50%_")).toEqual(["50%_off"]);
  expect((await search("_")).sort()).toEqual(["50%_off", "a_b"]);
  expect(await search("C:\\")).toEqual(["C:\\x"]);
});

test(`最多列出 ${SEARCH_LIMIT} 条，最近改过的在前；total 是一共匹配的条数`, async () => {
  const items: Item[] = [];
  for (let index = 0; index < SEARCH_LIMIT + 5; index++) {
    items.push(await closed(`批量样本 ${index}`));
  }
  // 改一下最早建的那条，它就是最近改过的
  const oldest = items[0]!;
  await pb
    .collection("items")
    .update(oldest.id, { note: "改过", version: oldest.version });

  const result = await searchItems(pb, ["批量样本"]);
  expect(result.total).toBe(SEARCH_LIMIT + 5);
  expect(result.items).toHaveLength(SEARCH_LIMIT);
  expect(result.items[0]!.id).toBe(oldest.id);
});
