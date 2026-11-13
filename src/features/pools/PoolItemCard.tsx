import { CheckButton } from "@/components/check-button";
import { copy } from "@/copy";
import type { DateString } from "@/domain/dates";
import type { Item, Settings } from "@/domain/types";
import type { DragHandle } from "@/features/drag/hooks";
import { cn } from "@/lib/utils";

import { ItemButtons } from "./ItemButtons";
import { useCompleteItem } from "./useCompleteItem";

interface Props {
  item: Item;
  today: DateString;
  settings: Settings;
  /** 池子里的条目：换池时数名额 */
  items: readonly Item[];
  /** 日程里的任务，“安排到”数每天的名额；还没取到时按钮不能点 */
  scheduleItems: readonly Item[] | undefined;
  /** 在宽屏的看板里能拖（拖进日程、拖到别的池子） */
  drag?: DragHandle;
}

/**
 * 池子里的一条：勾选完成（提示里可以撤销），标题、备注、“曾放回 N 次”；有链接的标题点了在新窗口打开。
 * 右边“安排到”（排进今天、明天或某一天）和“更多操作”（编辑、换池、放弃）。
 */
export function PoolItemCard({
  item,
  today,
  settings,
  items,
  scheduleItems,
  drag,
}: Props) {
  const { complete, busy } = useCompleteItem(settings);

  return (
    <li
      ref={drag?.ref}
      {...drag?.listeners}
      style={drag?.style}
      className={cn(
        "bg-card text-card-foreground flex items-start gap-3 rounded-xl border p-3",
        drag && "cursor-grab",
        drag?.dimmed && "opacity-40",
      )}
    >
      <CheckButton
        checked={false}
        label={copy.pools.complete}
        disabled={busy}
        onClick={() => void complete(item)}
      />
      <div className="min-w-0 flex-1 space-y-0.5">
        {item.url ? (
          <a
            href={item.url}
            target="_blank"
            rel="noreferrer"
            className="text-primary break-words hover:underline"
          >
            {item.title}
          </a>
        ) : (
          <p className="break-words">{item.title}</p>
        )}
        {item.note && (
          <p className="text-muted-foreground line-clamp-3 text-sm break-words whitespace-pre-wrap">
            {item.note}
          </p>
        )}
        {item.return_count > 0 && (
          <p className="text-muted-foreground text-xs">
            {copy.task.returnedCount(item.return_count)}
          </p>
        )}
      </div>
      <ItemButtons
        item={item}
        today={today}
        settings={settings}
        items={items}
        scheduleItems={scheduleItems}
      />
    </li>
  );
}
