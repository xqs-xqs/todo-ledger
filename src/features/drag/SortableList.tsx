import {
  SortableContext,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import type { ReactNode } from "react";

import type { Item } from "@/domain/types";

import { listKey, type ListRef } from "./lists";

interface Props {
  list: ListRef;
  /** 按显示的顺序，和下面渲染出来的卡片一一对应 */
  items: readonly Pick<Item, "id">[];
  children: ReactNode;
}

/** 一列里能拖着排顺序的卡片，外面包一层这个（卡片用 useDraggableCard）。 */
export function SortableList({ list, items, children }: Props) {
  return (
    <SortableContext
      id={listKey(list)}
      items={items.map((item) => item.id)}
      strategy={verticalListSortingStrategy}
    >
      {children}
    </SortableContext>
  );
}
