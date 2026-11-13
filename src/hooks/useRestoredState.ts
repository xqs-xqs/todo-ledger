import { useEffect, useState } from "react";

import { readState, writeState } from "@/lib/devicePrefs";

/**
 * 关掉程序（退出、关机）再打开也还在的界面状态，存在本机：停在哪个页面、展开了什么、写了一半的字。
 * 打开时读上次存的（check 不认就用 fallback），之后每次变了就存一次。
 * 同一个组件里 key 不要变；要按池子分开存的，每个池子是单独的组件。
 */
export function useRestoredState<T>(
  key: string,
  fallback: T | (() => T),
  check: (value: unknown) => value is T,
) {
  const [value, setValue] = useState<T>(
    () =>
      readState(key, check) ??
      (typeof fallback === "function" ? (fallback as () => T)() : fallback),
  );
  useEffect(() => writeState(key, value), [key, value]);
  return [value, setValue] as const;
}
