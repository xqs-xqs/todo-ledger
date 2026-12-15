/** 三种视图。原版的组合视图限宽屏，其他主题在手机上也提供组合视图。 */
export const VIEWS = ["schedule", "pools", "combo"] as const;
export type View = (typeof VIEWS)[number];

export const NARROW_VIEWS: readonly View[] = ["schedule", "pools"];

/** 日程里再分今天列表和本周：宽屏上是周视图（看板），手机上是本周列表。 */
export const SCHEDULE_MODES = ["today", "week"] as const;
export type ScheduleMode = (typeof SCHEDULE_MODES)[number];

export type Screen =
  ScheduleMode | "combo" | "pools" | "weekly" | "review" | "settings";
