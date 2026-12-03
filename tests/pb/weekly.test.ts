// 周报的查询（M38）：用应用里的查询（src/data/weekly.ts）取真实 PocketBase 里的操作记录，
// 交给 domain 现算；再量一下取 5 周的记录要多少流量。
import { request } from "node:http";
import { gunzipSync } from "node:zlib";

import PocketBase from "pocketbase";
import { afterAll, beforeAll, expect, test } from "vitest";

import { newRecordId } from "../../src/data/ids.ts";
import { fetchFirstEventDate, fetchWeekData } from "../../src/data/weekly.ts";
import { submitWrites } from "../../src/data/writes.ts";
import { addToPool } from "../../src/domain/pools.ts";
import {
  completeTask,
  createTask,
  deferTask,
  scheduleItem,
} from "../../src/domain/schedule.ts";
import {
  POOLS,
  type ActionResult,
  type Item,
  type Pool,
} from "../../src/domain/types.ts";
import { reportFetchRange, weeklyReport } from "../../src/domain/weekly.ts";
import { startPocketBase, USER, type TestServer } from "./server.ts";

let server: TestServer;
let pb: PocketBase;
beforeAll(async () => {
  server = await startPocketBase();
  pb = new PocketBase(server.url);
  pb.autoCancellation(false);
  await pb.collection("users").authWithPassword(USER.email, USER.password);
});
afterAll(() => server.stop());

const limits = Object.fromEntries(POOLS.map((pool) => [pool, 50])) as Record<
  Pool,
  number
>;

/** 那天中午（本机时间） */
const at = (date: string) => {
  const [y = 0, m = 1, d = 1] = date.split("-").map(Number);
  return {
    now: new Date(y, m - 1, d, 12),
    settings: {
      day_boundary: "04:00",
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

test("取回来的记录和条目，交给 domain 算出周报", async () => {
  const tag = { id: newRecordId(), name: "没时间" };
  await pb.collection("tags").create(tag);

  // 上周进池子的视频，周一排进日程看完；周二的任务没做成，顺延
  const video = newRecordId();
  await submit(
    addToPool(
      { id: video, pool: "video", title: "看 React 视频" },
      at("2027-03-03"),
    ),
  );
  await submit(
    scheduleItem(
      await fetchItem(video),
      { date: "2027-03-08" },
      at("2027-03-08"),
    ),
  );
  await submit(completeTask(await fetchItem(video), at("2027-03-08")));
  const task = newRecordId();
  await submit(
    createTask(
      { id: task, title: "写周报", date: "2027-03-09" },
      at("2027-03-09"),
    ),
  );
  await submit(
    deferTask(
      await fetchItem(task),
      { tags: [tag.id], note: "开会到很晚" },
      at("2027-03-09"),
    ),
  );

  const end = "2027-03-14";
  const data = await fetchWeekData(pb, reportFetchRange(end));
  const firstDate = await fetchFirstEventDate(pb);
  expect(firstDate).toBe("2027-03-03");
  const report = weeklyReport({ end, ...data, tags: [tag], firstDate });

  expect(report.days[1]?.leftovers).toEqual([
    {
      item: task,
      title: "写周报",
      action: "defer",
      tags: [tag.id],
      tagNames: ["没时间"],
      note: "开会到很晚",
    },
  ]);
  expect(report.completed).toBe(1);
  expect(report.pools.find((flow) => flow.pool === "video")).toMatchObject({
    added: 0,
    digested: 1,
    averageAdded: 1, // 上周（3/1–3/7）进了一条
  });
  expect(report.longest).toEqual([
    { item: task, title: "写周报", delayDays: 0, days: 1, state: "scheduled" },
  ]);
});

/** 带 gzip 取一个接口，返回压缩后和解压后的字节数 */
function measure(path: string): Promise<{ gzip: number; raw: number }> {
  return new Promise((resolve, reject) => {
    const req = request(
      server.url + path,
      {
        headers: {
          Authorization: pb.authStore.token,
          "Accept-Encoding": "gzip",
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          const body = Buffer.concat(chunks);
          const raw =
            res.headers["content-encoding"] === "gzip"
              ? gunzipSync(body).length
              : body.length;
          resolve({ gzip: body.length, raw });
        });
      },
    );
    req.on("error", reject);
    req.end();
  });
}

test("流量：取 6 周的记录（每天 15 条，标题十来个字），压缩后不到 40 KB", async () => {
  // 直接往表里写：每天 5 条任务，各有新建、顺延、完成三条记录
  const start = "2027-05-03";
  const days = 42;
  const tag = { id: newRecordId(), name: "累了" };
  await pb.collection("tags").create(tag);
  for (let day = 0; day < days; day++) {
    const date = new Date(Date.UTC(2027, 4, 3 + day))
      .toISOString()
      .slice(0, 10);
    const batch = pb.createBatch();
    for (let n = 0; n < 5; n++) {
      const id = newRecordId();
      batch.collection("items").create({
        id,
        pool: "unscheduled",
        state: "done",
        title: `第 ${day} 天的第 ${n} 条任务，写得长一点`,
        planned_date: date,
        original_date: date,
        done_date: date,
      });
      const event = {
        item: id,
        at: new Date().toISOString(),
        logical_date: date,
      };
      batch
        .collection("events")
        .create({ ...event, action: "create", to_date: date });
      batch.collection("events").create({
        ...event,
        action: "defer",
        from_date: date,
        to_date: date,
        tags: [tag.id],
        note: "开会到很晚，没来得及",
      });
      batch.collection("events").create({ ...event, action: "complete" });
    }
    await batch.send();
  }

  const end = "2027-06-06"; // 5/3 起的第 5 个星期日
  const range = reportFetchRange(end);
  expect(range.from).toBe(start);
  const data = await fetchWeekData(pb, range);
  expect(data.events).toHaveLength(days * 15);

  // 和 fetchWeekData 发的是同一个请求（getFullList 一页 1000 条，这里一页取完）
  const query = new URLSearchParams({
    page: "1",
    perPage: "1000",
    skipTotal: "1",
    filter: `logical_date >= '${range.from}' && logical_date <= '${range.to}'`,
    sort: "at,created",
    expand: "item",
    fields:
      "item,action,logical_date,from_date,from_pool,to_pool,tags,note," +
      "expand.item.id,expand.item.title,expand.item.pool,expand.item.state," +
      "expand.item.original_date,expand.item.pooled_at",
  });
  const size = await measure(
    `/api/collections/events/records?${query.toString()}`,
  );
  // 量出来的：630 条记录，原样约 200 KB，压缩后约 20 KB
  expect(size.gzip).toBeLessThan(40_000);
  expect(size.raw).toBeGreaterThan(size.gzip * 5);
}, 60_000);
