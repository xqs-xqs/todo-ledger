// 滚动位置，关掉程序再打开时滚回去。都放在一个 JSON 对象里（todo-ledger:scroll），只留最近写过的几十个：
// 周视图每一天一列，键里带日期，每天都会多出几个，不清的话越攒越多。
import { readState, writeState } from "./devicePrefs";

export interface ScrollPosition {
  left: number;
  top: number;
}

type Memory = Record<string, ScrollPosition>;

const KEY = "scroll";
export const SCROLL_MEMORY_LIMIT = 60;

export function readScroll(key: string): ScrollPosition | undefined {
  return readState(KEY, isMemory)?.[key];
}

/** 记下一个位置；写过的挪到最后，超出上限时从最早写的开始删。 */
export function writeScroll(key: string, position: ScrollPosition): void {
  const memory: Memory = { ...readState(KEY, isMemory) };
  delete memory[key];
  memory[key] = position;
  const keys = Object.keys(memory);
  for (const old of keys.slice(0, keys.length - SCROLL_MEMORY_LIMIT)) {
    delete memory[old];
  }
  writeState(KEY, memory);
}

function isMemory(value: unknown): value is Memory {
  return (
    typeof value === "object" &&
    value !== null &&
    Object.values(value).every(
      (position: unknown) =>
        typeof position === "object" &&
        position !== null &&
        typeof (position as ScrollPosition).left === "number" &&
        typeof (position as ScrollPosition).top === "number",
    )
  );
}
