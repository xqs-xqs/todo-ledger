// src/data/：用应用里同一套代码（SDK + batch 拼装 + 错误分类）对真实的 PocketBase 跑一遍。
import PocketBase from "pocketbase";
import { afterAll, beforeAll, expect, test } from "vitest";

import { classifyError } from "../../src/data/errors.ts";
import { newRecordId } from "../../src/data/ids.ts";
import { fetchSettings } from "../../src/data/settings.ts";
import { submitWrites, type Writes } from "../../src/data/writes.ts";
import { completeTask, createTask } from "../../src/domain/schedule.ts";
import type {
  ActionContext,
  ActionResult,
  Item,
} from "../../src/domain/types.ts";
import { startPocketBase, USER, type TestServer } from "./server.ts";

let server: TestServer;
let pb: PocketBase;
beforeAll(async () => {
  server = await startPocketBase();
  pb = new PocketBase(server.url);
  await pb.collection("users").authWithPassword(USER.email, USER.password);
});
afterAll(() => server.stop());

const NOON = new Date(2027, 4, 1, 12);
const ctx = (daily_limit = 8): ActionContext => ({
  now: NOON,
  settings: { day_boundary: "04:00", daily_limit },
  items: [],
});

function writesOf(result: ActionResult): Writes {
  if (!result.ok) throw new Error(`domain 拒绝了：${result.reason}`);
  return result;
}

/** 提交，返回失败的分类；成功返回 null */
async function trySubmit(writes: Writes) {
  try {
    await submitWrites(pb, writes);
    return null;
  } catch (error) {
    return classifyError(error);
  }
}

const newTask = (date: string, title = "任务") =>
  writesOf(createTask({ id: newRecordId(), title, date }, ctx()));

test("设置表的默认值能被 parseSettings 读出来", async () => {
  const settings = await fetchSettings(pb);
  expect(settings.day_boundary).toBe("04:00");
  expect(settings.daily_limit).toBe(8);
});

test("新建：条目和操作记录一次提交", async () => {
  const writes = newTask("2027-05-01", "买牛奶");
  expect(await trySubmit(writes)).toBeNull();

  const id = writes.creates[0]!.id;
  const item = await pb.collection("items").getOne<Item>(id);
  expect(item).toMatchObject({ title: "买牛奶", state: "scheduled" });
  const events = await pb.collection("events").getFullList<{ action: string }>({
    filter: pb.filter("item = {:id}", { id }),
  });
  expect(events.map((event) => event.action)).toEqual(["create"]);
});

test("同一份写入重试：服务器说 id 已存在，认作已经存上了，不会多出一条", async () => {
  const writes = newTask("2027-05-02");
  await submitWrites(pb, writes);

  expect(await trySubmit(writes)).toEqual({ kind: "already_saved" });
  const events = await pb.collection("events").getFullList({
    filter: pb.filter("item = {:id}", { id: writes.creates[0]!.id }),
  });
  expect(events).toHaveLength(1);
});

test("拿旧版本号提交：认作别处改过", async () => {
  const writes = newTask("2027-05-03");
  await submitWrites(pb, writes);
  const item = await pb.collection("items").getOne<Item>(writes.creates[0]!.id);

  await submitWrites(pb, writesOf(completeTask(item, ctx())));
  // 这台设备还拿着完成之前读到的那份
  const stale = await trySubmit(writesOf(completeTask(item, ctx())));

  expect(stale).toEqual({ kind: "stale" });
});

test("服务器复核发现那天满了：认作 day_full", async () => {
  const settings = await pb
    .collection("settings")
    .getFirstListItem(pb.filter("key = 'daily_limit'"));
  await pb.collection("settings").update(settings.id, { value: 1 });
  try {
    await submitWrites(pb, newTask("2027-05-04"));
    // domain 那边以为还有空（本机的数据旧了），交给服务器拦
    expect(await trySubmit(newTask("2027-05-04"))).toEqual({
      kind: "day_full",
    });
  } finally {
    await pb.collection("settings").update(settings.id, { value: 8 });
  }
});

test("连不上服务器：认作 network", async () => {
  const offline = new PocketBase("http://127.0.0.1:9");
  await expect(
    submitWrites(offline, newTask("2027-05-05")).catch(classifyError),
  ).resolves.toEqual({ kind: "network" });
});
