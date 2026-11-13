/** 三种视图。组合视图只在宽屏上有：手机上没有拖拽，用“安排到”代替。 */
export const VIEWS = ["schedule", "pools", "combo"] as const;
export type View = (typeof VIEWS)[number];

export const NARROW_VIEWS: readonly View[] = ["schedule", "pools"];
