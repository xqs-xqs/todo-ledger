import { useState } from "react";

import { readPref, writePref } from "@/lib/devicePrefs";

/** 按设备记住的一个选项：打开时读本机存的，改了就存回去。 */
export function useDevicePref<T extends string>(
  key: string,
  allowed: readonly T[],
  fallback: T,
): [T, (value: T) => void] {
  const [value, setValue] = useState(() => readPref(key, allowed, fallback));
  const update = (next: T) => {
    setValue(next);
    writePref(key, next);
  };
  return [value, update];
}
