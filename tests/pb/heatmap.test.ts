// 完成率热力图的查询（v0.3 M49）：用应用里的查询（src/data/heatmap.ts）取真实 PocketBase 里的
// 条目和操作记录，交给 domain 现算；再量一下取 6 个月要多少流量。
import { request } from "node:http";
import { gunzipSync } from "node:zlib";

import PocketBase from "pocketbase";
import { afterAll, beforeAll, expect, test } from "vitest";

import { fetchHeatmapData } from "../../src/data/heatmap.ts";
import { newRecordId } from "../../src/data/ids.ts";
import { submitWrites } from "../../src/data/writes.ts";
import { addDays } from "../../src/domain/dates.ts";
import { heatmap, heatmapRange } from "../../src/domain/heatmap.ts";
import { addToPool } from "../../src/domain/pools.ts";
import {
  abandonTask,
  completeTask,
  createTask,
  deferTask,
  uncompleteTask,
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

const SUNDAY = 0;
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

async function task(title: string, date: string) {
  const id = newRecordId();
  await submit(createTask({ id, title, date }, at(date)));
  return id;
}

test("取回来的条目和记录，交给 domain 算出每天的完成率", async () => {
  const tag = { id: newRecordId(), name: "没时间" };
  await pb.collection("tags").create(tag);

  // 3/8（一）：一条当天做完；一条没做成、顺延到 3/9，3/10 补做时补勾（算 3/9）
  const done = await task("当天做完", "2027-03-08");
  await submit(completeTask(await fetchItem(done), at("2027-03-08")));
  const late = await task("顺延后补勾", "2027-03-08");
  await submit(
    deferTask(await fetchItem(late), { tags: [tag.id] }, at("2027-03-08")),
  );
  await submit(completeTask(await fetchItem(late), at("2027-03-10")));
  expect((await fetchItem(late)).done_date).toBe("2027-03-09");

  // 池子里直接完成的不算
  const video = newRecordId();
  await submit(
    addToPool(
      { id: video, pool: "video", title: "池子里看完" },
      at("2027-03-03"),
    ),
  );
  await submit(completeTask(await fetchItem(video), at("2027-03-08")));

  // 3/9：误勾了又取消，最后放弃（没做成）
  const undone = await task("误勾后放弃", "2027-03-09");
  await submit(completeTask(await fetchItem(undone), at("2027-03-09")));
  await submit(uncompleteTask(await fetchItem(undone), at("2027-03-09")));
  await submit(
    abandonTask(await fetchItem(undone), { tags: [tag.id] }, at("2027-03-09")),
  );

  // 排在 3/12、还没到期就放弃的：不是那天没做成
  const early = await task("没到期就放弃", "2027-03-09");
  await submit(
    abandonTask(
      { ...(await fetchItem(early)), planned_date: "2027-03-12" },
      { tags: [tag.id] },
      at("2027-03-09"),
    ),
  );

  const today = "2027-03-10";
  const data = await fetchHeatmapData(pb, heatmapRange(today, SUNDAY));
  const map = heatmap({ today, reportDay: SUNDAY, ...data });
  const days = map.at(-1)!.days;
  expect(days[0]).toMatchObject({ date: "2027-03-08", done: 1, total: 2 });
  expect(days[1]).toMatchObject({ date: "2027-03-09", done: 1, total: 2 });
  expect(days[2]).toMatchObject({ date: "2027-03-10", done: 0, total: 0 });
  expect(days[3]).toBeNull();
  expect(data.done.map((item) => item.id).sort()).toEqual([done, late].sort());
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

test("流量：取 6 个月（每天 5 条任务，各有新建、顺延、完成三条记录），压缩后不到 40 KB", async () => {
  // 和周报的流量测试同一种数据，只是 26 周；日期放在 2028 年，和上一个用例分开
  const today = "2028-06-25"; // 星期日
  const range = heatmapRange(today, SUNDAY);
  const days = 7 * 26;
  expect(addDays(range.from, days - 1)).toBe(today);
  const tag = { id: newRecordId(), name: "累了" };
  await pb.collection("tags").create(tag);
  for (let day = 0; day < days; day++) {
    const date = addDays(range.from, day);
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
      });
      batch.collection("events").create({ ...event, action: "complete" });
    }
    await batch.send();
  }

  const data = await fetchHeatmapData(pb, range);
  expect(data.done).toHaveLength(days * 5);
  expect(data.events).toHaveLength(days * 5); // 只有顺延那条
  const map = heatmap({ today, reportDay: SUNDAY, ...data });
  // 顺延了、当天又做完的只算完成
  expect(map[0]?.days[0]).toMatchObject({ done: 5, total: 5, level: 4 });

  // 和 fetchHeatmapData 发的是同样的两个请求（getFullList 一页 1000 条，这里各一页取完）
  const items = new URLSearchParams({
    page: "1",
    perPage: "1000",
    skipTotal: "1",
    filter: `state = "done" && planned_date != "" && done_date >= '${range.from}' && done_date <= '${range.to}'`,
    sort: "done_date,id",
    fields: "id,done_date",
  });
  const events = new URLSearchParams({
    page: "1",
    perPage: "1000",
    skipTotal: "1",
    filter:
      `from_date >= '${range.from}' && from_date <= '${range.to}' && from_date <= logical_date && ` +
      `(action = "defer" || action = "reschedule" || action = "split" || action = "return" || action = "abandon")`,
    sort: "from_date,id",
    fields: "item,action,logical_date,from_date",
  });
  const itemSize = await measure(
    `/api/collections/items/records?${items.toString()}`,
  );
  const eventSize = await measure(
    `/api/collections/events/records?${events.toString()}`,
  );
  // 量出来的：910 条完成、910 条顺延，原样约 46 KB + 88 KB，压缩后约 13 KB + 16 KB
  expect(itemSize.gzip + eventSize.gzip).toBeLessThan(40_000);
  expect(itemSize.raw + eventSize.raw).toBeGreaterThan(
    (itemSize.gzip + eventSize.gzip) * 3,
  );
}, 120_000);
