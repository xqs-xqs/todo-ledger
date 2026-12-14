import { useSyncExternalStore } from "react";

import {
  currentAppearance,
  type Appearance,
  readTheme,
  subscribeTheme,
  type Theme,
} from "@/lib/theme";

/** 这台设备的日夜模式（跟随系统、浅色、深色），在设置页换了马上跟着变。 */
export function useTheme(): Theme {
  return useSyncExternalStore(subscribeTheme, readTheme, () => "system");
}

export function useAppearance(): Appearance {
  return useSyncExternalStore(
    subscribeTheme,
    currentAppearance,
    () => "original",
  );
}
