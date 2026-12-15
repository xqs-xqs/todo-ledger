import {
  closestCenter,
  DndContext,
  DragOverlay,
  getClientRect,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DroppableContainer,
} from "@dnd-kit/core";
import { useState, type ReactNode } from "react";

import { SourceIcon } from "@/components/source-icon";
import type { DateString } from "@/domain/dates";
import type { Item, Settings } from "@/domain/types";

import {
  draggedTitle,
  dropIntent,
  listKey,
  type Dragged,
  type ListRef,
} from "./lists";
import { DragStateContext } from "./state";
import { useDropActions } from "./useDropActions";

interface Props {
  settings: Settings;
  today: DateString;
  /** 日程里的任务（主页取好的），数每天的名额 */
  scheduleItems: readonly Item[] | undefined;
  /**
   * 只能在自己那一列里排顺序，拖到别的列不算（手机上）：手机上挪日期、安排到、换池都用按钮，
   * 列表竖着排、一屏看不全，长按拖到别处很容易放错。
   */
  withinList?: boolean;
  /** 个别视图提供自己的拖动提示，共用相同的落点和写入规则。 */
  preview?: ReactNode;
  children: ReactNode;
}

/** 鼠标：按下后挪过几个像素才开始拖，卡片上的按钮、链接照常能点 */
const MOUSE = { activationConstraint: { distance: 6 } };
/**
 * 触屏：长按开始拖。按住期间手指挪过几个像素就算是在滑动页面，这次不拖了；
 * 这个距离要比系统开始滚动的距离小，不然页面已经滚起来了，卡片又被拖起来。
 */
const TOUCH = { activationConstraint: { delay: 300, tolerance: 5 } };
const previewMeasuring = {
  dragOverlay: {
    // 库默认量提示内容，需要量外层原始行的位置和尺寸，避免第一次位移被计入第二次。
    measure: (node: HTMLElement) =>
      getClientRect(node.closest(".drag-preview") ?? node, {
        ignoreTransform: true,
      }),
  },
};

/**
 * 拖拽，周视图、组合视图、事项池看板、今天列表各包一层；手机上的今天、本周、池子也是，但只能在列表里排顺序。
 * - 鼠标按下后挪动超过几个像素才算开始拖，卡片上的按钮、链接照常能点；手指要长按，短按照常是点。
 * - 拖着的是一张浮起来的卡片，原来那张原地变淡；拖到哪一列上，那一列就亮起来（放不下的标红）。
 * - 在自己这一列里拖是排顺序：别的卡片让出位置，松手的地方就是新的位置。
 * - 松手后不播飞回去的动画。拖到别的列：写入等服务器确认才算数（不做乐观更新），
 *   这期间原来那张卡片保持变淡，确认后才出现在新的列里。排顺序例外，提交期间先按拖到的顺序显示，
 *   不然卡片会先弹回原位再跳过去；失败了回到原来的顺序并提示。
 */
export function BoardDnd({
  settings,
  today,
  scheduleItems,
  withinList = false,
  preview,
  children,
}: Props) {
  // 没用 PointerSensor：触屏上它要卡片设 touch-action: none 才拖得起来（不然浏览器把滑动当成滚动，拖到一半被取消），
  // 设了以后手指按在卡片上就滚不动页面，而手机上卡片占满了整屏
  const sensors = useSensors(
    useSensor(MouseSensor, MOUSE),
    useSensor(TouchSensor, TOUCH),
  );
  const [dragged, setDragged] = useState<Dragged | null>(null);
  const actions = useDropActions({ settings, today, scheduleItems });

  return (
    <DragStateContext.Provider
      value={{
        dragged,
        busy: actions.busy,
        pendingId: actions.pendingId,
        pendingOrder: actions.pendingOrder,
        verdict: actions.verdict,
      }}
    >
      <DndContext
        sensors={sensors}
        measuring={preview ? previewMeasuring : undefined}
        collisionDetection={withinList ? sameListOnly : columnOrCard}
        onDragStart={({ active }) => setDragged(active.data.current as Dragged)}
        onDragCancel={() => setDragged(null)}
        onDragEnd={({ active, over }) => {
          setDragged(null);
          const from = active.data.current as Dragged;
          const target = over?.data.current as DropData | undefined;
          const to = target && listOf(target);
          if (!to) return;
          if (dropIntent(from.from, to) !== "reorder") {
            void actions.drop(from, to);
          } else if (target.sortable && "item" in from) {
            void actions.reorder(from, target.sortable.index);
          }
        }}
      >
        {children}
        {preview ?? (
          <DragOverlay dropAnimation={null} className="cursor-grabbing">
            {dragged && (
              <div className="bg-card text-card-foreground h-full rounded-xl border p-3 shadow-lg">
                <p className="line-clamp-3 break-words">
                  {"item" in dragged && <SourceIcon item={dragged.item} />}
                  {draggedTitle(dragged)}
                </p>
              </div>
            )}
          </DragOverlay>
        )}
      </DndContext>
      {actions.dialog}
    </DragStateContext.Provider>
  );
}

/** 接收区带的数据：列带 list；卡片带 from（它在哪一列）和 dnd-kit 加的 sortable（第几张）。 */
interface DropData {
  list?: ListRef;
  from?: ListRef;
  sortable?: { index: number };
}

function listOf(data: DropData | undefined): ListRef | undefined {
  return data?.list ?? data?.from;
}

/**
 * 拖到别的列上：算到那一列（不管指着里面的哪张卡，进去后的位置按规则定）。
 * 在自己这一列里：离得最近的那张卡（包括自己原来的位置），列表里排顺序更顺，卡片之间的空隙也不会断。
 * 指针不在任何一列上：哪儿都不放。
 */
const columnOrCard: CollisionDetection = (args) => {
  const [hit] = underPointer(args);
  const container = hit?.data?.droppableContainer as
    DroppableContainer | undefined;
  const target = listOf(container?.data.current);
  const from = (args.active.data.current as Dragged | undefined)?.from;
  if (!hit || !target || !from) return hit ? [hit] : [];
  // 目录或日期也是放置目标，并不一定有展开的列表。落在原组标题上不应该触发排序。
  if (container?.data.current?.shortcut) {
    return listKey(target) === listKey(from) ? [] : [hit];
  }
  if (listKey(target) !== listKey(from)) {
    const column = args.droppableContainers.find(
      (candidate) => candidate.id === listKey(target),
    );
    return column
      ? [{ id: column.id, data: { droppableContainer: column, value: 0 } }]
      : [];
  }
  return closestCenter({
    ...args,
    droppableContainers: args.droppableContainers.filter((candidate) => {
      const data = candidate.data.current as DropData | undefined;
      return data?.from !== undefined && listKey(data.from) === listKey(from);
    }),
  });
};

/** 只在自己这一列里排顺序：指针移到别的列上时哪儿都不放，松手什么都不做 */
const sameListOnly: CollisionDetection = (args) => {
  const hits = columnOrCard(args);
  const from = (args.active.data.current as Dragged | undefined)?.from;
  const [hit] = hits;
  const container = hit?.data?.droppableContainer as
    DroppableContainer | undefined;
  const target = listOf(container?.data.current);
  return from && target && listKey(target) === listKey(from) ? hits : [];
};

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
