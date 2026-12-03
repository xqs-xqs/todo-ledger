// 查看过去某天（v0.4 2.1）：用应用里的查询（src/data/pastDay.ts）取真实 PocketBase 里的条目、操作记录和
// 编辑历史（钩子记的），交给 domain 推算；再量一下翻到一周前、三个月前各要传多少。
// 日期放在 2025 年：编辑历史的时间是服务器收到修改的真实时间，要晚于这些日子，才算“那天以后改的”。
import { gzipSync } from "node:zlib";

import PocketBase from "pocketbase";
import { afterAll, beforeAll, expect, test } from "vitest";

import { newRecordId } from "../../src/data/ids.ts";
import { fetchPastDay } from "../../src/data/pastDay.ts";
import { submitWrites } from "../../src/data/writes.ts";
import { addDays } from "../../src/domain/dates.ts";
import { pastDay } from "../../src/domain/pastDay.ts";
import { addToPool, editItem } from "../../src/domain/pools.ts";
import {
  completeTask,
  createTask,
  deferTask,
  moveTask,
} from "../../src/domain/schedule.ts";
import {
  POOLS,
  type ActionResult,
  type Item,
  type Pool,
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

const BOUNDARY = "04:00";
const limits = Object.fromEntries(POOLS.map((pool) => [pool, 50])) as Record<
  Pool,
  number
>;

/** 那天几点（本机时间） */
const at = (date: string, hour = 12) => {
  const [y = 0, m = 1, d = 1] = date.split("-").map(Number);
  return {
    now: new Date(y, m - 1, d, hour),
    settings: {
      day_boundary: BOUNDARY,
      daily_limit: 8,
      defer_threshold: 3,
      defer_basis: "delay_days" as const,
      pool_limits: limits,
    },
    items: [],
  };
};

async function submit(result: ActionResult) {
  if (!result.ok) throw new Error(`domain 拒绝了：${result.reason}`);
  await submitWrites(pb, result);
}

const fetchItem = (id: string) => pb.collection("items").getOne<Item>(id);

async function task(title: string, date: string, target = 0) {
  const id = newRecordId();
  await submit(createTask({ id, title, date, target }, at(date, 9)));
  return id;
}

async function day(date: string) {
  const data = await fetchPastDay(pb, date);
  return {
    data,
    ...pastDay({ date, dayBoundary: BOUNDARY, ...data }),
  };
}

test("取回来的条目、记录和编辑历史，推算出那天的列表", async () => {
  const tag = { id: newRecordId(), name: "没时间" };
  await pb.collection("tags").create(tag);
  const D = "2025-03-10";

  // 当天做完的；进度那天是 0 / 20，后来改成 3、又改成 8（编辑历史记的是服务器收到的真实时间，
  // 都晚于 3/10；同一天里改的见 domain 的测试）
  const done = await task("投简历", D, 20);
  await submit(completeTask(await fetchItem(done), at(D, 18)));
  await pb
    .collection("items")
    .update(done, { done_count: 3, version: (await fetchItem(done)).version });
  // 当天没收尾、第二天补做时顺延的；后来改了标题
  const late = await task("回邮件", D);
  await submit(
    deferTask(
      await fetchItem(late),
      { tags: [tag.id], note: "等对方回复" },
      at("2025-03-11", 8),
    ),
  );
  await submit(
    editItem(
      await fetchItem(late),
      { title: "回张三的邮件" },
      at("2025-03-11"),
    ),
  );
  // 当天改期的
  const moved = await task("体检", D);
  await submit(
    moveTask(
      await fetchItem(moved),
      { date: "2025-03-14", tags: [tag.id] },
      at(D, 21),
    ),
  );
  // 到现在还没处理的
  const open = await task("还挂着", D);
  // 池子里的，同一天新建：不算
  await submit(
    addToPool(
      { id: newRecordId(), pool: "video", title: "一个视频" },
      at(D, 9),
    ),
  );
  await pb
    .collection("items")
    .update(done, { done_count: 8, version: (await fetchItem(done)).version });

  const { data, pending, done: finished } = await day(D);
  expect(data.items.map((item) => item.id).sort()).toEqual(
    [done, late, moved, open].sort(),
  );
  // 几条是同一刻新建的，先后由 id 定，这里不看顺序（顺序见 domain 的测试）
  const byId = new Map(pending.map((task) => [task.item.id, task]));
  expect(new Map(pending.map((task) => [task.item.id, task.outcome]))).toEqual(
    new Map([
      [late, { kind: "defer", date: "2025-03-11" }],
      [moved, { kind: "reschedule", date: "2025-03-14" }],
      [open, { kind: "pending" }],
    ]),
  );
  expect(byId.get(late)?.item.title).toBe("回邮件");
  // 后来怎么样了的原因（v0.5 2.4）：标签和说明跟着取回来
  expect(byId.get(late)?.reason).toEqual({
    tags: [tag.id],
    note: "等对方回复",
  });
  expect(byId.get(open)?.reason).toBeUndefined();
  expect(finished.map((task) => task.item.id)).toEqual([done]);
  expect(finished[0]?.item).toMatchObject({ target_count: 20, done_count: 0 });
  expect((await fetchItem(done)).done_count).toBe(8);

  // 3/11：补做时顺延进来的那条
  const next = await day("2025-03-11");
  expect(next.pending.map((task) => task.item.id)).toEqual([late]);
  expect(next.pending[0]?.item.title).toBe("回邮件");
});

test("流量：翻到一周前、三个月前取的量差不多（每天 6 条任务，半年）", async () => {
  // 每天：4 条当天做完，1 条当晚顺延、第二天做完，1 条当天改过一次备注
  const first = "2025-06-01";
  const days = 183;
  const today = addDays(first, days - 1);
  const tag = { id: newRecordId(), name: "累了" };
  await pb.collection("tags").create(tag);
  for (let n = 0; n < days; n++) {
    const date = addDays(first, n);
    const next = addDays(date, 1);
    const batch = pb.createBatch();
    const edited: string[] = [];
    for (let k = 0; k < 6; k++) {
      const id = newRecordId();
      const deferred = k === 4;
      batch.collection("items").create({
        id,
        pool: "unscheduled",
        state: "done",
        title: `第 ${n} 天的第 ${k} 条任务，写得长一点`,
        note: k === 5 ? "- [ ] 第一步\n- [ ] 第二步" : "",
        planned_date: deferred ? next : date,
        original_date: date,
        done_date: deferred ? next : date,
      });
      const event = { item: id, at: new Date().toISOString() };
      batch.collection("events").create({
        ...event,
        logical_date: date,
        action: "create",
        to_date: date,
      });
      if (deferred) {
        batch.collection("events").create({
          ...event,
          logical_date: date,
          action: "defer",
          from_date: date,
          to_date: next,
          tags: [tag.id],
          note: "开会到很晚，没来得及",
        });
      }
      batch.collection("events").create({
        ...event,
        logical_date: deferred ? next : date,
        action: "complete",
      });
      if (k === 5) edited.push(id);
    }
    for (const id of edited) {
      batch
        .collection("items")
        .update(id, { note: "- [x] 第一步\n- [ ] 第二步", version: 0 });
    }
    await batch.send();
  }

  /** 取那天要传多少：每个响应的 JSON 原样多大、压缩后约多大 */
  async function measure(date: string) {
    let raw = 0;
    let gzip = 0;
    let requests = 0;
    pb.afterSend = (_response, data: unknown) => {
      const body = JSON.stringify(data);
      raw += Buffer.byteLength(body);
      gzip += gzipSync(body).length;
      requests += 1;
      return data;
    };
    const result = await day(date);
    pb.afterSend = undefined;
    return { raw, gzip, requests, result };
  }

  const week = await measure(addDays(today, -7));
  const quarter = await measure(addDays(today, -90));
  // 那天自己的 6 条（其中 1 条当晚顺延），加上前一天顺延进来、当天做完的 1 条
  for (const { result } of [week, quarter]) {
    expect(result.done).toHaveLength(6);
    expect(result.pending.map((task) => task.outcome.kind)).toEqual(["defer"]);
  }
  // 量出来的：两边都是 5 个请求，原样约 7.3 KB、压缩后约 1.5 KB（每个响应单独压缩，加起来），
  // 一周前和三个月前差几个字节

  expect(week.requests).toBe(quarter.requests);
  expect(Math.abs(week.raw - quarter.raw)).toBeLessThan(week.raw * 0.1);
  expect(week.gzip).toBeLessThan(3_000);
}, 120_000);
