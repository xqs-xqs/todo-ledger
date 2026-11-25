// 看板列的设置存在本机（每台设备各记各的），看板、缩略图、调整列的弹窗都读这一份，改了一起变。
import { useSyncExternalStore } from "react";

import { readState, writeState } from "@/lib/devicePrefs";

import { normalizeLayout, type ColumnLayout } from "./boardColumns";

const KEY = "board-columns";

let current: ColumnLayout | undefined;
const listeners = new Set<() => void>();

// 里面的字段由 normalizeLayout 检查
const isObject = (value: unknown): value is object =>
  typeof value === "object" && value !== null;

function read(): ColumnLayout {
  // 只在第一次读本机存的，之后用内存里的：useSyncExternalStore 要求没变时拿到的是同一个对象
  current ??= normalizeLayout(readState(KEY, isObject));
  return current;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** 存下来，马上生效 */
export function setBoardColumns(layout: ColumnLayout): void {
  current = layout;
  writeState(KEY, layout);
  listeners.forEach((listener) => listener());
}

export function useBoardColumns(): ColumnLayout {
  return useSyncExternalStore(subscribe, read, read);
}
