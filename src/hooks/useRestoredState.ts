import { useCallback, useRef, useState, type SetStateAction } from "react";

import { readState, writeState } from "@/lib/devicePrefs";

/**
 * 关掉程序（退出、关机）再打开也还在的界面状态，存在本机：停在哪个页面、展开了什么、写了一半的字。
 * 打开时读上次存的（check 不认就用 fallback），之后每次改就当场存一次。
 * 同一个组件里 key 不要变；要按池子分开存的，每个池子是单独的组件。
 *
 * 在改的那一刻存，不等渲染后的 effect：加完一条时清空草稿、收起添加框是同一次更新，
 * 表单直接卸掉，不再渲染，effect 里的存储就轮不到，本机留着的还是清空前的草稿（连同已经用过的 id）。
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
  // 最新的值：同一次事件里连着改几次时，后一次在前一次的基础上算
  const latest = useRef(value);
  const set = useCallback(
    (change: SetStateAction<T>) => {
      const next =
        typeof change === "function"
          ? (change as (current: T) => T)(latest.current)
          : change;
      latest.current = next;
      writeState(key, next);
      setValue(next);
    },
    [key],
  );
  return [value, set] as const;
}
