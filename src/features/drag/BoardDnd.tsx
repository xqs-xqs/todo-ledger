import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DroppableContainer,
} from "@dnd-kit/core";
import { useState, type ReactNode } from "react";

import type { DateString } from "@/domain/dates";
import type { Item, Settings } from "@/domain/types";

import type { Dragged, ListRef } from "./lists";
import { DragStateContext } from "./state";
import { useDropActions } from "./useDropActions";

interface Props {
  settings: Settings;
  today: DateString;
  /** 日程里的任务（主页取好的），数每天的名额 */
  scheduleItems: readonly Item[] | undefined;
  children: ReactNode;
}

/**
 * 看板上的拖拽，周视图、组合视图、事项池看板各包一层。只在宽屏上有，手机上的长按拖动在 S2。
 * - 按下后挪动超过几个像素才算开始拖，卡片上的按钮、链接照常能点。
 * - 拖着的是一张浮起来的卡片，原来那张原地变淡；拖到哪一列上，那一列就亮起来（放不下的标红）。
 * - 松手后不播飞回去的动画：写入等服务器确认才算数（不做乐观更新），
 *   这期间原来那张卡片保持变淡，确认后才出现在新的列里。
 */
export function BoardDnd({ settings, today, scheduleItems, children }: Props) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );
  const [dragged, setDragged] = useState<Dragged | null>(null);
  const actions = useDropActions({ settings, today, scheduleItems });

  return (
    <DragStateContext.Provider
      value={{
        dragged,
        busy: actions.busy,
        pendingId: actions.pendingId,
        verdict: actions.verdict,
      }}
    >
      <DndContext
        sensors={sensors}
        collisionDetection={underPointer}
        onDragStart={({ active }) => setDragged(active.data.current as Dragged)}
        onDragCancel={() => setDragged(null)}
        onDragEnd={({ active, over }) => {
          setDragged(null);
          const to = (over?.data.current as { list?: ListRef } | undefined)
            ?.list;
          if (to) void actions.drop(active.data.current as Dragged, to);
        }}
      >
        {children}
        <DragOverlay dropAnimation={null} className="cursor-grabbing">
          {dragged && (
            <div className="bg-card text-card-foreground h-full rounded-xl border p-3 shadow-lg">
              <p className="line-clamp-3 break-words">{dragged.item.title}</p>
            </div>
          )}
        </DragOverlay>
      </DndContext>
      {actions.dialog}
    </DragStateContext.Provider>
  );
}

/**
 * 指针正下方、看得见的那个接收区，用浏览器的命中测试找。
 * 没用 dnd-kit 按方框算的 pointerWithin：组合视图里，事项池看板横着滚出去的列只是被裁掉看不见，
 * 方框还在，和右边今天那一列重叠；按方框算两列都碰到，哪列算数要看两个方框的大小。
 */
const underPointer: CollisionDetection = ({
  droppableContainers,
  pointerCoordinates,
}) => {
  if (!pointerCoordinates) return [];
  const byNode = new Map<Element, DroppableContainer>();
  for (const container of droppableContainers) {
    if (container.node.current) byNode.set(container.node.current, container);
  }
  const { x, y } = pointerCoordinates;
  for (const element of document.elementsFromPoint(x, y)) {
    const container = byNode.get(element);
    if (container) {
      return [
        { id: container.id, data: { droppableContainer: container, value: 0 } },
      ];
    }
  }
  return [];
};
