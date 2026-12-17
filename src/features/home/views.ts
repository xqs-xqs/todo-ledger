import type { Appearance } from "@/lib/theme";

/** 组合需要同时展示日期和池子，只在宽屏提供。 */
export const VIEWS = ["schedule", "pools", "combo"] as const;
export type View = (typeof VIEWS)[number];

export const NARROW_VIEWS: readonly View[] = ["schedule", "pools"];

/** 窗口变窄或从旧版手机组合页升级时，从事项池就能点按排期。 */
export function availableView(
  saved: View,
  wide: boolean,
  appearance: Appearance,
): View {
  if (wide || saved !== "combo") return saved;
  return appearance === "original" ? "schedule" : "pools";
}

/** 日程里再分今天列表和本周：宽屏上是周视图（看板），手机上是本周列表。 */
export const SCHEDULE_MODES = ["today", "week"] as const;
export type ScheduleMode = (typeof SCHEDULE_MODES)[number];

export type Screen =
  ScheduleMode | "combo" | "pools" | "weekly" | "review" | "settings";
