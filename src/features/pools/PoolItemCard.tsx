import { CalendarPlus, Ellipsis } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { CheckButton } from "@/components/check-button";
import { Button } from "@/components/ui/button";
import { copy } from "@/copy";
import { savedItem } from "@/data/writes";
import type { DateString } from "@/domain/dates";
import { completeTask, uncompleteTask } from "@/domain/schedule";
import type { Item, Settings } from "@/domain/types";
import { useSubmit } from "@/hooks/useSubmit";

import { PoolItemActions } from "./PoolItemActions";
import { ScheduleDialog } from "./ScheduleDialog";

interface Props {
  item: Item;
  today: DateString;
  settings: Settings;
  /** 池子里的条目：换池时数名额 */
  items: readonly Item[];
  /** 日程里的任务，“安排到”数每天的名额；还没取到时按钮不能点 */
  scheduleItems: readonly Item[] | undefined;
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
}: Props) {
  const { run, busy } = useSubmit();
  const [actionsOpen, setActionsOpen] = useState(false);
  const [scheduling, setScheduling] = useState(false);
  const ctx = () => ({ now: new Date(), settings });

  async function complete() {
    const result = completeTask(item, ctx());
    if (!(await run(result, { retry: () => void complete() }))) return;
    const update = result.ok ? result.updates[0] : undefined;
    if (!update) return;
    // 完成后这条就从池子里消失了，误勾只能从提示里撤销
    toast.success(copy.pools.completed, {
      action: {
        label: copy.pools.undo,
        onClick: () => void undo(savedItem(item, update)),
      },
    });
  }

  async function undo(done: Item) {
    await run(uncompleteTask(done, ctx()), { retry: () => void undo(done) });
  }

  return (
    <li className="bg-card text-card-foreground flex items-start gap-3 rounded-xl border p-3">
      <CheckButton
        checked={false}
        label={copy.pools.complete}
        disabled={busy}
        onClick={() => void complete()}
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
      <Button
        variant="ghost"
        size="icon"
        className="text-muted-foreground -my-1.5"
        aria-label={copy.schedule.button}
        title={copy.schedule.button}
        disabled={!scheduleItems}
        onClick={() => setScheduling(true)}
      >
        <CalendarPlus />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="text-muted-foreground -my-1.5 -mr-1.5"
        aria-label={copy.pools.more}
        title={copy.pools.more}
        onClick={() => setActionsOpen(true)}
      >
        <Ellipsis />
      </Button>
      {actionsOpen && (
        <PoolItemActions
          item={item}
          settings={settings}
          items={items}
          onClose={() => setActionsOpen(false)}
        />
      )}
      {scheduling && scheduleItems && (
        <ScheduleDialog
          item={item}
          today={today}
          settings={settings}
          scheduleItems={scheduleItems}
          onClose={() => setScheduling(false)}
        />
      )}
    </li>
  );
}
