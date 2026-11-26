// 实时推送（src/data/realtime.ts 用的 PocketBase realtime）和压缩（pb_hooks/gzip.pb.js）。
// 推送是一条一直开着的 SSE 连接：先连上拿到 clientId，再带着登录信息告诉服务器要听哪些表。
import { afterAll, beforeAll, expect, test } from "vitest";

import { startPocketBase, USER, type TestServer } from "./server.ts";

let pb: TestServer;
let userToken: string;
beforeAll(async () => {
  pb = await startPocketBase();
  const { body } = await pb.anonymous<{ token: string }>(
    "POST",
    "/api/collections/users/auth-with-password",
    { identity: USER.email, password: USER.password },
  );
  userToken = body.token;
});
afterAll(() => pb.stop());

interface SseEvent {
  event: string;
  data: string;
}

/** 连上推送，听 topics；token 为空时是没登录的连接。 */
async function listen(topics: string[], token?: string) {
  const abort = new AbortController();
  // fetch 默认带 Accept-Encoding: gzip，和浏览器一样，所以压缩开着时走的就是压缩的那条路
  const response = await fetch(`${pb.url}/api/realtime`, {
    signal: abort.signal,
  });
  const reader = response
    .body!.pipeThrough(new TextDecoderStream())
    .getReader();
  let buffer = "";
  const queue: SseEvent[] = [];

  async function next(timeoutMs: number): Promise<SseEvent | null> {
    const deadline = Date.now() + timeoutMs;
    while (queue.length === 0) {
      const left = deadline - Date.now();
      if (left <= 0) return null;
      const chunk = await Promise.race([
        reader.read(),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), left)),
      ]);
      if (chunk === null) return null;
      if (chunk.done) throw new Error("推送连接断了");
      buffer += chunk.value;
      let end: number;
      while ((end = buffer.indexOf("\n\n")) >= 0) {
        const block = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        const field = (name: string) =>
          block
            .split("\n")
            .find((line) => line.startsWith(`${name}:`))
            ?.slice(name.length + 1) ?? "";
        queue.push({ event: field("event"), data: field("data") });
      }
    }
    return queue.shift()!;
  }

  const connected = await next(5_000);
  expect(connected?.event).toBe("PB_CONNECT");
  const { clientId } = JSON.parse(connected!.data) as { clientId: string };
  const subscribed = await fetch(`${pb.url}/api/realtime`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: token } : {}),
    },
    body: JSON.stringify({ clientId, subscriptions: topics }),
  });
  expect(subscribed.status).toBe(204);

  return {
    contentEncoding: response.headers.get("Content-Encoding"),
    next,
    close: () => abort.abort(),
  };
}

const createTask = (title: string) =>
  pb.user("POST", "/api/collections/items/records", {
    pool: "unscheduled",
    state: "pooled",
    title,
  });

test("登录着的连接，别处新建、修改条目后马上收到通知", async () => {
  const stream = await listen(["items"], userToken);
  try {
    const started = Date.now();
    const created = await createTask("从手机上加的");
    expect(created.status).toBe(200);
    const event = await stream.next(3_000);
    expect(event?.event).toBe("items");
    expect(JSON.parse(event!.data)).toMatchObject({
      action: "create",
      record: { title: "从手机上加的" },
    });
    // 压缩没有把消息憋在缓冲里：不是等连接关掉或攒满了才发
    expect(Date.now() - started).toBeLessThan(2_000);
  } finally {
    stream.close();
  }
});

test("经删除接口删掉的条目（v0.3 M52）也推过来，别的设备按“记录不在了”刷新", async () => {
  const created = await pb.user<{ id: string }>(
    "POST",
    "/api/collections/items/records",
    { pool: "unscheduled", state: "pooled", title: "加错了" },
  );
  await pb.user("POST", "/api/collections/events/records", {
    item: created.body.id,
    action: "create",
    at: new Date().toISOString(),
    logical_date: "2027-03-10",
  });
  const stream = await listen(["items"], userToken);
  try {
    const deleted = await pb.user("POST", "/api/items/delete", {
      id: created.body.id,
    });
    expect(deleted.status).toBe(200);
    const event = await stream.next(3_000);
    expect(JSON.parse(event!.data)).toMatchObject({
      action: "delete",
      record: { id: created.body.id },
    });
  } finally {
    stream.close();
  }
});

test("推送连接也是压缩的，消息照样一条条到", async () => {
  const stream = await listen(["settings"], userToken);
  try {
    expect(stream.contentEncoding).toBe("gzip");
    const { body } = await pb.user<{ items: { id: string }[] }>(
      "GET",
      "/api/collections/settings/records?filter=(key='daily_limit')",
    );
    await pb.user(
      "PATCH",
      `/api/collections/settings/records/${body.items[0]!.id}`,
      {
        value: 9,
      },
    );
    expect((await stream.next(3_000))?.event).toBe("settings");
  } finally {
    stream.close();
  }
});

test("没登录的连接收不到条目的变化", async () => {
  const stream = await listen(["items"]);
  try {
    await createTask("不该被没登录的人看到");
    expect(await stream.next(1_000)).toBeNull();
  } finally {
    stream.close();
  }
});

test("网页和接口都压缩，浏览器没说能解压时不压缩", async () => {
  const gzipped = await fetch(`${pb.url}/api/collections/items/records`, {
    headers: { "Accept-Encoding": "gzip" },
  });
  expect(gzipped.headers.get("Content-Encoding")).toBe("gzip");
  const plain = await fetch(`${pb.url}/api/health`, {
    headers: { "Accept-Encoding": "identity" },
  });
  expect(plain.headers.get("Content-Encoding")).toBeNull();
});
