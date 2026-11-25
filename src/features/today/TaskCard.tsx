import { Ellipsis } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { CheckButton } from "@/components/check-button";
import { Button } from "@/components/ui/button";
import { copy } from "@/copy";
import { useOffline } from "@/data/offline";
import { useRecurring } from "@/data/queries";
import type { DateString } from "@/domain/dates";
import { completeTask, uncompleteTask } from "@/domain/schedule";
import type { Item, Settings } from "@/domain/types";
import type { DragHandle } from "@/features/drag/hooks";
import { useSubmit } from "@/hooks/useSubmit";
import { formatShortDate } from "@/lib/format";
import { cn } from "@/lib/utils";

import { TaskActions } from "./TaskActions";
import { TaskMeta } from "./TaskMeta";

interface Props {
  item: Item;
  today: DateString;
  settings: Settings;
  items: readonly Item[];
  /** 能拖：看板里拖到另一天挪日期，列表里拖着排顺序（手机上长按） */
  drag?: DragHandle;
}

/**
 * 一条任务：勾选完成 / 取消完成，标题，“原定 · 已拖 · 改期”一行按拖延天数变色。
 * 从池子里排进来的，链接和备注照样带着：有链接的标题点了在新窗口打开，备注写在标题下面（和池子卡片一样）。
 * 没完成的右边有“更多操作”：挪日期、拆分、放弃。
 * 周期事项的那一期：完成后提示下一期哪天到期（周期事项同时推到下一期）。
 */
export function TaskCard({ item, today, settings, items, drag }: Props) {
  const { run, busy } = useSubmit();
  const [actionsOpen, setActionsOpen] = useState(false);
  const recurring = useRecurring().data;
  const offline = useOffline();
  const done = item.state === "done";

  async function toggle() {
    const ctx = { now: new Date(), settings, items, recurring };
    const result = done ? uncompleteTask(item, ctx) : completeTask(item, ctx);
    const saved = await run(result, { retry: () => void toggle() });
    const next = result.ok && result.recurringUpdates?.[0]?.changes.next_due;
    if (saved && !done && next) {
      toast.success(copy.task.nextPeriod(formatShortDate(next, today)));
    }
  }

  return (
    <li
      ref={drag?.ref}
      {...drag?.listeners}
      style={drag?.style}
      className={cn(
        "bg-card text-card-foreground flex items-start gap-3 rounded-xl border p-3",
        drag?.className,
        drag?.dimmed && "opacity-40",
      )}
    >
      <CheckButton
        checked={done}
        label={done ? copy.task.uncomplete : copy.task.complete}
        disabled={busy}
        onClick={() => void toggle()}
      />
      <div className="min-w-0 flex-1 space-y-0.5">
        {item.url ? (
          <a
            href={item.url}
            target="_blank"
            rel="noreferrer"
            className={cn(
              "text-primary break-words hover:underline",
              done && "line-through opacity-60",
            )}
          >
            {item.title}
          </a>
        ) : (
          <p
            className={cn(
              "break-words",
              done && "text-muted-foreground line-through",
            )}
          >
            {item.title}
          </p>
        )}
        {item.note && (
          <p className="text-muted-foreground line-clamp-3 text-sm break-words whitespace-pre-wrap">
            {item.note}
          </p>
        )}
        <TaskMeta item={item} today={today} settings={settings} />
      </div>
      {!done && (
        <Button
          variant="ghost"
          size="icon"
          className="text-muted-foreground -my-1.5 -mr-1.5"
          aria-label={copy.task.more}
          title={copy.task.more}
          disabled={offline}
          onClick={() => setActionsOpen(true)}
        >
          <Ellipsis />
        </Button>
      )}
      {actionsOpen && (
        <TaskActions
          item={item}
          today={today}
          settings={settings}
          items={items}
          onClose={() => setActionsOpen(false)}
        />
      )}
    </li>
  );
}
