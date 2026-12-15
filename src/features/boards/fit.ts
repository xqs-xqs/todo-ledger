import { gridShape } from "@/features/pools/boardColumns";
import {
  clampSplit,
  SPLIT_RULES,
  type Splits,
} from "@/features/pools/boardSplits";

/**
 * 窗口缩放时保持整板可见。保留原有分隔线的像素偏好，用同一比例把默认宽度和拖动距离
 * 映射到当前板面。上限为其他列留出读标题的空间，避免把最后一列挤到窗口外。
 */
export function fitBoard(
  width: number,
  idea: boolean,
  gridSize: number,
  combo: boolean,
  splits: Splits,
  touch = false,
) {
  const { columns, rows } = gridShape(gridSize);
  const gap = width >= 1500 ? 16 : width >= 1120 ? 12 : 9;
  // 触屏没有悬停，排期按钮会常驻。保留文字宽度，窄屏的两天仍同时可见。
  const dayColumns = !combo
    ? 0
    : width >= (touch ? 1256 : 1140) || columns < 5
      ? 2
      : 1;
  const n = Number(idea) + columns + dayColumns;
  const available = Math.max(1, width - (n - 1) * gap);
  const dayWeight = dayColumns === 1 ? 1.24 : 1.13,
    ideaWeight = 1.14;
  const unit =
    available / (columns + Number(idea) * ideaWeight + dayWeight * dayColumns);
  const centerMin = columns * Math.min(0.86 * unit, 182);
  const dayScale = Math.min(1, (unit * dayWeight) / SPLIT_RULES.combo.default);
  const ideaScale = Math.min(1, (unit * ideaWeight) / SPLIT_RULES.idea.default);
  const ideaMin = idea ? ideaScale * SPLIT_RULES.idea.min : 0;
  const dayRoom = dayColumns
    ? (available - centerMin - ideaMin) / dayScale / dayColumns
    : 0;
  const dayValue = clampSplit("combo", splits.combo, dayRoom);
  const dayWidth = dayColumns * dayScale * dayValue;
  const ideaRoom = (available - dayWidth - centerMin) / ideaScale;
  const ideaValue = clampSplit("idea", splits.idea, ideaRoom);
  const ideaWidth = idea
    ? columns
      ? ideaScale * ideaValue
      : available - dayWidth
    : 0;
  const tracks = [
    idea && (columns ? ideaWidth + "px " + gap + "px" : "minmax(0,1fr)"),
    columns && "minmax(0,1fr)",
    combo && gap + "px " + (dayWidth + (dayColumns - 1) * gap) + "px",
  ]
    .filter(Boolean)
    .join(" ");
  return {
    columns,
    rows,
    gap,
    tracks,
    dayColumns,
    dayScale,
    dayRoom,
    dayValue,
    dayWidth,
    ideaScale,
    ideaRoom,
    ideaValue,
    ideaWidth,
  };
}
