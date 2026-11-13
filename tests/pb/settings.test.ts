// 设置页的保存（M28）：用应用里的读写（src/data/settings.ts）和合并规则（src/domain/settings.ts）
// 对真实的 PocketBase 跑一遍。
import PocketBase from "pocketbase";
import { afterAll, beforeAll, expect, test } from "vitest";

import { classifyError } from "../../src/data/errors.ts";
import { newRecordId } from "../../src/data/ids.ts";
import {
  fetchSettingRows,
  fetchSettings,
  parseSettings,
  submitSettingChanges,
} from "../../src/data/settings.ts";
import { submitWrites } from "../../src/data/writes.ts";
import { createTask } from "../../src/domain/schedule.ts";
import {
  editSetting,
  poolLimitField,
  saveSettings,
  type SettingField,
  type SettingsDraft,
} from "../../src/domain/settings.ts";
import type { Settings } from "../../src/domain/types.ts";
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

/** 在 base 这份设置上改几格 */
const edits = (base: Settings, pairs: [SettingField, string][]) =>
  pairs.reduce<SettingsDraft>(
    (draft, [field, text]) => editSetting(draft, base, field, text),
    {},
  );

/** 和 useSaveSettings 一样：保存前重新取一次，比对、合并，再一次提交 */
async function save(draft: SettingsDraft) {
  const rows = await fetchSettingRows(pb);
  const result = saveSettings(draft, parseSettings(rows));
  if (result.ok) await submitSettingChanges(pb, rows, result.changes);
  return result;
}

test("保存：改了的几项写进去，读出来就是新值；钩子马上按新的每日上限拦", async () => {
  const before = await fetchSettings(pb);
  const result = await save(
    edits(before, [
      ["daily_limit", "1"],
      ["day_boundary", "03:00"],
      ["delay_levels.2", "10"],
      [poolLimitField("buy"), "9"],
    ]),
  );
  expect(result.ok).toBe(true);

  const after = await fetchSettings(pb);
  expect(after).toEqual({
    ...before,
    daily_limit: 1,
    day_boundary: "03:00",
    delay_levels: [1, 3, 10],
    pool_limits: { ...before.pool_limits, buy: 9 },
  });

  // 每日上限改成 1：同一天的第二条被服务器拦下
  const ctx = {
    now: new Date(2027, 4, 1, 12),
    settings: { day_boundary: "03:00", daily_limit: 99 },
    items: [],
  };
  const task = () => {
    const result = createTask(
      { id: newRecordId(), title: "任务", date: "2027-05-01" },
      ctx,
    );
    if (!result.ok) throw new Error(result.reason);
    return result;
  };
  await submitWrites(pb, task());
  const failure = await submitWrites(pb, task()).catch(classifyError);
  expect(failure).toEqual({ kind: "day_full" });
});

test("别处改了别的格子：合并；别处改了同一格：拒绝，什么都不写", async () => {
  const seen = await fetchSettings(pb);
  const draft = edits(seen, [
    [poolLimitField("want"), "12"],
    ["defer_threshold", "5"],
  ]);

  // 另一台设备在这期间改了灵感的上限
  const rows = await fetchSettingRows(pb);
  const limitsRow = rows.find((row) => row.key === "pool_limits")!;
  await pb.collection("settings").update(limitsRow.id, {
    value: { ...seen.pool_limits, idea: 60 },
  });
  expect((await save(draft)).ok).toBe(true);
  const merged = await fetchSettings(pb);
  expect(merged.pool_limits).toMatchObject({ idea: 60, want: 12 });
  expect(merged.defer_threshold).toBe(5);

  // 这次两边改的是同一格
  const next = edits(merged, [
    ["defer_threshold", "7"],
    ["daily_limit", "4"],
  ]);
  const thresholdRow = rows.find((row) => row.key === "defer_threshold")!;
  await pb.collection("settings").update(thresholdRow.id, { value: 6 });
  expect(await save(next)).toEqual({
    ok: false,
    reason: "stale",
    fields: ["defer_threshold"],
  });
  const untouched = await fetchSettings(pb);
  expect(untouched.defer_threshold).toBe(6);
  expect(untouched.daily_limit).toBe(merged.daily_limit);
});

test("一次提交里有一项写不进去：整批不改", async () => {
  const rows = await fetchSettingRows(pb);
  const before = parseSettings(rows);
  // 一项找到的是不存在的记录（比如本机拿着的那份已经过时）
  const broken = rows.map((row) =>
    row.key === "review_reminder_time"
      ? { ...row, id: "missingrecord01" }
      : row,
  );

  const failure = await submitSettingChanges(pb, broken, [
    { key: "daily_limit", value: 3 },
    { key: "review_reminder_time", value: "21:00" },
  ]).catch(classifyError);

  expect(failure).toEqual({ kind: "stale" });
  expect(await fetchSettings(pb)).toEqual(before);
});
