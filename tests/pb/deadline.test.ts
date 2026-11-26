// 截止日期（v0.3 M48）：池子里的条目到了截止前“提前几天”自动进日程，钩子认出它、不拦每日上限。
// 用应用里的读写（src/data/）和规则（src/domain/due.ts）对真实的 PocketBase 跑一遍。
// 钩子按服务器的本机时间算“今天”，这里的“今天”也按本机时间算（同一台机器、同一个时区）；
// 截止日期都离提前天数的边界至少一天，日界线前后跑也不会两边对不上。
import PocketBase from "pocketbase";
import { afterAll, afterEach, beforeAll, expect, test } from "vitest";

import { classifyError } from "../../src/data/errors.ts";
import { newRecordId } from "../../src/data/ids.ts";
import { fetchActiveItems } from "../../src/data/items.ts";
import { submitWrites } from "../../src/data/writes.ts";
import { addDays, logicalDate } from "../../src/domain/dates.ts";
import { enterByDeadline } from "../../src/domain/due.ts";
import { scheduleItem } from "../../src/domain/schedule.ts";
import type { ActionResult, Item } from "../../src/domain/types.ts";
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

const BOUNDARY = "04:00";
const LEAD = 3; // 默认的提前天数
const today = () => logicalDate(new Date(), BOUNDARY);
const deadlineCtx = () => ({
  now: new Date(),
  settings: { day_boundary: BOUNDARY, due_lead_days: LEAD },
  items: [],
});

async function submit(result: ActionResult) {
  if (!result.ok) throw new Error(`domain 拒绝了：${result.reason}`);
  await submitWrites(pb, result);
}

const failureOf = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: unknown) => classifyError(error).kind,
  );

async function settingRow(key: string) {
  const rows = await pb
    .collection("settings")
    .getFullList<{ id: string; key: string }>();
  return rows.find((row) => row.key === key)?.id ?? "";
}

async function setDailyLimit(limit: number) {
  await pb
    .collection("settings")
    .update(await settingRow("daily_limit"), { value: limit });
}
afterEach(() => setDailyLimit(8));

/** 池子里的一条，设了截止日期 */
const pooled = (due: string): Promise<Item> =>
  pb.collection("items").create<Item>({
    pool: "buy",
    state: "pooled",
    title: "买车票",
    pooled_at: new Date().toISOString(),
    due_date: due,
  });

/** 那天先排满（上限 1、已经有一条） */
async function fillDay(date: string) {
  await setDailyLimit(1);
  await pb.collection("items").create({
    pool: "unscheduled",
    state: "scheduled",
    title: "那天已经有一条",
    planned_date: date,
    original_date: date,
  });
}

test("到了截止前提前几天自动进日程：不拦每日上限，但计入那天的数量", async () => {
  const due = addDays(today(), 2);
  await fillDay(due);
  const item = await pooled(due);

  await submit(enterByDeadline(item, deadlineCtx()));
  const entered = await pb.collection("items").getOne<Item>(item.id);
  expect(entered).toMatchObject({
    state: "scheduled",
    planned_date: due,
    original_date: due,
    due_date: due,
  });

  // 那天现在 2/1，普通任务照样进不去
  const blocked = await failureOf(
    pb.collection("items").create({
      pool: "unscheduled",
      state: "scheduled",
      title: "再加一条",
      planned_date: due,
      original_date: due,
    }),
  );
  expect(blocked).toBe("day_full");
});

test("截止已经过了才进的（设备好几天没开）也不拦", async () => {
  const due = addDays(today(), -2);
  await fillDay(due);
  const item = await pooled("");
  // 截止日期不能设到今天之前，模拟“设的时候还没过、后来过了”：直接在库里写
  const stale = await pb
    .collection("items")
    .update<Item>(item.id, { due_date: due, version: item.version });

  await submit(enterByDeadline(stale, deadlineCtx()));
  expect(
    (await pb.collection("items").getOne<Item>(item.id)).planned_date,
  ).toBe(due);
});

test("手动安排到截止那天、还没到提前几天：照样数名额", async () => {
  const due = addDays(today(), LEAD + 5);
  await fillDay(due);
  const item = await pooled(due);
  // 设备上的名额数漏了（items 是空的），只看服务器拦不拦
  const result = scheduleItem(
    item,
    { date: due },
    {
      now: new Date(),
      settings: { day_boundary: BOUNDARY, daily_limit: 8 },
      items: [],
    },
  );
  expect(await failureOf(submit(result))).toBe("day_full");
});

test("截止日期和排期在同一次请求里一起改的：照样数名额（只认已经设好的截止日期）", async () => {
  const due = addDays(today(), 1);
  await fillDay(due);
  const item = await pooled("");
  const blocked = await failureOf(
    pb.collection("items").update(item.id, {
      state: "scheduled",
      planned_date: due,
      original_date: due,
      due_date: due,
      version: item.version,
    }),
  );
  expect(blocked).toBe("day_full");
});

test("两台设备同时把同一条自动排进日程：只成功一条，操作记录只有一条排期", async () => {
  const due = addDays(today(), 1);
  const item = await pooled(due);
  const results = await Promise.all([
    failureOf(submit(enterByDeadline(item, deadlineCtx()))),
    failureOf(submit(enterByDeadline(item, deadlineCtx()))),
  ]);

  expect(results.filter((kind) => kind === null)).toHaveLength(1);
  expect(results).toContain("stale");
  const events = await pb.collection("events").getFullList<{ action: string }>({
    filter: pb.filter("item = {:id}", { id: item.id }),
  });
  expect(events.map((event) => event.action)).toEqual(["schedule"]);
  const scheduled = (await fetchActiveItems(pb, today())).filter(
    (active) => active.id === item.id,
  );
  expect(scheduled).toHaveLength(1);
});

test("提前天数从设置读：改成 0 后，截止日之前手动排到截止那天要数名额", async () => {
  const leadRow = await settingRow("due_lead_days");
  await pb.collection("settings").update(leadRow, { value: 0 });
  try {
    const due = addDays(today(), 2 + 20);
    await fillDay(due);
    const item = await pooled(due);
    const result = enterByDeadline(item, {
      ...deadlineCtx(),
      settings: { day_boundary: BOUNDARY, due_lead_days: 0 },
    });
    // domain 也不让它进（还没到截止当天）
    expect(result).toEqual({ ok: false, reason: "not_due" });
    const forced = scheduleItem(
      item,
      { date: due },
      {
        now: new Date(),
        settings: { day_boundary: BOUNDARY, daily_limit: 8 },
        items: [],
      },
    );
    expect(await failureOf(submit(forced))).toBe("day_full");
  } finally {
    await pb.collection("settings").update(leadRow, { value: LEAD });
  }
});

// 防止新建了一条就以为钩子放行了：新建进日程的普通任务（带截止日期、计划日期就是截止日）照样数名额
test("新建一条计划日期就是截止日的日程任务：照样数名额（自动进日程只认从池子排进来的）", async () => {
  const due = addDays(today(), 30);
  await fillDay(due);
  const blocked = await failureOf(
    pb.collection("items").create({
      id: newRecordId(),
      pool: "unscheduled",
      state: "scheduled",
      title: "新建的",
      planned_date: due,
      original_date: due,
      due_date: due,
    }),
  );
  expect(blocked).toBe("day_full");
});
