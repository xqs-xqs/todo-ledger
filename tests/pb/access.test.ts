import { afterAll, beforeAll, expect, test } from "vitest";

import { startPocketBase, type Api, type TestServer } from "./server.ts";

let pb: TestServer;
beforeAll(async () => {
  pb = await startPocketBase();
});
afterAll(() => pb.stop());

const TABLES = ["items", "recurring", "events", "tags", "settings"];
const records = (table: string, id = "") =>
  `/api/collections/${table}/records${id && `/${id}`}`;

interface List {
  items: { id: string }[];
  totalItems: number;
}

async function createItem(api: Api, title: string) {
  const { status, body } = await api<{ id: string; state: string }>(
    "POST",
    records("items"),
    { pool: "unscheduled", state: "scheduled", title },
  );
  expect(status).toBe(200);
  return body;
}

const completeEvent = (item: string, action = "complete") => ({
  item,
  action,
  at: "2026-11-10 12:00:00.000Z",
  logical_date: "2026-11-10",
});

test("未登录：5 张表都读不到、写不进", async () => {
  await createItem(pb.user, "已有的一条");

  for (const table of TABLES) {
    // 列表规则不满足时 PocketBase 返回空列表而不是报错
    const list = await pb.anonymous<List>("GET", records(table));
    expect(list.body.totalItems, table).toBe(0);

    const create = await pb.anonymous("POST", records(table), {});
    expect(create.status, table).toBeGreaterThanOrEqual(400);
  }
});

test("不能自助注册，账号只能在后台创建", async () => {
  const { status } = await pb.anonymous("POST", records("users"), {
    email: "someone@example.com",
    password: "some-password",
    passwordConfirm: "some-password",
  });

  expect(status).toBe(403);
});

test("登录后：条目能建能改，不能删", async () => {
  const item = await createItem(pb.user, "写周报");

  const update = await pb.user("PATCH", records("items", item.id), {
    planned_date: "2026-11-11",
    version: 0,
  });
  expect(update.status).toBe(200);

  const remove = await pb.user("DELETE", records("items", item.id));
  expect(remove.status).toBe(403);
});

test("登录后：设置只能改值，不能增删", async () => {
  const list = await pb.user<List>("GET", records("settings"));
  const id = list.body.items[0]?.id ?? "";

  const update = await pb.user("PATCH", records("settings", id), { value: 9 });
  expect(update.status).toBe(200);

  const create = await pb.user("POST", records("settings"), { key: "x" });
  expect(create.status).toBe(403);

  const remove = await pb.user("DELETE", records("settings", id));
  expect(remove.status).toBe(403);
});

test("登录后：操作记录只能新增，不能改也不能删", async () => {
  const item = await createItem(pb.user, "交房租");
  const created = await pb.user<{ id: string }>(
    "POST",
    records("events"),
    completeEvent(item.id),
  );
  expect(created.status).toBe(200);

  const update = await pb.user("PATCH", records("events", created.body.id), {
    action: "defer",
  });
  expect(update.status).toBe(403);

  const remove = await pb.user("DELETE", records("events", created.body.id));
  expect(remove.status).toBe(403);
});

test("batch：条目改动和操作记录一起成功", async () => {
  const item = await createItem(pb.user, "买菜");

  const batch = await pb.user("POST", "/api/batch", {
    requests: [
      {
        method: "PATCH",
        url: records("items", item.id),
        body: { state: "done", version: 0 },
      },
      {
        method: "POST",
        url: records("events"),
        body: completeEvent(item.id),
      },
    ],
  });
  expect(batch.status).toBe(200);

  const after = await pb.user<{ state: string }>(
    "GET",
    records("items", item.id),
  );
  expect(after.body.state).toBe("done");
});

test("batch：操作记录写不进时，条目改动也不落库", async () => {
  const item = await createItem(pb.user, "洗车");

  const batch = await pb.user("POST", "/api/batch", {
    requests: [
      {
        method: "PATCH",
        url: records("items", item.id),
        body: { state: "done", version: 0 },
      },
      {
        method: "POST",
        url: records("events"),
        body: completeEvent(item.id, "not-an-action"),
      },
    ],
  });
  expect(batch.status).toBe(400);

  const after = await pb.user<{ state: string }>(
    "GET",
    records("items", item.id),
  );
  expect(after.body.state).toBe("scheduled");
});
