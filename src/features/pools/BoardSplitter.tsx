import { useRef, type CSSProperties, type PointerEvent } from "react";

import { copy } from "@/copy";
import { cn } from "@/lib/utils";

import {
  clampSplit,
  keySplit,
  moveSplit,
  SPLIT_RULES,
  type SplitId,
} from "./boardSplits";
import { resetSplit, setSplit } from "./useBoardSplits";

interface Props {
  id: SplitId;
  /** 现在的值（已经收进上下限和放得下的范围） */
  value: number;
  /** 眼下放得下的最大值（组合视图右边），没有就按上限 */
  room?: number;
  /** 上下两排加起来的高度（不含分界线），拖动、按键时才量，换算比例用 */
  measure?: () => number;
  /** 一直画出那道线（组合视图原来就有一道竖线）；不画的平时看不见，鼠标移上去、选中、拖着时才出现 */
  line?: boolean;
  /** 全览看板把原有像素偏好映射到自适应列宽，指针仍跟随屏幕上的分隔线。 */
  scale?: number;
  movement?: number;
  className?: string;
  style?: CSSProperties;
}

interface Drag {
  pointer: number;
  start: number;
  size: number;
  value: number;
}

/**
 * 宽屏上能拖的分界线（v0.3 M51）：鼠标按住拖动调宽窄，双击回到默认；
 * Tab 选中后方向键挪一步，Home、End 到最小、最大。拖着时只改内存，松手才存进本机。
 * 屏幕阅读器读成“分隔线”（separator），带现在的值。
 */
export function BoardSplitter({
  id,
  value,
  room,
  measure,
  line = false,
  scale = 1,
  movement = scale,
  className,
  style,
}: Props) {
  const drag = useRef<Drag | null>(null);
  const rows = id === "rows";
  const position = (event: PointerEvent) =>
    rows ? event.clientY : event.clientX;

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    // 不让按下去开始选字
    event.preventDefault();
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      pointer: position(event),
      start: value,
      size: measure?.() ?? 0,
      value,
    };
    // 拖得快时鼠标会离开分界线，光标和不选字放在整页上
    document.body.style.cursor = rows ? "row-resize" : "col-resize";
    document.body.style.userSelect = "none";
  };

  const onPointerMove = (event: PointerEvent) => {
    const current = drag.current;
    if (!current) return;
    const moved = moveSplit(
      id,
      current.start,
      (position(event) - current.pointer) / movement,
      current.size,
    );
    current.value = clampSplit(id, moved, room);
    setSplit(id, current.value, false);
  };

  const end = () => {
    const current = drag.current;
    if (!current) return;
    drag.current = null;
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
    // 只是点了一下、没挪时不存：双击的两下都是这样，免得先存一个没变的值
    if (current.value !== current.start) setSplit(id, current.value);
  };

  const { min, max } = SPLIT_RULES[id];
  const upper = clampSplit(id, max, room);
  const aria = rows
    ? {
        now: Math.round(value * 100),
        min: Math.round(min * 100),
        max: Math.round(upper * 100),
        text: copy.board.splitters.percent(Math.round(value * 100)),
      }
    : {
        now: Math.round(value * scale),
        min: Math.round(min * scale),
        max: Math.round(upper * scale),
        text: copy.board.splitters.pixels(Math.round(value * scale)),
      };

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation={rows ? "horizontal" : "vertical"}
      aria-label={copy.board.splitters.names[id]}
      aria-valuenow={aria.now}
      aria-valuemin={aria.min}
      aria-valuemax={aria.max}
      aria-valuetext={aria.text}
      title={copy.board.splitters.hint}
      data-split={id}
      className={cn(
        "group relative shrink-0 touch-none outline-none",
        rows ? "cursor-row-resize" : "cursor-col-resize",
        className,
      )}
      style={style}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onDoubleClick={() => resetSplit(id)}
      onKeyDown={(event) => {
        const next = keySplit(id, value, event.key, measure?.() ?? 0, room);
        if (next === null) return;
        event.preventDefault();
        setSplit(id, next);
      }}
    >
      {/* 中间那道线：鼠标移上去、选中、拖着时变成强调色、粗一点 */}
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute rounded-full transition-colors",
          rows
            ? "inset-x-0 top-1/2 h-px -translate-y-1/2 group-hover:h-0.5 group-focus-visible:h-0.5 group-active:h-0.5"
            : "inset-y-0 left-1/2 w-px -translate-x-1/2 group-hover:w-0.5 group-focus-visible:w-0.5 group-active:w-0.5",
          line ? "bg-border" : "bg-transparent",
          "group-hover:bg-primary group-focus-visible:bg-primary group-active:bg-primary",
        )}
      />
    </div>
  );
}
