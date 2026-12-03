// 标签合并（M40）：pb_hooks/tags.pb.js 的合并接口，用应用里的调用（src/data/tags.ts）对真实的 PocketBase 跑一遍。
import PocketBase from "pocketbase";
import { afterAll, beforeAll, expect, test } from "vitest";

import { classifyError } from "../../src/data/errors.ts";
import { newRecordId } from "../../src/data/ids.ts";
import {
  fetchTags,
  fetchTagUses,
  mergeTags,
  restoreTag,
} from "../../src/data/tags.ts";
import { fetchWeekData } from "../../src/data/weekly.ts";
import { submitWrites } from "../../src/data/writes.ts";
import {
  abandonTask,
  createTask,
  deferTask,
} from "../../src/domain/schedule.ts";
import {
  mergeBlocker,
  pickTagByName,
  rankTags,
} from "../../src/domain/tags.ts";
import type { ActionResult, Item, Tag } from "../../src/domain/types.ts";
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

/** 2027-02-day 新建一条任务，当天用这个标签顺延 */
async function deferredWith(day: number, tag: Tag) {
  const id = newRecordId();
  const date = `2027-02-${String(day).padStart(2, "0")}`;
  await submit(createTask({ id, title: `任务 ${day}`, date }, at(day)));
  const item = await pb.collection("items").getOne<Item>(id);
  await submit(deferTask(item, { tags: [tag.id] }, at(day)));
  return id;
}

const tagOf = async (id: string) =>
  (await fetchTags(pb)).find((tag) => tag.id === id);

/** 合并失败时的分类 */
async function mergeFailure(from: string, into: string) {
  try {
    await mergeTags(pb, from, into);
    return null;
  } catch (error) {
    return classifyError(error);
  }
}

test("合并：历史记录的标签一起改过去，旧标签记下并进了哪个；以前并进它的也跟着改指向", async () => {
  const busy = await newTag("没时间");
  const short = await newTag("时间不够");
  const rushed = await newTag("赶不及");
  await deferredWith(1, busy);
  await deferredWith(2, short);
  await deferredWith(3, short);
  await deferredWith(4, rushed);

  // 先把“赶不及”并进“时间不够”，再把“时间不够”并进“没时间”
  expect(await mergeTags(pb, rushed.id, short.id)).toEqual({ events: 1 });
  expect(await mergeTags(pb, short.id, busy.id)).toEqual({ events: 3 });

  const uses = await fetchTagUses(pb);
  expect(uses.filter((use) => use.tag === busy.id)).toHaveLength(4);
  expect(uses.filter((use) => use.tag !== busy.id)).toEqual([]);
  expect((await tagOf(short.id))?.merged_into).toBe(busy.id);
  expect((await tagOf(rushed.id))?.merged_into).toBe(busy.id);

  // 选择器里只剩一个；输入旧名字选中的是“没时间”
  const tags = await fetchTags(pb);
  expect(rankTags(tags, uses, "defer").map((tag) => tag.name)).toEqual([
    "没时间",
  ]);
  expect(pickTagByName("时间不够", tags, newRecordId())).toMatchObject({
    tag: { id: busy.id },
    create: null,
  });

  // 周报的原因排行合在一起
  const end = "2027-02-07";
  const data = await fetchWeekData(pb, reportFetchRange(end));
  const report = weeklyReport({ end, ...data, tags, firstDate: null });
  expect(report.reasons.map((r) => [r.name, r.count])).toEqual([["没时间", 4]]);
});

test("不能并进自己；被并掉的不能再并、也不能当目标（和 domain 的 mergeBlocker 一致）；改不成的什么都不改", async () => {
  const a = await newTag("甲");
  const b = await newTag("乙");
  const c = await newTag("丙");
  await deferredWith(8, a);
  await mergeTags(pb, b.id, c.id);
  const tags = await fetchTags(pb);
  const find = (id: string) => tags.find((tag) => tag.id === id)!;

  expect(mergeBlocker(find(a.id), find(a.id))).toBe("same_tag");
  expect(await mergeFailure(a.id, a.id)).toMatchObject({ kind: "unknown" });

  expect(mergeBlocker(find(b.id), find(a.id))).toBe("tag_merged");
  expect(await mergeFailure(b.id, a.id)).toEqual({ kind: "stale" });
  expect(mergeBlocker(find(a.id), find(b.id))).toBe("tag_merged");
  expect(await mergeFailure(a.id, b.id)).toEqual({ kind: "stale" });

  // 不在的标签：404，也按别处改过处理
  expect(await mergeFailure(a.id, "nosuchtag000000")).toEqual({
    kind: "stale",
  });

  // 一条都没改
  const uses = await fetchTagUses(pb);
  expect(uses.filter((use) => use.tag === a.id)).toHaveLength(1);
  expect((await tagOf(a.id))?.merged_into).toBe("");
});

test("没登录不能合并；操作记录在接口上照样不能改", async () => {
  const a = await newTag("丁");
  const b = await newTag("戊");
  const id = await deferredWith(10, a);

  const anonymous = await server.anonymous("POST", "/api/tags/merge", {
    from: a.id,
    into: b.id,
  });
  expect(anonymous.status).toBe(401);

  const event = await pb
    .collection("events")
    .getFirstListItem<{ id: string }>(pb.filter("item = {:id}", { id }));
  const patch = await server.user(
    "PATCH",
    `/api/collections/events/records/${event.id}`,
    { tags: [b.id] },
  );
  expect(patch.status).toBe(403);
});

test("放弃的记录也一起改（不只是顺延）", async () => {
  const a = await newTag("己");
  const b = await newTag("庚");
  const id = newRecordId();
  await submit(createTask({ id, title: "放弃的", date: "2027-02-12" }, at(12)));
  const item = await pb.collection("items").getOne<Item>(id);
  await submit(abandonTask(item, { tags: [a.id] }, at(12)));
  expect(await mergeTags(pb, a.id, b.id)).toEqual({ events: 1 });
});

test("恢复：被合并的标签重新独立，以后能单独选；合并时改过去的记录不回来", async () => {
  const busy = await newTag("忙不过来");
  const short = await newTag("来不及");
  await deferredWith(14, short);
  await mergeTags(pb, short.id, busy.id);

  await restoreTag(pb, short.id);
  const tags = await fetchTags(pb);
  expect(tags.find((tag) => tag.id === short.id)?.merged_into).toBe("");
  expect(pickTagByName("来不及", tags, newRecordId())).toMatchObject({
    tag: { id: short.id },
    create: null,
  });

  // 以后的记录用它自己；之前那条仍算在“忙不过来”
  await deferredWith(15, short);
  const uses = await fetchTagUses(pb);
  expect(uses.filter((use) => use.tag === short.id)).toHaveLength(1);
  expect(uses.filter((use) => use.tag === busy.id)).toHaveLength(1);

  // 恢复后还能再合并（只改恢复以后的那条）
  expect(await mergeTags(pb, short.id, busy.id)).toEqual({ events: 1 });
});

test("merged_into 只能经合并接口设上：普通的记录接口只能清空，新建时不能带", async () => {
  const a = await newTag("辛");
  const b = await newTag("壬");
  const patch = await server.user<{ data: Record<string, { code: string }> }>(
    "PATCH",
    `/api/collections/tags/records/${a.id}`,
    { merged_into: b.id },
  );
  expect(patch.status).toBe(400);
  expect(patch.body.data.merged_into?.code).toBe("merge_via_route");
  expect((await tagOf(a.id))?.merged_into).toBe("");

  const create = await server.user<{ data: Record<string, { code: string }> }>(
    "POST",
    "/api/collections/tags/records",
    { name: "癸", merged_into: b.id },
  );
  expect(create.status).toBe(400);
  expect(create.body.data.merged_into?.code).toBe("merge_via_route");

  // 改名这类别的修改照常
  const rename = await server.user(
    "PATCH",
    `/api/collections/tags/records/${a.id}`,
    {
      name: "辛二",
    },
  );
  expect(rename.status).toBe(200);
});

test("一条记录里有几个标签：只换掉被并的那个；合并后两个一样的只留一个（v0.5）", async () => {
  const tired = await newTag("累了");
  const sleepy = await newTag("困了");
  const meeting = await newTag("开会");
  const both = newRecordId();
  await submit(
    createTask({ id: both, title: "两个都选", date: "2027-02-16" }, at(16)),
  );
  await submit(
    deferTask(
      await pb.collection("items").getOne<Item>(both),
      { tags: [sleepy.id, meeting.id, tired.id], note: "开完会就困了" },
      at(16),
    ),
  );
  const one = await deferredWith(17, sleepy);

  expect(await mergeTags(pb, sleepy.id, tired.id)).toEqual({ events: 2 });

  const tagsOf = async (item: string) =>
    (
      await pb
        .collection("events")
        .getFirstListItem<{ tags: string[]; note: string }>(
          pb.filter("item = {:item} && action = 'defer'", { item }),
        )
    ).tags;
  // 换成“累了”后和原来的“累了”重复，只留靠前的那个位置；说明不动
  expect(await tagsOf(both)).toEqual([tired.id, meeting.id]);
  expect(await tagsOf(one)).toEqual([tired.id]);

  // 标签的使用次数：一条记录里一个标签算一次
  const uses = await fetchTagUses(pb);
  expect(uses.filter((use) => use.tag === tired.id)).toHaveLength(2);
  expect(uses.filter((use) => use.tag === sleepy.id)).toEqual([]);
});
