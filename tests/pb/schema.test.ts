import { afterAll, beforeAll, expect, test } from "vitest";

import { AI_SOURCES } from "../../src/domain/links.ts";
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

test("迁移建好的表，字段和 PRD 的数据模型一致", async () => {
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
      "renewed_date",
      "planned_date",
      "original_date",
      "due_date",
      "done_date",
      "target_count",
      "done_count",
      "reschedule_count",
      "return_count",
      "defer_streak",
      "rank",
      "parent",
      "recurring",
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
      "stopped",
      "version",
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
      "from_pool",
      "to_pool",
      "tags",
      "note",
      "created",
      "updated",
    ],
    settings: ["id", "key", "value", "created", "updated"],
    // 邮件提醒发过没有（M37），只给钩子和后台用
    mail_log: ["id", "kind", "day", "time", "count", "created"],
    // 编辑历史（v0.4），由钩子记，接口上只能读
    item_edits: ["id", "item", "at", "before", "created"],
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
    pool_expiry_days: {
      unscheduled: 14,
      question: 14,
      ponder: 30,
      ask_ai: 14,
      answer: 14,
      video: 14,
      article: 14,
      want: 30,
      buy: 30,
      idea: 30,
    },
    renew_limit: null,
    recurring_remind_days: [3, 1],
    recurring_email_enabled: true,
    recurring_email_to: "",
    recurring_email_time: "09:00",
    weekly_report_day: 0,
    due_lead_days: 3,
  });
});

test("操作记录的原池、新池只能是池子的标识", async () => {
  const item = await pb.user<{ id: string }>(
    "POST",
    "/api/collections/items/records",
    { pool: "idea", state: "pooled", title: "灵感" },
  );
  const event = (to_pool: string) =>
    pb.user<{ data: Record<string, unknown> }>(
      "POST",
      "/api/collections/events/records",
      {
        item: item.body.id,
        action: "create",
        at: "2026-11-10 12:00:00.000Z",
        logical_date: "2026-11-10",
        to_pool,
      },
    );

  expect((await event("idea")).status).toBe(200);
  const wrong = await event("nope");
  expect(wrong.status).toBe(400);
  expect(Object.keys(wrong.body.data)).toEqual(["to_pool"]);
});

test("待看回答的来源（M24）：能存三个 AI，别的值不行", async () => {
  const answer = (platform: string) =>
    pb.user<{ platform: string; data: Record<string, unknown> }>(
      "POST",
      "/api/collections/items/records",
      { pool: "answer", state: "pooled", title: "回答", platform },
    );
  for (const source of AI_SOURCES) {
    const saved = await answer(source);
    expect(saved.status, source).toBe(200);
    expect(saved.body.platform).toBe(source);
  }
  const wrong = await answer("deepseek");
  expect(wrong.status).toBe(400);
  expect(Object.keys(wrong.body.data)).toEqual(["platform"]);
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

test("定时备份已开启：每 10 分钟检查一次（一天只做一次，见 backups.test.ts），留 7 份", async () => {
  const { body } = await pb.superuser<{
    backups: { cron: string; cronMaxKeep: number };
  }>("GET", "/api/settings");

  expect(body.backups).toMatchObject({ cron: "*/10 * * * *", cronMaxKeep: 7 });
});

test("截止日期（M46）：只收 YYYY-MM-DD，空着是没设", async () => {
  const create = (due_date: string) =>
    pb.user<{ due_date: string; data: Record<string, unknown> }>(
      "POST",
      "/api/collections/items/records",
      { pool: "buy", state: "pooled", title: "买车票", due_date },
    );
  const saved = await create("2026-12-01");
  expect(saved.status).toBe(200);
  expect(saved.body.due_date).toBe("2026-12-01");
  expect((await create("")).body.due_date).toBe("");
  const wrong = await create("12/1");
  expect(wrong.status).toBe(400);
  expect(Object.keys(wrong.body.data)).toEqual(["due_date"]);
});
