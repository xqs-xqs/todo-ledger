// 分界线的位置存在本机（每台设备各记各的），事项池视图和组合视图读同一份，改了一起变。
// 拖着的时候只改内存里的（每动一下都写本机没必要），松手、按键、双击时才存。
import { useSyncExternalStore } from "react";

import { readState, writeState } from "@/lib/devicePrefs";

import {
  DEFAULT_SPLITS,
  normalizeSplits,
  type SplitId,
  type Splits,
} from "./boardSplits";

const KEY = "board-splits";

let current: Splits | undefined;
const listeners = new Set<() => void>();

// 里面的字段由 normalizeSplits 检查
const isObject = (value: unknown): value is object =>
  typeof value === "object" && value !== null;

function read(): Splits {
  // 只在第一次读本机存的，之后用内存里的：useSyncExternalStore 要求没变时拿到的是同一个对象
  current ??= normalizeSplits(readState(KEY, isObject));
  return current;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** 改一条分界线，马上生效；persist 为 false 时只改内存（拖着的时候） */
export function setSplit(id: SplitId, value: number, persist = true): void {
  const splits = read();
  if (splits[id] !== value) {
    current = { ...splits, [id]: value };
    listeners.forEach((listener) => listener());
  }
  if (persist) writeState(KEY, current);
}

/** 双击：回到默认 */
export function resetSplit(id: SplitId): void {
  setSplit(id, DEFAULT_SPLITS[id]);
}

export function useBoardSplits(): Splits {
  return useSyncExternalStore(subscribe, read, read);
}
