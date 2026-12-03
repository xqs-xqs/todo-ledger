// 周期事项（M34）：用应用里的读写（src/data/）和规则（src/domain/recurring.ts）对真实的 PocketBase 跑一遍。
import PocketBase from "pocketbase";
import { afterAll, beforeAll, expect, test } from "vitest";

import { classifyError } from "../../src/data/errors.ts";
import { newRecordId } from "../../src/data/ids.ts";
import { fetchActiveItems } from "../../src/data/items.ts";
import { fetchRecurring } from "../../src/data/recurring.ts";
import { submitWrites } from "../../src/data/writes.ts";
import {
  createRecurring,
  editRecurring,
  enterSchedule,
  type RecurringInput,
} from "../../src/domain/recurring.ts";
import {
  completeTask,
  scheduleRecurring,
  uncompleteTask,
} from "../../src/domain/schedule.ts";
import type { ActionResult, Item, Recurring } from "../../src/domain/types.ts";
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

// 今天是 2027-05-01
const NOON = new Date(2027, 4, 1, 12);
const TODAY = "2027-05-01";
const clock = { now: NOON, settings: { day_boundary: "04:00" } };
const ctx = (recurring: Recurring[] = []) => ({
  ...clock,
  settings: { day_boundary: "04:00", daily_limit: 8 },
  items: [],
  recurring,
});

async function submit(result: ActionResult) {
  if (!result.ok) throw new Error(`domain 拒绝了：${result.reason}`);
  await submitWrites(pb, result);
}

const input = (overrides: Partial<RecurringInput> = {}): RecurringInput => ({
  name: "房租",
  rule: { kind: "monthly", day: 3 },
  next_due: "2027-05-03",
  remind_days: [3, 1],
  note: "转给房东",
  ...overrides,
});

async function newRecurring(overrides: Partial<RecurringInput> = {}) {
  const id = newRecordId();
  await submit(createRecurring({ ...input(overrides), id }, clock));
  return read(id);
}

async function read(id: string): Promise<Recurring> {
  const found = (await fetchRecurring(pb)).find((entry) => entry.id === id);
  if (!found) throw new Error(`没找到周期事项 ${id}`);
  return found;
}

const instanceOf = async (recurring: Recurring): Promise<Item | undefined> =>
  (await fetchActiveItems(pb, TODAY)).find(
    (item) => item.recurring === recurring.id,
  );

test("新建、读回来：规则、提前天数原样存着，没停用，版本号从 0 起", async () => {
  const rent = await newRecurring();

  expect(rent).toEqual({
    id: rent.id,
    name: "房租",
    rule: { kind: "monthly", day: 3 },
    next_due: "2027-05-03",
    remind_days: [3, 1],
    note: "转给房东",
    stopped: false,
    version: 0,
  });
});

test("编辑带版本号：拿着旧版本号改的被拒绝（409），新的 +1", async () => {
  const rent = await newRecurring();
  await submit(
    editRecurring(rent, input({ name: "房租和水费" }), { ...clock, items: [] }),
  );
  expect((await read(rent.id)).version).toBe(1);

  const stale = editRecurring(rent, input({ name: "另一台设备改的" }), {
    ...clock,
    items: [],
  });
  const error = await submit(stale).catch((caught: unknown) => caught);
  expect(classifyError(error).kind).toBe("stale");
  expect((await read(rent.id)).name).toBe("房租和水费");
});

test("这一期进日程、完成、取消完成：周期事项的到期日和任务一起改", async () => {
  const rent = await newRecurring();
  await submit(enterSchedule(rent, { id: newRecordId() }, ctx()));
  const instance = await instanceOf(rent);
  expect(instance).toMatchObject({
    title: "房租",
    note: "转给房东",
    planned_date: "2027-05-03",
    original_date: "2027-05-03",
    state: "scheduled",
  });
  const entered = await read(rent.id);
  expect(entered.version).toBe(1); // 进日程时版本号 +1

  await submit(completeTask(instance as Item, ctx([entered])));
  const advanced = await read(rent.id);
  expect(advanced).toMatchObject({ next_due: "2027-06-03", version: 2 });

  const done = (await fetchActiveItems(pb, TODAY)).find(
    (item) => item.id === instance?.id,
  );
  await submit(uncompleteTask(done as Item, ctx([advanced])));
  expect(await read(rent.id)).toMatchObject({
    next_due: "2027-05-03",
    version: 3,
  });
});

test("拿着旧的周期事项完成：整批被拒绝，任务也没完成", async () => {
  const rent = await newRecurring();
  await submit(enterSchedule(rent, { id: newRecordId() }, ctx()));
  const instance = (await instanceOf(rent)) as Item;

  // rent 是进日程之前读的，版本号已经旧了
  const error = await submit(completeTask(instance, ctx([rent]))).catch(
    (caught: unknown) => caught,
  );
  expect(classifyError(error).kind).toBe("stale");
  expect((await instanceOf(rent))?.state).toBe("scheduled");
  expect((await read(rent.id)).next_due).toBe("2027-05-03");
});

// ---------- M36：进日程 ----------

test("两台设备同时建同一期：只成功一条；后到的被拒绝（先碰到“已经有一期”，没有的话也会版本冲突）", async () => {
  const rent = await newRecurring();
  const [first, second] = await Promise.allSettled([
    submit(enterSchedule(rent, { id: newRecordId() }, ctx())),
    submit(enterSchedule(rent, { id: newRecordId() }, ctx())),
  ]);

  const results = [first, second];
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  const failed = results.find((r) => r.status === "rejected");
  expect(classifyError(failed?.reason).kind).toBe("recurring_active");
  const instances = (await fetchActiveItems(pb, TODAY)).filter(
    (item) => item.recurring === rent.id,
  );
  expect(instances).toHaveLength(1);
});

test("拿着旧的周期事项（这一期已经完成）去建：版本冲突，不会把完成了的那期再建一遍", async () => {
  const rent = await newRecurring();
  await submit(enterSchedule(rent, { id: newRecordId() }, ctx()));
  const entered = await read(rent.id);
  await submit(completeTask((await instanceOf(rent)) as Item, ctx([entered])));

  // 另一台设备的周期事项还是旧的（到期日没推），任务列表是新的（这一期已经完成）
  const error = await submit(
    enterSchedule(entered, { id: newRecordId() }, ctx()),
  ).catch((caught: unknown) => caught);
  expect(classifyError(error).kind).toBe("stale");
  const scheduled = (await fetchActiveItems(pb, TODAY)).filter(
    (item) => item.recurring === rent.id && item.state === "scheduled",
  );
  expect(scheduled).toEqual([]);
});

test("进日程不拦每日上限，但计入那天的数量", async () => {
  const day = "2027-05-20";
  const settingRows = await pb
    .collection("settings")
    .getFullList<{ id: string; key: string }>();
  const limitRow = settingRows.find((row) => row.key === "daily_limit");
  await pb.collection("settings").update(limitRow?.id ?? "", { value: 1 });
  try {
    await pb.collection("items").create({
      pool: "unscheduled",
      state: "scheduled",
      title: "那天已经有一条",
      planned_date: day,
      original_date: day,
    });
    const rent = await newRecurring({
      rule: { kind: "monthly", day: 20 },
      next_due: day,
      remind_days: [30],
    });
    await submit(enterSchedule(rent, { id: newRecordId() }, ctx()));
    expect((await instanceOf(rent))?.planned_date).toBe(day);

    // 那天满了（2/1），普通任务照样进不去
    const error = await pb
      .collection("items")
      .create({
        pool: "unscheduled",
        state: "scheduled",
        title: "再加一条",
        planned_date: day,
        original_date: day,
      })
      .catch((caught: unknown) => caught);
    expect(classifyError(error).kind).toBe("day_full");
  } finally {
    await pb.collection("settings").update(limitRow?.id ?? "", { value: 8 });
  }
});

test("提前安排（v0.5 1.7）：计划日期早于到期日的要数每日上限，服务器也拦；排进来后完成照常推到下一期", async () => {
  const day = "2027-05-10";
  const settingRows = await pb
    .collection("settings")
    .getFullList<{ id: string; key: string }>();
  const limitRow = settingRows.find((row) => row.key === "daily_limit");
  await pb.collection("settings").update(limitRow?.id ?? "", { value: 1 });
  try {
    await pb.collection("items").create({
      pool: "unscheduled",
      state: "scheduled",
      title: "那天已经有一条",
      planned_date: day,
      original_date: day,
    });
    const water = await newRecurring({
      name: "水费",
      rule: { kind: "monthly", day: 12 },
      next_due: "2027-05-12",
      remind_days: [1],
    });

    // 本机不知道那天满了（items 是空的），服务器拦下
    const blocked = scheduleRecurring(
      water,
      { id: newRecordId(), date: day },
      ctx(),
    );
    const error = await submit(blocked).catch((caught: unknown) => caught);
    expect(classifyError(error).kind).toBe("day_full");
    expect(await instanceOf(water)).toBeUndefined();

    // 别的日子照常排进去：计划日期是那天，原定日期、截止日期还是到期日
    const id = newRecordId();
    await submit(scheduleRecurring(water, { id, date: "2027-05-11" }, ctx()));
    const early = await instanceOf(water);
    expect(early).toMatchObject({
      id,
      planned_date: "2027-05-11",
      original_date: "2027-05-12",
      due_date: "2027-05-12",
    });

    // 完成：周期事项推到下一期
    const current = await read(water.id);
    await submit(completeTask(early as Item, ctx([current])));
    expect((await read(water.id)).next_due).toBe("2027-06-12");
  } finally {
    await pb.collection("settings").update(limitRow?.id ?? "", { value: 8 });
  }
});

test("同一个周期事项同时只有一期：下一期已经进了日程，上一期不能取消完成", async () => {
  const filter = await newRecurring({
    name: "换滤芯",
    rule: { kind: "every_days", days: 2 },
    next_due: "2027-05-02",
    remind_days: [3],
  });
  await submit(enterSchedule(filter, { id: newRecordId() }, ctx()));
  const first = (await instanceOf(filter)) as Item;
  await submit(completeTask(first, ctx([await read(filter.id)])));
  // 下一期（5/4）也到了提醒日，进了日程
  await submit(
    enterSchedule(await read(filter.id), { id: newRecordId() }, ctx()),
  );

  const done = (await fetchActiveItems(pb, TODAY)).find(
    (item) => item.id === first.id,
  ) as Item;
  const error = await submit(
    uncompleteTask(done, ctx([await read(filter.id)])),
  ).catch((caught: unknown) => caught);
  expect(classifyError(error).kind).toBe("recurring_active");
});
