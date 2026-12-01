// 长内容折叠（v0.4 1.2）：展开了哪几条，每台设备各自记住，关掉再打开还是展开的。
// 存成一个 id 数组（todo-ledger:expanded），只留最近展开的几百条：展开过、后来删掉或处理掉的条目不清的话越攒越多。
// 收起就从里面拿掉，所以没展开过和收起了是同一回事。
import { readState, writeState } from "./devicePrefs";

const KEY = "expanded";
export const EXPANDED_LIMIT = 200;

const isIds = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((id) => typeof id === "string");

export function readExpanded(): readonly string[] {
  return readState(KEY, isIds) ?? [];
}

/** 展开的挪到最后（最近的），超出上限时从最早展开的开始删；收起的拿掉。 */
export function writeExpanded(id: string, expanded: boolean): void {
  const ids = readExpanded().filter((other) => other !== id);
  if (expanded) ids.push(id);
  writeState(KEY, ids.slice(Math.max(0, ids.length - EXPANDED_LIMIT)));
}
