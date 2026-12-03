// src/data/：用应用里同一套代码（SDK + batch 拼装 + 错误分类）对真实的 PocketBase 跑一遍。
import PocketBase from "pocketbase";
import { afterAll, beforeAll, expect, test } from "vitest";

import { classifyError } from "../../src/data/errors.ts";
import { newRecordId } from "../../src/data/ids.ts";
import { createOutbox } from "../../src/data/outbox.ts";
import { fetchActiveItems, fetchPoolItems } from "../../src/data/items.ts";
import { fetchSettings } from "../../src/data/settings.ts";
import { fetchTagUses, fetchTags } from "../../src/data/tags.ts";
import {
  reorderBatches,
  savedItem,
  submitWrites,
  type Writes,
} from "../../src/data/writes.ts";
import {
  abandonTask,
  completeTask,
  createTask,
  deferTask,
  moveTask,
  scheduleItem,
  splitTask,
  uncompleteTask,
} from "../../src/domain/schedule.ts";
import {
  moveWithin,
  orderedList,
  type ListRef,
} from "../../src/domain/order.ts";
import { archiveIdea, renewItem } from "../../src/domain/expiry.ts";
import { addToPool, editItem, returnToPool } from "../../src/domain/pools.ts";
import { pickTagByName, rankTags } from "../../src/domain/tags.ts";
import {
  POOLS,
  type ActionContext,
  type ActionResult,
  type DeferContext,
  type Item,
  type Pool,
  type PoolContext,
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

test("离线新增补传（M42）：按顺序传上；那天满了的留在队列里标上原因；再传一遍不会多出一条", async () => {
  const day = "2027-08-17";
  // 那天原有 6 条；离线时这台设备往那天加了三条（本机的检查这里不管，只看服务器怎么判）
  const existing = Array.from({ length: 6 }, () => newTask(day, "原有的"));
  for (const writes of existing) await submitWrites(pb, writes);
  const map = new Map<string, string>();
  const storage = () => ({
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
  });
  const queue = createOutbox(storage);
  const queued = ["离线一", "离线二", "离线三"].map((title) =>
    newTask(day, title),
  );
  queued.forEach((writes, index) => queue.add(writes, index));
  // 离线期间另一台设备往那天加了一条：只剩一个名额
  await submitWrites(pb, newTask(day, "另一台设备加的"));

  // 关掉再打开（从存储里重新读），连上后补传
  const reopened = createOutbox(storage);
  const submit = (writes: Writes) => submitWrites(pb, writes);
  expect(await reopened.upload(submit, classifyError)).toEqual({
    uploaded: 1,
    stoppedBy: null,
  });
  expect(reopened.read().map((entry) => [entry.id, entry.failure])).toEqual([
    [queued[1]!.creates[0]!.id, { kind: "day_full" }],
    [queued[2]!.creates[0]!.id, { kind: "day_full" }],
  ]);

  // 腾出一个名额后重试：传上；同一份第一条再传一遍（另一个标签页、或者回复丢了）认作已经存上
  const first = queued[0]!.creates[0]!;
  const item = await pb.collection("items").getOne<Item>(first.id);
  expect(item).toMatchObject({ title: "离线一", planned_date: day });
  const tag = { id: newRecordId(), name: "腾名额" };
  await submitWrites(pb, {
    ...writesOf(abandonTask(item, { tags: [tag.id] }, ctx())),
    tags: [tag],
  });
  reopened.setFailure(queued[1]!.creates[0]!.id, undefined);
  reopened.add(queued[0]!, 9);
  expect(await reopened.upload(submit, classifyError)).toEqual({
    uploaded: 2,
    stoppedBy: null,
  });

  const titles = (
    await pb.collection("items").getFullList<Item>({
      filter: pb.filter("planned_date = {:day} && title ~ '离线'", { day }),
      sort: "created",
    })
  ).map((saved) => saved.title);
  expect(titles).toEqual(["离线一", "离线二"]);
  const events = await pb.collection("events").getFullList({
    filter: pb.filter("item = {:id}", { id: first.id }),
  });
  expect(events).toHaveLength(2); // 新建一次、放弃一次，没有重复的新建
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
    { date: "2027-05-06", tags: [picked!.tag.id] },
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
    ...writesOf(abandonTask(item, { tags: [tag.id] }, ctx())),
    tags: [tag],
  });

  expect(failure).toEqual({ kind: "stale" });
  expect((await fetchTags(pb)).map((t) => t.name)).not.toContain(tag.name);
});

test("放弃：状态变已放弃，操作记录带标签", async () => {
  const item = await created("2027-05-01");
  const tag = { id: newRecordId(), name: "不想做了" };

  await submitWrites(pb, {
    ...writesOf(abandonTask(item, { tags: [tag.id] }, ctx())),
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
    ...writesOf(deferTask(item, { tags: [tag.id] }, deferCtx(now))),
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
        writesOf(deferTask(other, { tags: [tag.id] }, deferCtx(now))),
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
    const result = splitTask(parent, { parts, tags: [tag.id] }, splitCtx);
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
      .getFullList<{ item: string; action: string; tags: string[] }>({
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
    expect(events.find((event) => event.action === "split")?.tags).toEqual([
      tag.id,
    ]);

    // 7/3 也满了：拆两条都回 7/3，第一条占回原任务的名额，第二条被服务器拦下，整批不生效
    const tooMany = splitTask(
      crowded,
      {
        parts: [part("一", "2027-07-03"), part("二", "2027-07-03")],
        tags: [tag.id],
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

// ---------- 事项池 ----------

const poolLimits = (overrides: Partial<Record<Pool, number>> = {}) =>
  ({
    ...Object.fromEntries(POOLS.map((pool) => [pool, 20])),
    ...overrides,
  }) as Record<Pool, number>;

async function setPoolLimits(value: Record<Pool, number>) {
  const row = await pb
    .collection("settings")
    .getFirstListItem(pb.filter("key = 'pool_limits'"));
  await pb.collection("settings").update(row.id, { value });
}

/** 某个池子里现在的条目，给 domain 数名额用 */
const inPool = (pool: Pool) =>
  pb.collection("items").getFullList<Item>({
    filter: pb.filter("state = 'pooled' && pool = {:pool}", { pool }),
  });

const poolCtx = async (
  pool: Pool,
  limits = poolLimits(),
): Promise<PoolContext> => ({
  now: NOON,
  settings: { day_boundary: "04:00", pool_limits: limits },
  items: await inPool(pool),
});

const eventsOf = (id: string) =>
  pb.collection("events").getFullList<{
    action: string;
    from_pool: string;
    to_pool: string;
    tags: string[];
  }>({ filter: pb.filter("item = {:id}", { id }), sort: "created" });

test("池子：新建进池子、排进日程、放回；操作记录写上原池和新池", async () => {
  const id = newRecordId();
  const added = addToPool(
    { id, pool: "want", title: "做个小工具", note: "周末试试" },
    await poolCtx("want"),
  );
  expect(await trySubmit(writesOf(added))).toBeNull();
  let item = await pb.collection("items").getOne<Item>(id);
  expect(item).toMatchObject({
    state: "pooled",
    note: "周末试试",
    planned_date: "",
  });
  expect(item.pooled_at).not.toBe("");

  await submitWrites(
    pb,
    writesOf(scheduleItem(item, { date: "2027-05-01" }, ctx())),
  );
  item = await pb.collection("items").getOne<Item>(id);
  const tag = { id: newRecordId(), name: "排不开" };
  await submitWrites(pb, {
    ...writesOf(returnToPool(item, { tags: [tag.id] }, await poolCtx("want"))),
    tags: [tag],
  });

  expect(await pb.collection("items").getOne<Item>(id)).toMatchObject({
    state: "pooled",
    planned_date: "",
    return_count: 1,
  });
  expect(
    (await eventsOf(id)).map((event) => [
      event.action,
      event.from_pool,
      event.to_pool,
    ]),
  ).toEqual([
    ["create", "", "want"],
    ["schedule", "want", ""],
    ["return", "", "want"],
  ]);
});

test("池子：链接存进 url 字段，服务器认规范化后的写法", async () => {
  const id = newRecordId();
  const added = addToPool(
    {
      id,
      pool: "answer",
      title: "AI 的回答",
      url: "example.com/答案?id=1",
    },
    await poolCtx("answer"),
  );
  expect(await trySubmit(writesOf(added))).toBeNull();
  expect((await pb.collection("items").getOne<Item>(id)).url).toBe(
    "https://example.com/%E7%AD%94%E6%A1%88?id=1",
  );
});

test("池满时一进一出：放回时当场放弃最旧的一条，两件事一次提交", async () => {
  const limits = poolLimits({ ponder: 1 });
  await setPoolLimits(limits);
  try {
    const old = newRecordId();
    await submitWrites(
      pb,
      writesOf(
        addToPool(
          { id: old, pool: "ponder", title: "旧的" },
          await poolCtx("ponder", limits),
        ),
      ),
    );
    const task = writesOf(
      createTask(
        { id: newRecordId(), title: "想想", date: "2027-05-01" },
        ctx(),
      ),
    );
    const created = { ...task.creates[0]!, pool: "ponder" as const };
    await submitWrites(pb, { ...task, creates: [created] });
    const scheduled = await pb.collection("items").getOne<Item>(created.id);
    const tag = { id: newRecordId(), name: "想不清楚" };

    // 不腾名额：domain 拒绝；本机数据旧了没拦住的，服务器拦下
    const full = await poolCtx("ponder", limits);
    expect(returnToPool(scheduled, { tags: [tag.id] }, full)).toEqual({
      ok: false,
      reason: "pool_full",
    });
    const stale = returnToPool(
      scheduled,
      { tags: [tag.id] },
      {
        ...full,
        items: [],
      },
    );
    expect(await trySubmit({ ...writesOf(stale), tags: [tag] })).toEqual({
      kind: "pool_full",
    });

    const oldItem = await pb.collection("items").getOne<Item>(old);
    const result = returnToPool(scheduled, { tags: [tag.id] }, full, {
      item: oldItem,
      action: "abandon",
      tags: [tag.id],
    });
    expect(await trySubmit({ ...writesOf(result), tags: [tag] })).toBeNull();
    expect((await inPool("ponder")).map((item) => item.id)).toEqual([
      scheduled.id,
    ]);
    expect((await pb.collection("items").getOne<Item>(old)).state).toBe(
      "abandoned",
    );
  } finally {
    await setPoolLimits(poolLimits());
  }
});

test("换池：记一条移池；目标池满了服务器拦下，认作 pool_full", async () => {
  const id = newRecordId();
  await submitWrites(
    pb,
    writesOf(
      addToPool(
        { id, pool: "question", title: "要不要换工作" },
        await poolCtx("question"),
      ),
    ),
  );
  const item = await pb.collection("items").getOne<Item>(id);

  await submitWrites(
    pb,
    writesOf(editItem(item, { pool: "ponder" }, await poolCtx("ponder"))),
  );
  const moved = await pb.collection("items").getOne<Item>(id);
  expect(moved).toMatchObject({ pool: "ponder", pooled_at: item.pooled_at });
  expect((await eventsOf(id)).at(-1)).toMatchObject({
    action: "move_pool",
    from_pool: "question",
    to_pool: "ponder",
  });

  const limits = poolLimits({ question: 0 });
  await setPoolLimits(limits);
  try {
    const back = editItem(moved, { pool: "question" }, await poolCtx("ponder"));
    expect(await trySubmit(writesOf(back))).toEqual({ kind: "pool_full" });
  } finally {
    await setPoolLimits(poolLimits());
  }
});

test("池子里直接完成：不出现在今天的已完成里；取消完成回到池子", async () => {
  const id = newRecordId();
  await submitWrites(
    pb,
    writesOf(
      addToPool(
        { id, pool: "ask_ai", title: "问问 AI" },
        await poolCtx("ask_ai"),
      ),
    ),
  );
  const item = await pb.collection("items").getOne<Item>(id);

  const result = completeTask(item, ctx());
  await submitWrites(pb, writesOf(result));
  expect((await pb.collection("items").getOne<Item>(id)).done_date).toBe(
    "2027-05-01",
  );
  expect(
    (await fetchActiveItems(pb, "2027-05-01")).map((active) => active.id),
  ).not.toContain(id);

  const done = savedItem(item, writesOf(result).updates[0]!);
  await submitWrites(pb, writesOf(uncompleteTask(done, ctx())));
  expect(await pb.collection("items").getOne<Item>(id)).toMatchObject({
    state: "pooled",
    done_date: "",
  });
});

const idsOf = (items: readonly Item[]) => items.map((item) => item.id);

test("过期：续期记下续期那天、次数 +1，带标签；灵感归档后不在池子里", async () => {
  const settings = await fetchSettings(pb);
  expect(settings.pool_expiry_days.idea).toBe(30);
  expect(settings.renew_limit).toBeNull();

  const id = newRecordId();
  await submitWrites(
    pb,
    writesOf(
      addToPool({ id, pool: "idea", title: "一个想法" }, await poolCtx("idea")),
    ),
  );
  // 40 天后：灵感 30 天过期
  const later = { now: new Date(2027, 5, 10, 12), settings };
  const tag = { id: newRecordId(), name: "还想留着" };
  const item = await pb.collection("items").getOne<Item>(id);
  expect(item).toMatchObject({ renew_count: 0, renewed_date: "" });
  await submitWrites(pb, {
    ...writesOf(renewItem(item, { tags: [tag.id] }, later)),
    tags: [tag],
  });
  const renewed = await pb.collection("items").getOne<Item>(id);
  expect(renewed).toMatchObject({
    renew_count: 1,
    renewed_date: "2027-06-10",
    pooled_at: item.pooled_at,
  });

  await submitWrites(
    pb,
    writesOf(archiveIdea(renewed, { tags: [tag.id] }, later)),
  );
  expect((await pb.collection("items").getOne<Item>(id)).state).toBe(
    "archived",
  );
  expect(idsOf(await fetchPoolItems(pb))).not.toContain(id);
  expect(
    (await eventsOf(id)).map((event) => [
      event.action,
      event.from_pool,
      event.tags.includes(tag.id),
    ]),
  ).toEqual([
    ["create", "", false],
    ["renew", "", true],
    ["archive", "idea", true],
  ]);
});

test("续期日只收 YYYY-MM-DD", async () => {
  const id = newRecordId();
  await submitWrites(
    pb,
    writesOf(
      addToPool({ id, pool: "want", title: "显示器" }, await poolCtx("want")),
    ),
  );
  const item = await pb.collection("items").getOne<Item>(id);
  const wrong = await trySubmit({
    creates: [],
    updates: [{ id, version: item.version, changes: { renewed_date: "6/10" } }],
    events: [],
  });
  expect(wrong?.kind).toBe("unknown");
});

test("排顺序：只改 rank、带版本号；调低上限后超出的池子、满了的那天照样能排，不写操作记录", async () => {
  const ids = [newRecordId(), newRecordId(), newRecordId()];
  for (const [index, id] of ids.entries()) {
    // 一条比一条晚一分钟进池子
    const now = new Date(NOON.getTime() + index * 60_000);
    const add = addToPool(
      { id, pool: "buy", title: `第 ${index + 1} 样` },
      { ...(await poolCtx("buy")), now },
    );
    await submitWrites(pb, writesOf(add));
  }
  const buy: ListRef = { kind: "pool", pool: "buy" };
  // 新进来的排在最上面
  expect(idsOf(orderedList(await inPool("buy"), buy))).toEqual(
    [...ids].reverse(),
  );

  await setPoolLimits(poolLimits({ buy: 1 }));
  try {
    const items = await inPool("buy");
    const updates = moveWithin(items, buy, ids[0]!, 0);
    expect(await trySubmit({ creates: [], updates, events: [] })).toBeNull();
    expect(idsOf(orderedList(await inPool("buy"), buy))).toEqual([
      ids[0],
      ids[2],
      ids[1],
    ]);
    const moved = await pb.collection("items").getOne<Item>(ids[0]!);
    const was = items.find((item) => item.id === ids[0])!;
    expect(moved.version).toBe(was.version + 1);
    expect(await eventsOf(ids[0]!)).toHaveLength(1); // 只有新建那一条
  } finally {
    await setPoolLimits(poolLimits());
  }

  const date = "2027-05-20";
  const first = newTask(date, "先建的");
  const second = newTask(date, "后建的");
  await submitWrites(pb, first);
  await submitWrites(pb, second);
  await setDailyLimit(2);
  try {
    const day: ListRef = { kind: "day", date };
    const items = await pb.collection("items").getFullList<Item>({
      filter: pb.filter("planned_date = {:date}", { date }),
      sort: "created",
    });
    const updates = moveWithin(items, day, second.creates[0]!.id, 0);
    expect(await trySubmit({ creates: [], updates, events: [] })).toBeNull();
  } finally {
    await setDailyLimit(8);
  }
});

test("整列重新编号超过一个 batch：一次提交服务器不收，分批提交全部生效", async () => {
  const date = "2027-06-01";
  const day: ListRef = { kind: "day", date };
  await setDailyLimit(100);
  try {
    // 60 条从没排过的任务（rank 都是 0），先建 50 条再建 10 条
    const tasks = Array.from({ length: 60 }, (_, index) =>
      writesOf(
        createTask(
          { id: newRecordId(), title: `第 ${index + 1} 条`, date },
          ctx(100),
        ),
      ),
    ).map((writes) => ({ ...writes.creates[0]!, rank: 0 }));
    for (let start = 0; start < tasks.length; start += 50) {
      const creates = tasks.slice(start, start + 50);
      await submitWrites(pb, { creates, updates: [], events: [] });
    }
    const items = await pb.collection("items").getFullList<Item>({
      filter: pb.filter("planned_date = {:date}", { date }),
      sort: "created",
    });

    // 最后一条拖到中间：两边的 rank 都是 0，没有空，整列重新编号
    const last = items.at(-1)!.id;
    const updates = moveWithin(items, day, last, 30);
    expect(updates).toHaveLength(60);
    expect(
      await trySubmit({ creates: [], updates, events: [] }),
    ).not.toBeNull();

    for (const batch of reorderBatches(updates)) await submitWrites(pb, batch);
    const after = await pb.collection("items").getFullList<Item>({
      filter: pb.filter("planned_date = {:date}", { date }),
      sort: "created",
    });
    const expected = idsOf(items).filter((id) => id !== last);
    expected.splice(30, 0, last);
    expect(idsOf(orderedList(after, day))).toEqual(expected);
  } finally {
    await setDailyLimit(8);
  }
});
