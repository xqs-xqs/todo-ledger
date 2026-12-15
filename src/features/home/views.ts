/** 三种视图。组合视图只在宽屏上有：手机上不能拖进日程，用“安排到”代替。 */
export const VIEWS = ["schedule", "pools", "combo"] as const;
export type View = (typeof VIEWS)[number];

export const NARROW_VIEWS: readonly View[] = ["schedule", "pools"];

/** 日程里再分今天列表和本周：宽屏上是周视图（看板），手机上是本周列表。 */
export const SCHEDULE_MODES = ["today", "week"] as const;
export type ScheduleMode = (typeof SCHEDULE_MODES)[number];

export type Screen =
  ScheduleMode | "combo" | "pools" | "weekly" | "review" | "settings";
