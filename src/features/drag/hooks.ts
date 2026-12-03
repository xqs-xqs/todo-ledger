// 卡片能拖、列能接：包一层 dnd-kit 的 useSortable、useDroppable，只能在 BoardDnd 里面用。
import {
  useDraggable,
  useDroppable,
  type DraggableSyntheticListeners,
} from "@dnd-kit/core";
import { useSortable } from "@dnd-kit/sortable";
import { useContext, type CSSProperties, type SyntheticEvent } from "react";

import type { Item, Recurring } from "@/domain/types";

import { listKey, type Dragged, type ListRef } from "./lists";
import { DragStateContext, type DropVerdict } from "./state";

/**
 * 卡片拿到这些就能拖：ref、按下事件、style 和 className 放在卡片最外层，dimmed 时卡片变淡。
 * style 是同一列里拖动时，别的卡片让出位置的位移和动画。
 */
export interface DragHandle {
  ref: (node: HTMLElement | null) => void;
  listeners: DraggableSyntheticListeners;
  style: CSSProperties;
  className: string;
  dimmed: boolean;
}

/**
 * 能拖的卡片：鼠标移上去是抓手。触屏上长按开始拖（见 BoardDnd），所以长按时不能先被系统接走：
 * 不选字（iPhone 长按会选中文字、弹放大镜），不弹链接预览和菜单（-webkit-touch-callout）。
 * 只在触屏上这样做，电脑上卡片里的字照样能用鼠标选。touch-manipulation 让手指照常上下滑动页面。
 */
const DRAGGABLE =
  "cursor-grab touch-manipulation pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none]";

/** 卡片能拖到别的列，也能在自己这一列里排顺序（外面要包一层 SortableList）。 */
export function useDraggableCard(item: Item, from: ListRef): DragHandle {
  const { busy, pendingId } = useContext(DragStateContext);
  const data: Dragged = { item, from };
  const { setNodeRef, listeners, isDragging, transform, transition } =
    useSortable({ id: item.id, data, disabled: busy });
  return {
    ref: setNodeRef,
    listeners: insideOnly(listeners),
    style: {
      transform: transform
        ? `translate3d(${transform.x}px, ${transform.y}px, 0)`
        : undefined,
      transition,
    },
    className: DRAGGABLE,
    dimmed: isDragging || pendingId === item.id,
  };
}

/**
 * 能拖的周期事项（v0.5 1.7，组合视图里拖进今天、明天提前安排这一期）。
 * 只能拖进某一天：它按到期日排，不在能排顺序的列表里，所以用 useDraggable 不用 useSortable，原地不动、不让位。
 */
export function useDraggableRecurring(recurring: Recurring): DragHandle {
  const { busy, pendingId } = useContext(DragStateContext);
  const data: Dragged = { recurring, from: { kind: "recurring" } };
  const { setNodeRef, listeners, isDragging } = useDraggable({
    id: `recurring:${recurring.id}`,
    data,
    disabled: busy,
  });
  return {
    ref: setNodeRef,
    listeners: insideOnly(listeners),
    style: {},
    className: DRAGGABLE,
    dimmed: isDragging || pendingId === recurring.id,
  };
}

/**
 * 卡片里打开的对话框渲染在页面最外层，但在 React 的组件树上还在卡片里面，
 * 对话框里的按下事件会沿着组件树传到卡片上：在对话框里拖着选字，后面的卡片就被拖走了。
 * 所以只认 DOM 上真的在卡片里面的按下（鼠标按下、手指按下都是）。
 */
function insideOnly(
  listeners: DraggableSyntheticListeners,
): DraggableSyntheticListeners {
  if (!listeners) return listeners;
  return Object.fromEntries(
    Object.entries(listeners).map(([name, handler]) => [
      name,
      (event: SyntheticEvent<HTMLElement>) => {
        if (event.currentTarget.contains(event.target as Node)) {
          (handler as (event: SyntheticEvent<HTMLElement>) => void)(event);
        }
      },
    ]),
  );
}

/** 列接住拖过来的卡片；拖到它上方时给出能不能放。 */
export function useDropColumn(list: ListRef): {
  ref: (node: HTMLElement | null) => void;
  verdict: DropVerdict | null;
} {
  const { dragged, verdict } = useContext(DragStateContext);
  const { setNodeRef, isOver } = useDroppable({
    id: listKey(list),
    data: { list },
  });
  return {
    ref: setNodeRef,
    verdict: dragged && isOver ? verdict(dragged, list) : null,
  };
}

/**
 * 列表要显示的顺序。刚在这一列里拖完、还在提交时，先按拖到的顺序显示，
 * 不然卡片会先弹回原来的位置，等服务器确认后再跳过去；提交失败就回到原来的顺序。
 */
export function useArranged<T extends Pick<Item, "id">>(
  list: ListRef,
  items: readonly T[],
): readonly T[] {
  const { pendingOrder } = useContext(DragStateContext);
  if (!pendingOrder || pendingOrder.key !== listKey(list)) return items;
  const position = new Map(pendingOrder.ids.map((id, index) => [id, index]));
  // 提交期间别处新进来的（很少见）先排在最后
  const at = (item: T) => position.get(item.id) ?? position.size;
  return [...items].sort((a, b) => at(a) - at(b));
}
