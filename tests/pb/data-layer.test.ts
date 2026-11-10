// src/data/：用应用里同一套代码（SDK + batch 拼装 + 错误分类）对真实的 PocketBase 跑一遍。
import PocketBase from "pocketbase";
import { afterAll, beforeAll, expect, test } from "vitest";

import { classifyError } from "../../src/data/errors.ts";
import { newRecordId } from "../../src/data/ids.ts";
import { fetchActiveItems } from "../../src/data/items.ts";
import { fetchSettings } from "../../src/data/settings.ts";
import { fetchTagUses, fetchTags } from "../../src/data/tags.ts";
import { savedItem, submitWrites, type Writes } from "../../src/data/writes.ts";
import {
  abandonTask,
  completeTask,
  createTask,
  deferTask,
  moveTask,
  splitTask,
  uncompleteTask,
} from "../../src/domain/schedule.ts";
import { pickTagByName, rankTags } from "../../src/domain/tags.ts";
import type {
  ActionContext,
  ActionResult,
  DeferContext,
  Item,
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

test("今天列表的查询：未处理的全部取回，完成的只取今天完成的；取消完成清掉完成日期", async () => {
  const TODAY = "2027-05-01";
  const [overdue, today, later, doneToday, doneEarlier] = await Promise.all(
    ["2027-05-01", "2027-05-01", "2027-05-20", "2027-05-01", "2027-05-01"].map(
      async (date) => {
        const writes = newTask(date);
        await submitWrites(pb, writes);
        return pb.collection("items").getOne<Item>(writes.creates[0]!.id);
      },
    ),
  );
  await submitWrites(pb, writesOf(completeTask(doneToday!, ctx())));
  // “昨天”完成的：完成那一刻的逻辑日期是 4/30
  const yesterday = { ...ctx(), now: new Date(2027, 3, 30, 12) };
  await submitWrites(pb, writesOf(completeTask(doneEarlier!, yesterday)));

  const ids = (await fetchActiveItems(pb, TODAY)).map((item) => item.id);
  expect(ids).toEqual(
    expect.arrayContaining([overdue!.id, today!.id, later!.id, doneToday!.id]),
  );
  expect(ids).not.toContain(doneEarlier!.id);

  const done = await pb.collection("items").getOne<Item>(doneToday!.id);
  expect(done.done_date).toBe(TODAY);
  await submitWrites(pb, writesOf(uncompleteTask(done, ctx())));
  expect(
    await pb.collection("items").getOne<Item>(doneToday!.id),
  ).toMatchObject({ state: "scheduled", done_date: "" });
});

async function created(date: string) {
  const writes = newTask(date);
  await submitWrites(pb, writes);
  return pb.collection("items").getOne<Item>(writes.creates[0]!.id);
}

test("当场新建的标签和改期一起提交；之后按使用次数排在前面", async () => {
  const item = await created("2027-05-01");
  const picked = pickTagByName("没时间", await fetchTags(pb), newRecordId());
  expect(picked?.create).not.toBeNull();

  const result = moveTask(
    item,
    { date: "2027-05-06", tag: picked!.tag.id },
    ctx(),
  );
  await submitWrites(pb, { ...writesOf(result), tags: [picked!.create!] });

  expect(await pb.collection("items").getOne<Item>(item.id)).toMatchObject({
    planned_date: "2027-05-06",
    reschedule_count: 1,
  });
  const tags = await fetchTags(pb);
  const uses = await fetchTagUses(pb);
  expect(uses).toContainEqual({ tag: picked!.tag.id, action: "reschedule" });
  expect(rankTags(tags, uses, "reschedule")[0]?.name).toBe("没时间");

  // 再输入同名的，用已有的那个，不重复建
  expect(pickTagByName(" 没时间", tags, newRecordId())?.create).toBeNull();
});

test("动作失败时，当场新建的标签也不落库", async () => {
  const item = await created("2027-05-01");
  await submitWrites(pb, writesOf(completeTask(item, ctx())));
  const tag = { id: newRecordId(), name: "这个不该留下" };

  // 还拿着完成之前的那份去放弃：版本冲突，整批回滚
  const failure = await trySubmit({
    ...writesOf(abandonTask(item, { tag: tag.id }, ctx())),
    tags: [tag],
  });

  expect(failure).toEqual({ kind: "stale" });
  expect((await fetchTags(pb)).map((t) => t.name)).not.toContain(tag.name);
});

test("放弃：状态变已放弃，操作记录带标签", async () => {
  const item = await created("2027-05-01");
  const tag = { id: newRecordId(), name: "不想做了" };

  await submitWrites(pb, {
    ...writesOf(abandonTask(item, { tag: tag.id }, ctx())),
    tags: [tag],
  });

  expect((await pb.collection("items").getOne<Item>(item.id)).state).toBe(
    "abandoned",
  );
  expect(await fetchTagUses(pb)).toContainEqual({
    tag: tag.id,
    action: "abandon",
  });
});

async function setDailyLimit(value: number) {
  const row = await pb
    .collection("settings")
    .getFirstListItem(pb.filter("key = 'daily_limit'"));
  await pb.collection("settings").update(row.id, { value });
}

const deferCtx = (now: Date): DeferContext => ({
  now,
  settings: {
    day_boundary: "04:00",
    daily_limit: 8,
    defer_threshold: 3,
    defer_basis: "delay_days",
  },
  items: [],
});

test("顺延：挪到明天、连续顺延次数 +1、原定日期不动；明天满了由服务器拦下", async () => {
  const now = new Date(2027, 5, 10, 12);
  const item = await created("2027-06-10");
  const tag = { id: newRecordId(), name: "今天太累" };

  await submitWrites(pb, {
    ...writesOf(deferTask(item, { tag: tag.id }, deferCtx(now))),
    tags: [tag],
  });

  expect(await pb.collection("items").getOne<Item>(item.id)).toMatchObject({
    planned_date: "2027-06-11",
    original_date: "2027-06-10",
    defer_streak: 1,
  });
  expect(await fetchTagUses(pb)).toContainEqual({
    tag: tag.id,
    action: "defer",
  });

  // 6/11 已经有刚顺延过去的那条；上限调成 1 后再顺延一条过去
  const other = await created("2027-06-10");
  await setDailyLimit(1);
  try {
    expect(
      await trySubmit(
        writesOf(deferTask(other, { tag: tag.id }, deferCtx(now))),
      ),
    ).toEqual({ kind: "day_full" });
  } finally {
    await setDailyLimit(8);
  }
});

test("补做里补勾：完成日期记在计划那天，不在今天的列表里；撤销时用推算的版本号，服务器认", async () => {
  const item = await created("2027-06-20");
  const nextMorning = { ...ctx(), now: new Date(2027, 5, 21, 9) };

  const result = completeTask(item, nextMorning);
  await submitWrites(pb, writesOf(result));

  expect((await pb.collection("items").getOne<Item>(item.id)).done_date).toBe(
    "2027-06-20",
  );
  expect(
    (await fetchActiveItems(pb, "2027-06-21")).map((active) => active.id),
  ).not.toContain(item.id);

  const done = savedItem(item, writesOf(result).updates[0]!);
  await submitWrites(pb, writesOf(uncompleteTask(done, nextMorning)));
  expect(await pb.collection("items").getOne<Item>(item.id)).toMatchObject({
    state: "scheduled",
    done_date: "",
  });
});

test("拆分：原任务先关闭、让出名额，满额那天也能拆一条回去；子任务继承字段，记拆分和各自的新建", async () => {
  const splitCtx: ActionContext = {
    now: new Date(2027, 6, 1, 12),
    settings: { day_boundary: "04:00", daily_limit: 2 },
    items: [], // 本机以为那天是空的，名额全靠服务器数
  };
  const parent = await created("2027-07-01");
  await created("2027-07-01");
  const crowded = await created("2027-07-03");
  await created("2027-07-03");
  const tag = { id: newRecordId(), name: "太大了" };
  const part = (title: string, date: string) => ({
    id: newRecordId(),
    title,
    date,
  });

  await setDailyLimit(2);
  try {
    // 7/1 已经有原任务和另一条，正好 2 条满；拆一条回 7/1、一条去 7/2
    const parts = [part("列提纲", "2027-07-01"), part("写正文", "2027-07-02")];
    const result = splitTask(parent, { parts, tag: tag.id }, splitCtx);
    expect(await trySubmit({ ...writesOf(result), tags: [tag] })).toBeNull();

    expect((await pb.collection("items").getOne<Item>(parent.id)).state).toBe(
      "split",
    );
    const children = await pb.collection("items").getFullList<Item>({
      filter: pb.filter("parent = {:id}", { id: parent.id }),
      sort: "planned_date",
    });
    expect(children).toMatchObject([
      {
        title: "列提纲",
        planned_date: "2027-07-01",
        original_date: "2027-07-01",
      },
      {
        title: "写正文",
        planned_date: "2027-07-02",
        original_date: "2027-07-01",
      },
    ]);
    const events = await pb
      .collection("events")
      .getFullList<{ item: string; action: string; tag: string }>({
        filter: pb.filter("item = {:a} || item = {:b} || item = {:c}", {
          a: parent.id,
          b: parts[0]!.id,
          c: parts[1]!.id,
        }),
      });
    expect(events.map((event) => [event.item, event.action])).toEqual(
      expect.arrayContaining([
        [parent.id, "split"],
        [parts[0]!.id, "create"],
        [parts[1]!.id, "create"],
      ]),
    );
    expect(events.find((event) => event.action === "split")?.tag).toBe(tag.id);

    // 7/3 也满了：拆两条都回 7/3，第一条占回原任务的名额，第二条被服务器拦下，整批不生效
    const tooMany = splitTask(
      crowded,
      {
        parts: [part("一", "2027-07-03"), part("二", "2027-07-03")],
        tag: tag.id,
      },
      splitCtx,
    );
    expect(await trySubmit(writesOf(tooMany))).toEqual({ kind: "day_full" });
    expect((await pb.collection("items").getOne<Item>(crowded.id)).state).toBe(
      "scheduled",
    );
  } finally {
    await setDailyLimit(8);
  }
});

test("连不上服务器：认作 network", async () => {
  const offline = new PocketBase("http://127.0.0.1:9");
  await expect(
    submitWrites(offline, newTask("2027-05-05")).catch(classifyError),
  ).resolves.toEqual({ kind: "network" });
});
