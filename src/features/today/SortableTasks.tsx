import type { DateString } from "@/domain/dates";
import type { ListRef } from "@/domain/order";
import type { Item, Settings } from "@/domain/types";
import { useArranged, useDraggableCard } from "@/features/drag/hooks";
import { SortableList } from "@/features/drag/SortableList";

import { TaskCard } from "./TaskCard";

interface Props {
  /** 哪一天 */
  list: ListRef;
  /** 那天要做的，按列表的顺序 */
  tasks: readonly Item[];
  today: DateString;
  settings: Settings;
  /** 日程里的任务（主页取好的），卡片上的动作要数名额 */
  items: readonly Item[];
}

/**
 * 一天里要做的任务：能拖到别的日子，也能在这一天里拖着排顺序（只能在 BoardDnd 里面用）。
 * 刚排完、还在提交时按拖到的顺序显示。
 */
export function SortableTasks({ list, tasks, ...card }: Props) {
  const shown = useArranged(list, tasks);
  return (
    <SortableList list={list} items={shown}>
      <ul className="space-y-2">
        {shown.map((item) => (
          <DraggableTask key={item.id} item={item} from={list} {...card} />
        ))}
      </ul>
    </SortableList>
  );
}

function DraggableTask({
  from,
  ...card
}: Omit<Parameters<typeof TaskCard>[0], "drag"> & { from: ListRef }) {
  const drag = useDraggableCard(card.item, from);
  return <TaskCard {...card} drag={drag} />;
}
