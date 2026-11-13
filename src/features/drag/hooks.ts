// 卡片能拖、列能接：包一层 dnd-kit 的 useDraggable、useDroppable，只能在 BoardDnd 里面用。
import {
  useDraggable,
  useDroppable,
  type DraggableSyntheticListeners,
} from "@dnd-kit/core";
import { useContext, type PointerEvent } from "react";

import type { Item } from "@/domain/types";

import { listKey, type Dragged, type ListRef } from "./lists";
import { DragStateContext, type DropVerdict } from "./state";

/** 卡片拿到这些就能拖：ref 和按下事件放在卡片最外层，dimmed 时卡片变淡。 */
export interface DragHandle {
  ref: (node: HTMLElement | null) => void;
  listeners: DraggableSyntheticListeners;
  dimmed: boolean;
}

export function useDraggableCard(item: Item, from: ListRef): DragHandle {
  const { busy, pendingId } = useContext(DragStateContext);
  const data: Dragged = { item, from };
  const { setNodeRef, listeners, isDragging } = useDraggable({
    id: item.id,
    data,
    disabled: busy,
  });
  return {
    ref: setNodeRef,
    listeners: insideOnly(listeners),
    dimmed: isDragging || pendingId === item.id,
  };
}

/**
 * 卡片里打开的对话框渲染在页面最外层，但在 React 的组件树上还在卡片里面，
 * 对话框里的按下事件会沿着组件树传到卡片上：在对话框里拖着选字，后面的卡片就被拖走了。
 * 所以只认 DOM 上真的在卡片里面的按下。
 */
function insideOnly(
  listeners: DraggableSyntheticListeners,
): DraggableSyntheticListeners {
  const onPointerDown = listeners?.onPointerDown as
    ((event: PointerEvent<HTMLElement>) => void) | undefined;
  if (!listeners || !onPointerDown) return listeners;
  return {
    ...listeners,
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.currentTarget.contains(event.target as Node)) {
        onPointerDown(event);
      }
    },
  };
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
