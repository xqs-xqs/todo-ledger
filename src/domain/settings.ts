// 设置页（M28）。表单的每一格是一个字段：拖延变色三档各一格，池子上限、过期天数（M32）每池一格。
// - 格子里是文字（输入框里的样子），保存时才换成设置的值；范围不对的给出原因（英文标识，文案在 copy.ts）。
// - 写了一半的修改只记改过的格子，连同开始改时看到的值（base）。保存前重新取一次设置：
//   改过的格子在别处已经变了就拒绝（stale）；别处改的是别的格子（比如另一个池子的上限），
//   合并进去，不会被这次保存盖掉。
// settings 表没有版本号，这是不加迁移的做法。比对和写入不在一个事务里：
// 两台设备在同一瞬间保存同一格，后存的仍会盖掉先存的。只有一个人用，这个窗口可以接受。

import { parseTimeOfDay } from "./dates";
import { parseRemindDays, remindDaysText } from "./recurring";
import { POOLS, type Pool, type Settings } from "./types";

type LevelField = `delay_levels.${0 | 1 | 2}`;
/** 每个池子一个数的设置项 */
type PoolKey = "pool_limits" | "pool_expiry_days";
type PoolField = `${PoolKey}.${Pool}`;
type PlainField =
  | "day_boundary"
  | "review_reminder_time"
  | "daily_limit"
  | "defer_basis"
  | "defer_threshold"
  | "pool_full_list_size"
  | "renew_limit"
  | "recurring_remind_days"
  | "recurring_email_enabled"
  | "recurring_email_to"
  | "recurring_email_time"
  | "weekly_report_day"
  | "due_lead_days";

/** 设置页上的一格。 */
export type SettingField = PlainField | LevelField | PoolField;

const LEVEL_FIELDS: readonly LevelField[] = [
  "delay_levels.0",
  "delay_levels.1",
  "delay_levels.2",
];

const POOL_KEYS: readonly PoolKey[] = ["pool_limits", "pool_expiry_days"];

/** 池子上限那一格。 */
export const poolLimitField = (pool: Pool): PoolField => `pool_limits.${pool}`;

/** 池子过期天数那一格。 */
export const poolExpiryField = (pool: Pool): PoolField =>
  `pool_expiry_days.${pool}`;

/** 全部格子，按设置页上的先后。 */
export const SETTING_FIELDS: readonly SettingField[] = [
  "day_boundary",
  "review_reminder_time",
  "weekly_report_day",
  "daily_limit",
  "defer_basis",
  "defer_threshold",
  ...LEVEL_FIELDS,
  "due_lead_days",
  "pool_full_list_size",
  ...POOLS.map(poolLimitField),
  ...POOLS.map(poolExpiryField),
  "renew_limit",
  "recurring_remind_days",
  "recurring_email_enabled",
  "recurring_email_to",
  "recurring_email_time",
];

/**
 * 数字格子能填的范围。是检查输入用的，不是阈值本身，所以写在这里，不放进 settings 表。
 * 池子上限最多 200：池子里的条目每次全部取回（fetchPoolItems），上限太大会拖慢。
 */
export const SETTING_RANGES = {
  daily_limit: { min: 1, max: 99 },
  defer_threshold: { min: 1, max: 99 },
  delay_levels: { min: 1, max: 365 },
  pool_full_list_size: { min: 1, max: 50 },
  pool_limits: { min: 1, max: 200 },
  pool_expiry_days: { min: 1, max: 365 },
  /** 空着是不限 */
  renew_limit: { min: 1, max: 99 },
  /** 0 是截止当天才进日程、才变色（v0.3） */
  due_lead_days: { min: 0, max: 30 },
} as const;

/**
 * 日界线最晚设到几点。domain 只有“早于日界线算前一天”一种语义，
 * 设到晚上（比如 22:00）会让一整个白天都算前一天。
 */
export const LATEST_DAY_BOUNDARY = "12:00";

/** 邮箱地址大致的样子：有 @，@ 后面有点。只为挡住手误，真能不能收由发信时说了算。 */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** 一格填得不对的原因。 */
export type SettingProblem =
  /** 不是整数，或者不在范围里 */
  | { code: "range"; min: number; max: number }
  /** 不是 HH:MM 的时间 */
  | { code: "time" }
  /** 日界线晚于 LATEST_DAY_BOUNDARY */
  | { code: "late_boundary"; latest: string }
  /** 拖延变色的这一档不比前一档晚 */
  | { code: "level_order" }
  /** 选项里没有这个值（只会出现在存坏了的本机草稿里） */
  | { code: "choice" }
  /** 提前提醒的天数写得不对（v0.2） */
  | { code: "remind_days" }
  /** 不像邮箱地址（v0.2） */
  | { code: "email" };

/** 写了一半的修改：改过的格子，各自开始改时看到的值和现在填的。 */
export type SettingsDraft = Partial<
  Record<SettingField, { base: string; text: string }>
>;

/** 要写回 settings 表的一项。 */
export interface SettingChange {
  key: keyof Settings;
  value: Settings[keyof Settings];
}

export type SettingsSave =
  | { ok: true; changes: SettingChange[] }
  /** 改过的这几格在别处已经变了 */
  | { ok: false; reason: "stale"; fields: SettingField[] }
  /** 有格子填得不对（见 settingProblems） */
  | { ok: false; reason: "invalid" };

/** 一格现在的值，写成输入框里的样子。续期上限不限（null）是空的，提前提醒写成“3, 1”。 */
export function fieldText(settings: Settings, field: SettingField): string {
  const value = readField(settings, field);
  if (value === null) return "";
  if (Array.isArray(value)) return remindDaysText(value);
  return String(value);
}

/** 格子里显示什么：改过的显示填的，没改的显示现在的设置（别处改了也跟着变）。 */
export function draftText(
  draft: SettingsDraft,
  current: Settings,
  field: SettingField,
): string {
  return draft[field]?.text ?? fieldText(current, field);
}

/** 改了一格。改回开始改之前的样子，就不算改过。 */
export function editSetting(
  draft: SettingsDraft,
  current: Settings,
  field: SettingField,
  text: string,
): SettingsDraft {
  const base = draft[field]?.base ?? fieldText(current, field);
  const next = withoutFields(draft, [field]);
  if (text !== base) next[field] = { base, text };
  return next;
}

/** 改过的格子。 */
export function draftFields(draft: SettingsDraft): SettingField[] {
  return SETTING_FIELDS.filter((field) => draft[field] !== undefined);
}

/** 去掉几格的修改（它们回到现在的设置）。 */
export function withoutFields(
  draft: SettingsDraft,
  fields: readonly SettingField[],
): SettingsDraft {
  const next = { ...draft };
  for (const field of fields) delete next[field];
  return next;
}

/** 每一格填得对不对（没改的格子也查：在后台改出范围的，设置页上也要看得出来）。 */
export function settingProblems(
  draft: SettingsDraft,
  current: Settings,
): Partial<Record<SettingField, SettingProblem>> {
  const problems: Partial<Record<SettingField, SettingProblem>> = {};
  const values = new Map<SettingField, FieldValue>();
  for (const field of SETTING_FIELDS) {
    const parsed = parseField(field, draftText(draft, current, field));
    if ("problem" in parsed) problems[field] = parsed.problem;
    else values.set(field, parsed.value);
  }
  // 黄、橙、红一档比一档晚：比前一档早或一样的那一格标出来
  LEVEL_FIELDS.forEach((field, index) => {
    const previous = LEVEL_FIELDS[index - 1];
    if (previous === undefined) return;
    const earlier = values.get(previous);
    const later = values.get(field);
    if (
      typeof earlier === "number" &&
      typeof later === "number" &&
      later <= earlier
    ) {
      problems[field] = { code: "level_order" };
    }
  });
  return problems;
}

/**
 * 保存：latest 是保存前刚取到的设置。改过的格子在别处变了就拒绝；
 * 否则把改过的格子放到 latest 上，返回值变了的几项（池子上限、拖延变色整项写回，别的格子用 latest 的）。
 */
export function saveSettings(
  draft: SettingsDraft,
  latest: Settings,
): SettingsSave {
  const fields = draftFields(draft);
  const stale = fields.filter(
    (field) => fieldText(latest, field) !== draft[field]?.base,
  );
  if (stale.length > 0) return { ok: false, reason: "stale", fields: stale };
  if (Object.keys(settingProblems(draft, latest)).length > 0) {
    return { ok: false, reason: "invalid" };
  }

  let next = latest;
  for (const field of fields) {
    const parsed = parseField(field, draft[field]?.text ?? "");
    if ("value" in parsed) next = writeField(next, field, parsed.value);
  }
  const keys = [...new Set(SETTING_FIELDS.map(keyOf))];
  return {
    ok: true,
    changes: keys
      .filter((key) => !sameValue(next[key], latest[key]))
      .map((key) => ({ key, value: next[key] })),
  };
}

/** 本机存的草稿认不认（关掉再打开时读回来，可能是旧版本存的或坏的）。 */
export function isSettingsDraft(value: unknown): value is SettingsDraft {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  return Object.entries(value).every(
    ([field, entry]: [string, unknown]) =>
      SETTING_FIELDS.includes(field as SettingField) &&
      typeof entry === "object" &&
      entry !== null &&
      typeof (entry as Record<string, unknown>).base === "string" &&
      typeof (entry as Record<string, unknown>).text === "string",
  );
}

function keyOf(field: SettingField): keyof Settings {
  return field.split(".")[0] as keyof Settings;
}

function levelIndex(field: SettingField): 0 | 1 | 2 | null {
  const index = LEVEL_FIELDS.indexOf(field as LevelField);
  return index === -1 ? null : (index as 0 | 1 | 2);
}

type FieldValue = string | number | boolean | number[] | null;

/** 每个池子一格的设置：哪一项、哪个池子。 */
function poolOf(field: SettingField): { key: PoolKey; pool: Pool } | null {
  const [key, pool] = field.split(".");
  return POOL_KEYS.includes(key as PoolKey) && isPoolName(pool)
    ? { key: key as PoolKey, pool }
    : null;
}

function isPoolName(value: string | undefined): value is Pool {
  return POOLS.some((pool) => pool === value);
}

function readField(settings: Settings, field: SettingField): FieldValue {
  const level = levelIndex(field);
  if (level !== null) return settings.delay_levels[level];
  const pooled = poolOf(field);
  if (pooled !== null) return settings[pooled.key][pooled.pool];
  return settings[field as PlainField];
}

function writeField(
  settings: Settings,
  field: SettingField,
  value: FieldValue,
): Settings {
  const level = levelIndex(field);
  if (level !== null) {
    const levels = [...settings.delay_levels] as [number, number, number];
    levels[level] = value as number;
    return { ...settings, delay_levels: levels };
  }
  const pooled = poolOf(field);
  if (pooled !== null) {
    const { key, pool } = pooled;
    return { ...settings, [key]: { ...settings[key], [pool]: value } };
  }
  return { ...settings, [field]: value };
}

function parseField(
  field: SettingField,
  text: string,
): { value: FieldValue } | { problem: SettingProblem } {
  if (field === "recurring_email_enabled") {
    return text === "true" || text === "false"
      ? { value: text === "true" }
      : { problem: { code: "choice" } };
  }
  if (field === "recurring_email_to") {
    const address = text.trim();
    return address === "" || EMAIL_PATTERN.test(address)
      ? { value: address }
      : { problem: { code: "email" } };
  }
  if (
    field === "day_boundary" ||
    field === "review_reminder_time" ||
    field === "recurring_email_time"
  ) {
    if (!isTimeOfDay(text)) return { problem: { code: "time" } };
    if (
      field === "day_boundary" &&
      parseTimeOfDay(text) > parseTimeOfDay(LATEST_DAY_BOUNDARY)
    ) {
      return {
        problem: { code: "late_boundary", latest: LATEST_DAY_BOUNDARY },
      };
    }
    return { value: text };
  }
  if (field === "recurring_remind_days") {
    const days = parseRemindDays(text);
    return days === null
      ? { problem: { code: "remind_days" } }
      : { value: days };
  }
  if (field === "weekly_report_day") {
    return /^[0-6]$/.test(text)
      ? { value: Number(text) }
      : { problem: { code: "choice" } };
  }
  if (field === "defer_basis") {
    return text === "delay_days" || text === "defer_streak"
      ? { value: text }
      : { problem: { code: "choice" } };
  }
  const range = SETTING_RANGES[keyOf(field) as keyof typeof SETTING_RANGES];
  const trimmed = text.trim();
  if (field === "renew_limit" && trimmed === "") return { value: null };
  const number = Number(trimmed);
  if (!/^\d+$/.test(trimmed) || number < range.min || number > range.max) {
    return { problem: { code: "range", ...range } };
  }
  return { value: number };
}

function isTimeOfDay(text: string): boolean {
  try {
    parseTimeOfDay(text);
    return true;
  } catch {
    return false;
  }
}

/** 设置的值是数字、文字、数组或对象（池子上限），按内容比。 */
function sameValue(a: unknown, b: unknown): boolean {
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) {
    return a === b;
  }
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].every((key) =>
    sameValue(
      (a as Record<string, unknown>)[key],
      (b as Record<string, unknown>)[key],
    ),
  );
}
