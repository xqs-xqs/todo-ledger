import { afterAll, beforeAll, expect, test } from "vitest";

import { startPocketBase, type TestServer } from "./server.ts";

let pb: TestServer;
beforeAll(async () => {
  pb = await startPocketBase();
});
afterAll(() => pb.stop());

interface Collection {
  name: string;
  system: boolean;
  fields: { name: string }[];
}

test("迁移建好 5 张表，字段和 PRD 的数据模型一致", async () => {
  const { body } = await pb.superuser<{ items: Collection[] }>(
    "GET",
    "/api/collections?perPage=200",
  );
  const fieldsOf = Object.fromEntries(
    body.items
      .filter((collection) => !collection.system && collection.name !== "users")
      .map((collection) => [
        collection.name,
        collection.fields.map((field) => field.name),
      ]),
  );

  expect(fieldsOf).toEqual({
    items: [
      "id",
      "pool",
      "state",
      "title",
      "note",
      "url",
      "platform",
      "cover",
      "duration",
      "pooled_at",
      "renew_count",
      "planned_date",
      "original_date",
      "done_date",
      "reschedule_count",
      "return_count",
      "defer_streak",
      "rank",
      "parent",
      "version",
      "created",
      "updated",
    ],
    recurring: [
      "id",
      "name",
      "rule",
      "next_due",
      "remind_days",
      "note",
      "created",
      "updated",
    ],
    tags: ["id", "name", "merged_into", "created", "updated"],
    events: [
      "id",
      "item",
      "action",
      "at",
      "logical_date",
      "from_date",
      "to_date",
      "tag",
      "created",
      "updated",
    ],
    settings: ["id", "key", "value", "created", "updated"],
  });
});

test("默认设置和 PRD“设置项一览”一致", async () => {
  const { body } = await pb.user<{ items: { key: string; value: unknown }[] }>(
    "GET",
    "/api/collections/settings/records?perPage=200",
  );
  const settings = Object.fromEntries(
    body.items.map((record) => [record.key, record.value]),
  );

  expect(settings).toEqual({
    day_boundary: "04:00",
    review_reminder_time: "22:30",
    daily_limit: 8,
    defer_threshold: 3,
    defer_basis: "delay_days",
    delay_levels: [1, 3, 7],
    pool_full_list_size: 5,
    pool_limits: {
      unscheduled: 20,
      question: 30,
      ponder: 15,
      ask_ai: 20,
      answer: 15,
      video: 20,
      article: 20,
      want: 10,
      buy: 15,
      idea: 50,
    },
  });
});

test("枚举和日期格式由表结构把关", async () => {
  const { status, body } = await pb.user<{ data: Record<string, unknown> }>(
    "POST",
    "/api/collections/items/records",
    {
      pool: "nope",
      state: "pooled",
      planned_date: "2026/11/10",
      done_date: "11-10",
    },
  );

  expect(status).toBe(400);
  expect(Object.keys(body.data).sort()).toEqual([
    "done_date",
    "planned_date",
    "pool",
  ]);
});

test("定时备份已开启：每天北京时间 4:00，留 7 份", async () => {
  const { body } = await pb.superuser<{
    backups: { cron: string; cronMaxKeep: number };
  }>("GET", "/api/settings");

  expect(body.backups).toMatchObject({ cron: "0 20 * * *", cronMaxKeep: 7 });
});
