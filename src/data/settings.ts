// 读 settings 表：一行一项，value 是 JSON。读到的值不对说明数据坏了，直接抛错，界面显示加载失败。
import type PocketBase from "pocketbase";

import { parseTimeOfDay } from "../domain/dates";
import { POOLS, type Settings } from "../domain/types";

export interface SettingRow {
  key: string;
  value: unknown;
}

export async function fetchSettings(pb: PocketBase): Promise<Settings> {
  const rows = await pb
    .collection("settings")
    .getFullList<SettingRow>({ fields: "key,value" });
  return parseSettings(rows);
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
    pool_limits: read(
      "pool_limits",
      (value) =>
        typeof value === "object" &&
        value !== null &&
        POOLS.every((pool) =>
          isCount((value as Record<string, unknown>)[pool]),
        ),
    ),
  };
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
