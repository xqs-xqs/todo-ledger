import { Ellipsis } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { CheckButton } from "@/components/check-button";
import { Fold, FoldToggle } from "@/components/fold";
import { ItemTitle } from "@/components/item-title";
import { NoteText } from "@/components/note-text";
import { ProgressBar } from "@/components/progress-bar";
import { Button } from "@/components/ui/button";
import { copy } from "@/copy";
import { useOffline } from "@/data/offline";
import { useRecurring } from "@/data/queries";
import type { DateString } from "@/domain/dates";
import { toggleCheck } from "@/domain/note";
import { editItem } from "@/domain/pools";
import { completeTask, uncompleteTask } from "@/domain/schedule";
import type { Item, Settings } from "@/domain/types";
import type { DragHandle } from "@/features/drag/hooks";
import { useFold } from "@/hooks/useFold";
import { useSubmit } from "@/hooks/useSubmit";
import { cardOpenProps } from "@/lib/cardOpen";
import { formatShortDate } from "@/lib/format";
import { cn } from "@/lib/utils";

import { TaskActions, type Step } from "./TaskActions";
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
 * 标题或备注超过 6 行就折叠，下面“展开 / 收起”（v0.4）。备注里的列表和清单按格式显示，清单能点着勾（v0.4）。
 * 没完成的右上角有“更多操作”：挪日期、拆分、放弃。它浮在角上，标题第二行起和备注占满宽度（v0.4）。
 * 没完成的点卡片空白处直接打开编辑，和“更多操作 → 编辑”是同一个（v0.5 1.1）。
 * 点那一行小字打开操作记录（v0.5 2.3），已完成的也能点。
 * 周期事项的那一期：完成后提示下一期哪天到期（周期事项同时推到下一期）。
 */
export function TaskCard({ item, today, settings, items, drag }: Props) {
  const { run, busy } = useSubmit();
  // 打开着的“更多操作”从哪一步开始：点右上角是菜单，点卡片是编辑（v0.5 1.1）
  const [actions, setActions] = useState<Step | null>(null);
  const recurring = useRecurring().data;
  const offline = useOffline();
  const done = item.state === "done";
  const fold = useFold(item.id);

  async function toggle() {
    const ctx = { now: new Date(), settings, items, recurring };
    const result = done ? uncompleteTask(item, ctx) : completeTask(item, ctx);
    const saved = await run(result, { retry: () => void toggle() });
    const next = result.ok && result.recurringUpdates?.[0]?.changes.next_due;
    if (saved && !done && next) {
      toast.success(copy.task.nextPeriod(formatShortDate(next, today)));
    }
  }

  // 勾备注里的清单（v0.4）：算编辑，带版本号；已完成的、离线时不能点
  const checkable = item.state === "scheduled" && !offline;
  async function check(line: number) {
    const note = toggleCheck(item.note, line);
    if (note === null) return;
    const ctx = { now: new Date(), settings, items };
    await run(editItem(item, { note }, ctx), {
      retry: () => void check(line),
    });
  }

  // 离线时只能看（v0.2），和“更多操作”一样不能点开
  const open = cardOpenProps(
    done || offline ? undefined : () => setActions({ kind: "edit" }),
  );

  return (
    <li
      ref={drag?.ref}
      {...drag?.listeners}
      style={drag?.style}
      tabIndex={open.tabIndex}
      onClick={open.onClick}
      onKeyDown={open.onKeyDown}
      className={cn(
        "bg-card text-card-foreground flex items-start gap-3 rounded-xl border p-3",
        open.className,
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
        {!done && (
          // 浮在右上角：标题第一行让开它，第二行起和备注一起占满宽度（v0.4）
          <Button
            variant="ghost"
            size="icon"
            className="text-muted-foreground float-right -my-1.5 -mr-1.5 ml-1"
            aria-label={copy.task.more}
            title={copy.task.more}
            disabled={offline}
            onClick={() => setActions({ kind: "menu" })}
          >
            <Ellipsis />
          </Button>
        )}
        <Fold fold={fold} part="title">
          <ItemTitle
            item={item}
            className={cn(
              done &&
                (item.url
                  ? "line-through opacity-60"
                  : "text-muted-foreground line-through"),
            )}
          />
        </Fold>
        {item.note && (
          <Fold
            fold={fold}
            part="note"
            className="text-muted-foreground text-sm"
          >
            <NoteText
              text={item.note}
              onToggle={checkable ? (line) => void check(line) : undefined}
              disabled={busy}
            />
          </Fold>
        )}
        <FoldToggle fold={fold} />
        <ProgressBar item={item} />
        <TaskMeta
          item={item}
          today={today}
          settings={settings}
          onOpen={() => setActions({ kind: "history" })}
        />
      </div>
      {actions && (
        <TaskActions
          item={item}
          today={today}
          settings={settings}
          items={items}
          start={actions}
          onClose={() => setActions(null)}
        />
      )}
    </li>
  );
}
