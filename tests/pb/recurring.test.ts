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
import { completeTask, uncompleteTask } from "../../src/domain/schedule.ts";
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
