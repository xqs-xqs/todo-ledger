// 宽屏上能拖的分界线（v0.3 M51）：组合视图左右两边、看板里灵感那一列、看板上下两排。
// 每台设备各自记，存在本机；事项池视图和组合视图左边是同一个看板，灵感宽度和上下比例共用一份。
// 这里是纯函数，存取和通知在 useBoardSplits.ts，拖动和按键在 BoardSplitter.tsx。

export type SplitId = "combo" | "idea" | "rows";

interface SplitRule {
  default: number;
  min: number;
  max: number;
}

/**
 * - combo：组合视图右边今天、明天每一列的宽度（像素），两列一样宽。默认 288（原来的 `w-72`）。
 * - idea：看板里灵感那一列的宽度（像素）。最窄和格子一样是 208；最宽 640，再宽一行字太长不好读。
 * - rows：看板两排时上面一排占的比例。两头各留 20%，那一排还看得到一两张卡片。
 */
export const SPLIT_RULES: Record<SplitId, SplitRule> = {
  combo: { default: 288, min: 208, max: 480 },
  idea: { default: 288, min: 208, max: 640 },
  rows: { default: 0.5, min: 0.2, max: 0.8 },
};

export type Splits = Record<SplitId, number>;

export const DEFAULT_SPLITS: Splits = {
  combo: SPLIT_RULES.combo.default,
  idea: SPLIT_RULES.idea.default,
  rows: SPLIT_RULES.rows.default,
};

const SPLIT_IDS = Object.keys(SPLIT_RULES) as SplitId[];

/** 分界线本身占的宽（高）：组合视图的那条宽一点，中间画一道线，和原来的间距差不多 */
export const SPLITTER_SIZE = { combo: 24, idea: 12, rows: 12 } as const;
/** 组合视图右边两列之间的空 */
export const COMBO_DAY_GAP = 12;
/** 组合视图左边的看板至少留这么宽（灵感默认那么宽），再窄看板就只剩一条缝 */
export const COMBO_BOARD_MIN = 288;

/** 方向键按一下，分界线挪多少像素 */
export const KEY_STEP = 24;

/**
 * 把本机存的值整理成能用的：每一项是有限的数就收进上下限，不是（没存过、坏了、以后新加的）就用默认。
 */
export function normalizeSplits(value: unknown): Splits {
  const stored =
    typeof value === "object" && value !== null
      ? (value as Record<string, unknown>)
      : {};
  const splits = { ...DEFAULT_SPLITS };
  for (const id of SPLIT_IDS) {
    const raw = stored[id];
    if (typeof raw === "number" && Number.isFinite(raw)) {
      splits[id] = clampSplit(id, raw);
    }
  }
  return splits;
}

/**
 * 收进上下限。room 是眼下放得下的最大值（组合视图右边不能把左边的看板挤没），比上限小时按它；
 * 比下限还小时还是下限：宽屏最窄 768 时两边的下限加起来放得下，不会真的挤出去。
 */
export function clampSplit(id: SplitId, value: number, room?: number): number {
  const { min, max } = SPLIT_RULES[id];
  const upper = room === undefined ? max : Math.max(min, Math.min(max, room));
  return Math.min(upper, Math.max(min, value));
}

/** 组合视图的容器有多宽时，右边每列最宽能到多少（左边的看板至少留 COMBO_BOARD_MIN） */
export function comboRoom(containerWidth: number): number {
  return Math.floor(
    (containerWidth - COMBO_BOARD_MIN - SPLITTER_SIZE.combo - COMBO_DAY_GAP) /
      2,
  );
}

/**
 * 分界线从 start 那个值挪了 delta 像素（往右、往下为正）之后的值，还没收进上下限。
 * - combo：分界线往左，右边两列一起变宽，每列分一半，分界线才跟得上鼠标。
 * - idea：分界线往右，灵感变宽。
 * - rows：分界线往下，上面一排变高；size 是两排加起来的高度（不含分界线），按它换成比例。
 */
export function moveSplit(
  id: SplitId,
  start: number,
  delta: number,
  size: number,
): number {
  switch (id) {
    case "combo":
      return start - delta / 2;
    case "idea":
      return start + delta;
    case "rows":
      return size > 0 ? start + delta / size : start;
  }
}

/**
 * 键盘调：选中分界线后，方向键把分界线往那个方向挪 KEY_STEP 像素；Home、End 到最小、最大值。
 * 左右分的（combo、idea）认左右键，上下分的（rows）认上下键，别的键返回 null（不处理，照常 Tab 走）。
 */
export function keySplit(
  id: SplitId,
  value: number,
  key: string,
  size: number,
  room?: number,
): number | null {
  if (key === "Home") return clampSplit(id, SPLIT_RULES[id].min, room);
  if (key === "End") return clampSplit(id, SPLIT_RULES[id].max, room);
  const keys =
    id === "rows" ? ["ArrowUp", "ArrowDown"] : ["ArrowLeft", "ArrowRight"];
  const direction = keys.indexOf(key);
  if (direction < 0) return null;
  const delta = direction === 0 ? -KEY_STEP : KEY_STEP;
  return clampSplit(id, moveSplit(id, value, delta, size), room);
}
