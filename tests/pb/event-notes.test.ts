// 补写、修改说明（v0.5 2.3）：pb_hooks/event_notes.pb.js 的接口，用应用里的调用（src/data/history.ts）对真实的 PocketBase 跑一遍。
// 规则和 src/domain/history.ts 的 noteEdit 对照。
import PocketBase from "pocketbase";
import { afterAll, beforeAll, expect, test } from "vitest";

import { classifyError } from "../../src/data/errors.ts";
import { fetchItemHistory, saveEventNote } from "../../src/data/history.ts";
import { newRecordId } from "../../src/data/ids.ts";
import { submitWrites } from "../../src/data/writes.ts";
import { noteEdit } from "../../src/domain/history.ts";
import { createTask, deferTask } from "../../src/domain/schedule.ts";
import type { ActionResult, Item } from "../../src/domain/types.ts";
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

const at = (day: number) => ({
  now: new Date(2027, 3, day, 12),
  settings: {
    day_boundary: "04:00",
    daily_limit: 8,
    defer_threshold: 5,
    defer_basis: "delay_days" as const,
  },
  items: [],
});

async function submit(
  result: ActionResult,
  tags: { id: string; name: string }[] = [],
) {
  if (!result.ok) throw new Error(`domain 拒绝了：${result.reason}`);
  await submitWrites(pb, { ...result, tags });
}

/** 4 月 day 日新建一条任务，当天顺延，返回它的操作记录（新建、顺延） */
async function deferred(
  day: number,
  reason: { tags?: string[]; note?: string },
  tags: { id: string; name: string }[] = [],
) {
  const id = newRecordId();
  const date = `2027-04-${String(day).padStart(2, "0")}`;
  await submit(createTask({ id, title: `任务 ${day}`, date }, at(day)));
  const item = await pb.collection("items").getOne<Item>(id);
  await submit(deferTask(item, reason, at(day)), tags);
  const [created, defer] = await fetchItemHistory(pb, id);
  return { id, created: created!, defer: defer! };
}

async function failure(input: { id: string; note: string; before: string }) {
  try {
    await saveEventNote(pb, input);
    return null;
  } catch (error) {
    return classifyError(error);
  }
}

test("补写说明：只改说明，标签、日期、动作都不动；操作记录按时间先后列出", async () => {
  const tag = { id: newRecordId(), name: "低估了量" };
  const { id, created, defer } = await deferred(1, { tags: [tag.id] }, [tag]);
  expect(created).toMatchObject({ action: "create", to_date: "2027-04-01" });
  expect(defer).toMatchObject({ action: "defer", tags: [tag.id], note: "" });

  await saveEventNote(pb, {
    id: defer.id,
    note: " 1-A 里有 6 个点\n没估好量 ",
    before: "",
  });

  const [, after] = await fetchItemHistory(pb, id);
  expect(after).toEqual({
    ...defer,
    note: "1-A 里有 6 个点\n没估好量",
  });
  // 选了标签的能清空
  await saveEventNote(pb, { id: defer.id, note: "", before: after!.note });
  expect((await fetchItemHistory(pb, id))[1]?.note).toBe("");
});

test("两台设备同时改：后到的带着旧的说明，被拒绝（算别处改过），不覆盖", async () => {
  const { id, defer } = await deferred(2, { note: "开会" });

  await saveEventNote(pb, { id: defer.id, note: "开会到很晚", before: "开会" });
  expect(
    await failure({ id: defer.id, note: "开会到九点", before: "开会" }),
  ).toEqual({ kind: "stale" });
  expect((await fetchItemHistory(pb, id))[1]?.note).toBe("开会到很晚");
});

test("没选标签的不能清空说明；不要交代原因的动作不能写（和 domain 的 noteEdit 一致）", async () => {
  const { created, defer } = await deferred(3, { note: "开会" });

  expect(noteEdit(defer, "")).toEqual({ ok: false, reason: "reason_required" });
  expect(
    await failure({ id: defer.id, note: " ", before: "开会" }),
  ).toMatchObject({
    kind: "unknown",
  });

  expect(noteEdit(created, "x")).toEqual({ ok: false, reason: "wrong_state" });
  expect(
    await failure({ id: created.id, note: "x", before: "" }),
  ).toMatchObject({
    kind: "unknown",
  });

  // 不在的记录：按别处改过处理
  expect(
    await failure({ id: "nosuchevent0000", note: "x", before: "" }),
  ).toEqual({ kind: "stale" });
});

test("没登录不能改；记录的接口照样不能改说明", async () => {
  const { defer } = await deferred(4, { note: "开会" });

  const anonymous = await server.anonymous("POST", "/api/events/note", {
    id: defer.id,
    note: "x",
    before: "开会",
  });
  expect(anonymous.status).toBe(401);
  const patch = await server.user(
    "PATCH",
    `/api/collections/events/records/${defer.id}`,
    { note: "x" },
  );
  expect(patch.status).toBe(403);
});
