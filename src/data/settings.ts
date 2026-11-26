// 读 settings 表：一行一项，value 是 JSON。读到的值不对说明数据坏了，直接抛错，界面显示加载失败。
import type PocketBase from "pocketbase";

import { parseTimeOfDay } from "../domain/dates";
import { isRemindDays } from "../domain/recurring";
import type { SettingChange } from "../domain/settings";
import { POOLS, type Settings } from "../domain/types";

export interface SettingRow {
  key: string;
  value: unknown;
}

/** 表里的一行，带记录 id（改值时要用）。 */
export interface StoredSettingRow extends SettingRow {
  id: string;
}

export async function fetchSettings(pb: PocketBase): Promise<Settings> {
  return parseSettings(await fetchSettingRows(pb));
}

export function fetchSettingRows(pb: PocketBase): Promise<StoredSettingRow[]> {
  return pb
    .collection("settings")
    .getFullList<StoredSettingRow>({ fields: "id,key,value" });
}

/**
 * 设置页保存：改了的几项一次提交（batch），要么都改上，要么都没改。
 * rows 是保存前刚取到的那份，用来找每一项的记录 id。
 */
export async function submitSettingChanges(
  pb: PocketBase,
  rows: readonly StoredSettingRow[],
  changes: readonly SettingChange[],
): Promise<void> {
  if (changes.length === 0) return;
  const batch = pb.createBatch();
  for (const { key, value } of changes) {
    const row = rows.find((candidate) => candidate.key === key);
    if (!row) throw new Error(`设置项 ${key} 不在表里`);
    batch.collection("settings").update(row.id, { value });
  }
  await batch.send();
}

/** 把 settings 表的行拼成一个对象，缺项或类型不对就抛错。 */
export function parseSettings(rows: readonly SettingRow[]): Settings {
  const values = new Map(rows.map((row) => [row.key, row.value]));
  const read = <K extends keyof Settings>(
    key: K,
    check: (value: unknown) => boolean,
  ): Settings[K] => {
    const value = values.get(key);
    if (!check(value)) {
      throw new Error(`设置项 ${key} 缺失或格式不对：${JSON.stringify(value)}`);
    }
    return value as Settings[K];
  };

  return {
    day_boundary: read("day_boundary", isTimeOfDay),
    review_reminder_time: read("review_reminder_time", isTimeOfDay),
    daily_limit: read("daily_limit", isCount),
    defer_threshold: read("defer_threshold", isCount),
    defer_basis: read(
      "defer_basis",
      (value) => value === "delay_days" || value === "defer_streak",
    ),
    delay_levels: read(
      "delay_levels",
      (value) =>
        Array.isArray(value) && value.length === 3 && value.every(isCount),
    ),
    pool_full_list_size: read("pool_full_list_size", isCount),
    pool_limits: read("pool_limits", isPoolCounts),
    pool_expiry_days: read("pool_expiry_days", isPoolCounts),
    renew_limit: read(
      "renew_limit",
      (value) => value === null || isCount(value),
    ),
    recurring_remind_days: read("recurring_remind_days", isRemindDays),
    recurring_email_enabled: read(
      "recurring_email_enabled",
      (value) => typeof value === "boolean",
    ),
    recurring_email_to: read(
      "recurring_email_to",
      (value) => typeof value === "string",
    ),
    recurring_email_time: read("recurring_email_time", isTimeOfDay),
    weekly_report_day: read("weekly_report_day", isWeekday),
    due_lead_days: read("due_lead_days", isCount),
  };
}

/** 每个池子一个数（池子上限、过期天数）。 */
function isPoolCounts(value: unknown): boolean {
  return (
    typeof value === "object" &&
    value !== null &&
    POOLS.every((pool) => isCount((value as Record<string, unknown>)[pool]))
  );
}

function isWeekday(value: unknown): boolean {
  return (
    Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 6
  );
}

function isCount(value: unknown): boolean {
  return Number.isInteger(value) && (value as number) >= 0;
}

function isTimeOfDay(value: unknown): boolean {
  if (typeof value !== "string") return false;
  try {
    parseTimeOfDay(value);
    return true;
  } catch {
    return false;
  }
}
