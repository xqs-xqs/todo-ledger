// 每台设备各自的偏好和界面状态（上次用的视图、滚到哪、写了一半的字），存在本机的 localStorage，不进服务器。
// 关掉程序（退出、关机）再打开，靠它回到关之前的样子。
// 没存过、存的值不认识（以后改了名字或格式）、浏览器不让读写（无痕模式）时，都用默认值，不报错。

// 用相对路径：vite.config.ts 经 theme.ts 也会加载这个文件，那时 "@/" 还解析不了
import { isValidDate, type DateString } from "../domain/dates";

export const PREF_PREFIX = "todo-ledger:";

export function readPref<T extends string>(
  key: string,
  allowed: readonly T[],
  fallback: T,
): T {
  try {
    const stored = localStorage.getItem(PREF_PREFIX + key);
    return allowed.find((option) => option === stored) ?? fallback;
  } catch {
    return fallback;
  }
}

export function writePref(key: string, value: string): void {
  try {
    localStorage.setItem(PREF_PREFIX + key, value);
  } catch {
    // 存不上就只在这次打开时有效
  }
}

/** 存成 JSON 的界面状态。check 不认的值当没存过。 */
export function readState<T>(
  key: string,
  check: (value: unknown) => value is T,
): T | undefined {
  try {
    const stored = localStorage.getItem(PREF_PREFIX + key);
    if (stored === null) return undefined;
    const value: unknown = JSON.parse(stored);
    return check(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

export function writeState(key: string, value: unknown): void {
  writePref(key, JSON.stringify(value));
}

export const isBoolean = (value: unknown): value is boolean =>
  typeof value === "boolean";

/** 是一个日期（YYYY-MM-DD），或者 null。 */
export const isDayOrNull = (value: unknown): value is DateString | null =>
  value === null || (typeof value === "string" && isValidDate(value));

/** 是一个对象，并且 keys 里的每个字段都是文字。 */
export function hasStrings<K extends string>(
  value: unknown,
  keys: readonly K[],
): value is Record<K, string> {
  return (
    typeof value === "object" &&
    value !== null &&
    keys.every(
      (key) => typeof (value as Record<string, unknown>)[key] === "string",
    )
  );
}
