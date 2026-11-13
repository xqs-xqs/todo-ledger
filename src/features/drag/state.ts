// 拖拽时各列、各卡片要知道的状态，由 BoardDnd 提供。
import { createContext } from "react";

import type { Dragged, ListRef } from "./lists";

/** 拖到某一列上方时：能放（ok），或者那天已经满了（full），放下会被拦下。 */
export type DropVerdict = "ok" | "full";

export interface DragState {
  /** 正在拖的那条 */
  dragged: Dragged | null;
  /** 上一次放下还在提交：这期间不能再拖 */
  busy: boolean;
  /** 放下后还在提交的那条：原地变淡，等服务器确认后才换到新的列 */
  pendingId: string | null;
  /** 同一列里拖完、还在提交的新顺序（key 是 listKey），提交期间按它显示 */
  pendingOrder: { key: string; ids: readonly string[] } | null;
  /** 拖到 to 上方时怎么显示；null 是这一列不接（比如原来那一列） */
  verdict: (dragged: Dragged, to: ListRef) => DropVerdict | null;
}

export const DragStateContext = createContext<DragState>({
  dragged: null,
  busy: false,
  pendingId: null,
  pendingOrder: null,
  verdict: () => null,
});
