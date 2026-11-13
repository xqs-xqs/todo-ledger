/** 三种视图。组合视图只在宽屏上有：手机上没有拖拽，用“安排到”代替。 */
export const VIEWS = ["schedule", "pools", "combo"] as const;
export type View = (typeof VIEWS)[number];

export const NARROW_VIEWS: readonly View[] = ["schedule", "pools"];

/** 宽屏的日程里再分今天列表和周视图（手机上的本周列表在 S2）。 */
export const SCHEDULE_MODES = ["today", "week"] as const;
export type ScheduleMode = (typeof SCHEDULE_MODES)[number];
