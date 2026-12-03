// v0.5 交代原因（2.1）：迁移 1794312015 把 events.tag（一个）改成 tags（几个）、加 note。
// 建库时只跑到它前面那个，按 v0.5 以前的格式往库里放几条操作记录，再启动服务器跑迁移，看已有的记录转成了什么样。
import { DatabaseSync } from "node:sqlite";
import path from "node:path";

import { afterAll, beforeAll, expect, test } from "vitest";

import { startPocketBase, type TestServer } from "./server.ts";

let server: TestServer;
beforeAll(async () => {
  server = await startPocketBase({
    migrateUpTo: "1794312014_progress.js",
    beforeServe(dataDir) {
      const db = new DatabaseSync(path.join(dataDir, "data.db"));
      try {
        db.exec(`
          INSERT INTO tags (id, name) VALUES ('oldtag000000001', '没时间');
          INSERT INTO items (id, pool, state, title) VALUES ('olditem00000001', 'unscheduled', 'scheduled', '写周报');
          INSERT INTO events (id, item, action, at, logical_date, tag)
            VALUES ('oldevent0000001', 'olditem00000001', 'create', '2026-11-30 12:00:00.000Z', '2026-11-30', '');
          INSERT INTO events (id, item, action, at, logical_date, from_date, to_date, tag)
            VALUES ('oldevent0000002', 'olditem00000001', 'defer', '2026-12-01 14:00:00.000Z', '2026-12-01', '2026-12-01', '2026-12-02', 'oldtag000000001');
        `);
      } finally {
        db.close();
      }
    },
  });
});
afterAll(() => server.stop());

interface EventRecord {
  id: string;
  action: string;
  tags: string[];
  note: string;
}

test("已有的操作记录迁移后标签不变：一个标签变成只有它的一组，没选的是空的一组，说明是空的", async () => {
  const { status, body } = await server.superuser<{ items: EventRecord[] }>(
    "GET",
    "/api/collections/events/records?sort=at&fields=id,action,tags,note",
  );

  expect(status).toBe(200);
  expect(body.items).toEqual([
    { id: "oldevent0000001", action: "create", tags: [], note: "" },
    {
      id: "oldevent0000002",
      action: "defer",
      tags: ["oldtag000000001"],
      note: "",
    },
  ]);
});

test("迁移后能存几个标签和说明", async () => {
  await server.superuser("POST", "/api/collections/tags/records", {
    id: "newtag000000001",
    name: "低估了量",
  });
  const { status, body } = await server.user<EventRecord>(
    "POST",
    "/api/collections/events/records",
    {
      item: "olditem00000001",
      action: "defer",
      at: "2026-12-02T14:00:00.000Z",
      logical_date: "2026-12-02",
      tags: ["oldtag000000001", "newtag000000001"],
      note: "1-A 里有 6 个点\n还想对照另一份资料",
    },
  );

  expect(status).toBe(200);
  expect(body).toMatchObject({
    tags: ["oldtag000000001", "newtag000000001"],
    note: "1-A 里有 6 个点\n还想对照另一份资料",
  });
});
