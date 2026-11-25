// 宽屏事项池看板的列：哪些隐藏、右边格子里按什么顺序排（v0.2 M43）。每台设备各自记，存在本机。
// 这里是纯函数，存取和通知在 useBoardColumns.ts。
// 灵感在最左边占满一整列（记事本，布局和别的列不一样），只能隐藏，不参与排序；
// 其余九个池子和周期事项排进右边的格子，顺序可以调。

import { POOLS, type Pool } from "@/domain/types";

export type BoardColumnId = Pool | "recurring";
/** 右边格子里的列（灵感以外的） */
export type GridColumnId = Exclude<BoardColumnId, "idea">;

/** 格子里默认的顺序：池子按 POOLS，周期事项在最后 */
export const DEFAULT_GRID_ORDER: readonly GridColumnId[] = [
  ...POOLS.filter((pool): pool is Exclude<Pool, "idea"> => pool !== "idea"),
  "recurring",
];

const ALL_COLUMNS: readonly BoardColumnId[] = ["idea", ...DEFAULT_GRID_ORDER];

export interface ColumnLayout {
  /** 右边格子里所有列的顺序（含隐藏的），不含灵感 */
  order: readonly GridColumnId[];
  /** 隐藏的列，可以含灵感 */
  hidden: readonly BoardColumnId[];
}

export const DEFAULT_LAYOUT: ColumnLayout = {
  order: DEFAULT_GRID_ORDER,
  hidden: [],
};

const isGridColumn = (value: unknown): value is GridColumnId =>
  DEFAULT_GRID_ORDER.some((id) => id === value);
const isColumn = (value: unknown): value is BoardColumnId =>
  ALL_COLUMNS.some((id) => id === value);

/**
 * 把本机存的值整理成能用的：不认识的列去掉、重复的只留第一个，存的时候还没有的列（以后新加的）接在最后。
 * 存的不是这个形状（没存过、格式改过、坏了）就用默认。全都隐藏了等于没隐藏（界面不让这样，防坏数据）。
 */
export function normalizeLayout(value: unknown): ColumnLayout {
  if (typeof value !== "object" || value === null) return DEFAULT_LAYOUT;
  const { order, hidden } = value as Record<string, unknown>;
  if (!Array.isArray(order) || !Array.isArray(hidden)) return DEFAULT_LAYOUT;
  const known = unique(order.filter(isGridColumn));
  const fullOrder = [
    ...known,
    ...DEFAULT_GRID_ORDER.filter((id) => !known.includes(id)),
  ];
  const hiddenColumns = unique(hidden.filter(isColumn));
  return {
    order: fullOrder,
    hidden: hiddenColumns.length >= ALL_COLUMNS.length ? [] : hiddenColumns,
  };
}

function unique<T>(values: readonly T[]): T[] {
  return values.filter((value, index) => values.indexOf(value) === index);
}

export const isHidden = (layout: ColumnLayout, id: BoardColumnId) =>
  layout.hidden.includes(id);

/** 这一列能不能隐藏：至少留一列，不然看板是空的 */
export function canHide(layout: ColumnLayout, id: BoardColumnId): boolean {
  return !isHidden(layout, id) && layout.hidden.length < ALL_COLUMNS.length - 1;
}

/** 显示 / 隐藏一列；要隐藏最后一列时不变 */
export function toggleColumn(
  layout: ColumnLayout,
  id: BoardColumnId,
): ColumnLayout {
  if (isHidden(layout, id)) {
    return { ...layout, hidden: layout.hidden.filter((other) => other !== id) };
  }
  if (!canHide(layout, id)) return layout;
  return { ...layout, hidden: [...layout.hidden, id] };
}

/**
 * 格子里的一列往前（-1）或往后（1）挪一格，和旁边那列换位置；已经在头上、尾上时不变。
 * 隐藏的列也在顺序里，挪的时候不跳过它们：弹窗里隐藏的列照样列着，挪一下就看得到它动了一格。
 */
export function moveColumn(
  layout: ColumnLayout,
  id: GridColumnId,
  delta: -1 | 1,
): ColumnLayout {
  const from = layout.order.indexOf(id);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= layout.order.length) return layout;
  const order = layout.order.filter((other) => other !== id);
  order.splice(to, 0, id);
  return { ...layout, order };
}

export function isDefaultLayout(layout: ColumnLayout): boolean {
  return (
    layout.hidden.length === 0 &&
    layout.order.every((id, index) => id === DEFAULT_GRID_ORDER[index])
  );
}

/** 格子里显示的列，按顺序 */
export function visibleGrid(layout: ColumnLayout): GridColumnId[] {
  return layout.order.filter((id) => !isHidden(layout, id));
}

/** 缩略图上的池子：和看板一样的顺序，隐藏的不画；周期事项没有名额，本来就不画 */
export function overviewPools(layout: ColumnLayout): Pool[] {
  const grid = visibleGrid(layout).filter(
    (id): id is Exclude<Pool, "idea"> => id !== "recurring",
  );
  return isHidden(layout, "idea") ? grid : ["idea", ...grid];
}

/**
 * 格子排几行几列：五列以内排一行（每格占满整个高度），多了排两行，上面一行多的那个。
 * 默认的十列正好是两行各五个，和原来一样。
 */
export function gridShape(count: number): { columns: number; rows: number } {
  if (count <= 5) return { columns: count, rows: 1 };
  return { columns: Math.ceil(count / 2), rows: 2 };
}
