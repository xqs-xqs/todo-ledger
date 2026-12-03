// 转成说明（v0.5 2.5）：pb_hooks/tags.pb.js 的转成说明接口，用应用里的调用（src/data/tags.ts）对真实的 PocketBase 跑一遍，
// 结果和 domain 的 convertedReason、toNoteBlocker 对照。
import PocketBase from "pocketbase";
import { afterAll, beforeAll, expect, test } from "vitest";

import { classifyError } from "../../src/data/errors.ts";
import { newRecordId } from "../../src/data/ids.ts";
import {
  convertTagToNote,
  fetchTags,
  fetchTagUses,
  mergeTags,
} from "../../src/data/tags.ts";
import { submitWrites } from "../../src/data/writes.ts";
import { createTask, deferTask, moveTask } from "../../src/domain/schedule.ts";
import {
  convertedReason,
  pickTagByName,
  rankTags,
  toNoteBlocker,
} from "../../src/domain/tags.ts";
import type { ActionResult, Item, Tag } from "../../src/domain/types.ts";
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
  now: new Date(2027, 1, day, 12),
  settings: {
    day_boundary: "04:00",
    daily_limit: 8,
    defer_threshold: 5,
    defer_basis: "delay_days" as const,
  },
  items: [],
});

async function submit(result: ActionResult) {
  if (!result.ok) throw new Error(`domain 拒绝了：${result.reason}`);
  await submitWrites(pb, result);
}

async function newTag(name: string): Promise<Tag> {
  const tag = { id: newRecordId(), name };
  await pb.collection("tags").create(tag);
  return tag;
}

interface Reason {
  tags: string[];
  note: string;
}

/** 2027-02-day 新建一条任务，当天用这些标签、说明顺延；返回那条顺延记录的 id */
async function deferredWith(day: number, tags: Tag[], note = "") {
  const id = newRecordId();
  const date = `2027-02-${String(day).padStart(2, "0")}`;
  await submit(createTask({ id, title: `任务 ${day}`, date }, at(day)));
  const item = await pb.collection("items").getOne<Item>(id);
  await submit(
    deferTask(item, { tags: tags.map((tag) => tag.id), note }, at(day)),
  );
  return eventOf(id, "defer");
}

async function eventOf(item: string, action: string) {
  const event = await pb
    .collection("events")
    .getFirstListItem<{ id: string }>(
      pb.filter("item = {:item} && action = {:action}", { item, action }),
    );
  return event.id;
}

const reasonOf = async (event: string): Promise<Reason> => {
  const { tags, note } = await pb
    .collection("events")
    .getOne<Reason>(event, { fields: "tags,note" });
  return { tags, note };
};

const tagOf = async (id: string) =>
  (await fetchTags(pb)).find((tag) => tag.id === id);

async function failure(...args: Parameters<typeof convertTagToNote>) {
  try {
    await convertTagToNote(...args);
    return null;
  } catch (error) {
    return classifyError(error);
  }
}

test("把“量太大，只完成了(1/6)”转成说明、挂上当场新建的“低估了量”：记录里的标签换掉、这句话进说明，标签没了", async () => {
  const sentence = await newTag("量太大，只完成了(1/6)");
  const busy = await newTag("没时间");
  const old = await newTag("量太大");
  const unrelated = await deferredWith(1, [busy], "开会");
  // 以前并进它的旧标签
  const oldMerged = await deferredWith(2, [old]);
  await mergeTags(pb, old.id, sentence.id);

  // 改期那次只选了这句
  const id = newRecordId();
  await submit(
    createTask({ id, title: "看完简历的 1-A", date: "2027-02-03" }, at(3)),
  );
  await submit(
    moveTask(
      await pb.collection("items").getOne<Item>(id),
      { date: "2027-02-05", tags: [sentence.id] },
      at(4),
    ),
  );
  const rescheduled = await eventOf(id, "reschedule");
  // 选了两个、原来就写了说明的
  const withNote = await deferredWith(6, [busy, sentence], "1-A 里有 6 个点");

  const before = await Promise.all(
    [rescheduled, withNote, oldMerged].map(reasonOf),
  );
  const tags = await fetchTags(pb);
  const attach = pickTagByName("低估了量", tags, newRecordId());
  expect(attach?.create).not.toBeNull();
  expect(toNoteBlocker(sentence, attach!.tag)).toBeNull();

  expect(await convertTagToNote(pb, sentence.id, attach)).toEqual({
    events: 3,
  });

  // 和 domain 的 convertedReason 一致
  const low = attach!.tag.id;
  expect(await reasonOf(rescheduled)).toEqual({
    tags: [low],
    note: "量太大，只完成了(1/6)",
  });
  expect(await reasonOf(withNote)).toEqual({
    tags: [busy.id, low],
    note: "量太大，只完成了(1/6)\n1-A 里有 6 个点",
  });
  const after = await Promise.all(
    [rescheduled, withNote, oldMerged].map(reasonOf),
  );
  expect(after).toEqual(
    before.map((reason) => convertedReason(reason, sentence, low)),
  );
  // 没用它的不动
  expect(await reasonOf(unrelated)).toEqual({ tags: [busy.id], note: "开会" });

  // 这个标签没了；以前并进它的改指向短标签；选标签的列表里没有那句，有“低估了量”
  const now = await fetchTags(pb);
  expect(now.find((tag) => tag.id === sentence.id)).toBeUndefined();
  expect((await tagOf(old.id))?.merged_into).toBe(low);
  expect(
    rankTags(now, await fetchTagUses(pb), "reschedule").map((tag) => tag.name),
  ).toEqual(["低估了量", "没时间"]);
});

test("不挂短标签：记录里去掉它；以前并进它的一起删；挂已有的、记录里本来就有的只留一个", async () => {
  const alone = await newTag("一整句话，不挂");
  const merged = await newTag("并进去的旧说法");
  const tired = await newTag("累了");
  await deferredWith(8, [merged]);
  await mergeTags(pb, merged.id, alone.id);
  const both = await deferredWith(9, [alone, tired], "");

  expect(await convertTagToNote(pb, alone.id, null)).toEqual({ events: 2 });
  expect(await reasonOf(both)).toEqual({
    tags: [tired.id],
    note: "一整句话，不挂",
  });
  expect(await tagOf(alone.id)).toBeUndefined();
  expect(await tagOf(merged.id)).toBeUndefined();

  const again = await newTag("又一句话");
  const dup = await deferredWith(10, [again, tired], "原来的");
  await convertTagToNote(pb, again.id, { tag: tired, create: null });
  expect(await reasonOf(dup)).toEqual({
    tags: [tired.id],
    note: "又一句话\n原来的",
  });
});

test("转不了的什么都不改：挂自己、被并掉的、不在的、新建的短标签重名；没登录不能转", async () => {
  const a = await newTag("甲句");
  const b = await newTag("乙");
  const c = await newTag("丙");
  const event = await deferredWith(12, [a], "");
  await mergeTags(pb, b.id, c.id);
  const tags = await fetchTags(pb);
  const find = (id: string) => tags.find((tag) => tag.id === id)!;

  expect(toNoteBlocker(find(a.id), find(a.id))).toBe("same_tag");
  expect(
    await failure(pb, a.id, { tag: find(a.id), create: null }),
  ).toMatchObject({ kind: "unknown" });

  expect(toNoteBlocker(find(b.id), null)).toBe("tag_merged");
  expect(await failure(pb, b.id, null)).toEqual({ kind: "stale" });
  expect(toNoteBlocker(find(a.id), find(b.id))).toBe("tag_merged");
  expect(await failure(pb, a.id, { tag: find(b.id), create: null })).toEqual({
    kind: "stale",
  });

  expect(await failure(pb, "nosuchtag000000", null)).toEqual({
    kind: "stale",
  });

  // 新建的短标签和已有的重名：唯一索引拦下，整个事务回滚
  const clash = { id: newRecordId(), name: "丙" };
  expect(await failure(pb, a.id, { tag: clash, create: clash })).toMatchObject({
    kind: "unknown",
  });

  const anonymous = await server.anonymous("POST", "/api/tags/to-note", {
    tag: a.id,
    attach: "",
  });
  expect(anonymous.status).toBe(401);

  // 一条都没改
  expect(await reasonOf(event)).toEqual({ tags: [a.id], note: "" });
  expect(await tagOf(a.id)).toBeDefined();
  expect(await tagOf(clash.id)).toBeUndefined();
});
