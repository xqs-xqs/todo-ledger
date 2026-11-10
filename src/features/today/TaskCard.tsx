import { Check, Ellipsis } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { copy } from "@/copy";
import type { DateString } from "@/domain/dates";
import { delayLevel, taskDelayDays } from "@/domain/delay";
import { completeTask, uncompleteTask } from "@/domain/schedule";
import type { Item, Settings } from "@/domain/types";
import { useSubmit } from "@/hooks/useSubmit";
import { formatTaskMeta } from "@/lib/format";
import { cn } from "@/lib/utils";

import { TaskActions } from "./TaskActions";

// 类名要写完整，Tailwind 靠扫描源码里的字面量生成样式
const delayTextClasses = [
  "text-muted-foreground",
  "text-delay-1",
  "text-delay-2",
  "text-delay-3",
] as const;

interface Props {
  item: Item;
  today: DateString;
  settings: Settings;
  items: readonly Item[];
}

/**
 * 一条任务：勾选完成 / 取消完成，标题，“原定 · 已拖 · 改期”一行按拖延天数变色。
 * 没完成的右边有“更多操作”：挪日期、放弃。
 */
export function TaskCard({ item, today, settings, items }: Props) {
  const { run, busy } = useSubmit();
  const [actionsOpen, setActionsOpen] = useState(false);
  const done = item.state === "done";
  const delay = taskDelayDays(item, today);
  const level = done ? 0 : delayLevel(delay, settings.delay_levels);

  async function toggle() {
    const ctx = { now: new Date(), settings, items };
    const result = done ? uncompleteTask(item, ctx) : completeTask(item, ctx);
    await run(result, { retry: () => void toggle() });
  }

  return (
    <li className="bg-card text-card-foreground flex items-start gap-3 rounded-xl border p-3">
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        aria-label={done ? copy.task.uncomplete : copy.task.complete}
        disabled={busy}
        onClick={() => void toggle()}
        className={cn(
          "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors disabled:opacity-50",
          "focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]",
          done
            ? "border-primary bg-primary text-primary-foreground"
            : "border-muted-foreground/50 hover:border-primary",
        )}
      >
        {done && <Check className="size-3.5" strokeWidth={3} />}
      </button>
      <div className="min-w-0 flex-1 space-y-0.5">
        <p
          className={cn(
            "break-words",
            done && "text-muted-foreground line-through",
          )}
        >
          {item.title}
        </p>
        <p className={cn("text-sm", delayTextClasses[level])}>
          {formatTaskMeta(item, delay, today)}
        </p>
      </div>
      {!done && (
        <Button
          variant="ghost"
          size="icon"
          className="text-muted-foreground -my-1.5 -mr-1.5"
          aria-label={copy.task.more}
          title={copy.task.more}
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
