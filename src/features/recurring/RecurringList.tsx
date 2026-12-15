import { CalendarPlus } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { copy } from "@/copy";
import { useOffline } from "@/data/offline";
import type { DateString } from "@/domain/dates";
import {
  activeInstance,
  countdownList,
  daysUntilDue,
} from "@/domain/recurring";
import type { Item, Recurring, Settings } from "@/domain/types";
import { useDraggableRecurring, type DragHandle } from "@/features/drag/hooks";
import { ScheduleDialog } from "@/features/pools/ScheduleDialog";
import { formatShortDate } from "@/lib/format";
import { cn } from "@/lib/utils";

import { RecurringDialog } from "./RecurringDialog";

interface Props {
  recurring: readonly Recurring[];
  today: DateString;
  settings: Settings;
  /** 日程里还没处理的任务：这一期在不在日程里 */
  scheduleItems: readonly Item[] | undefined;
  /** 列表是空的时显示什么（看板里是格子里的一行字，手机上是整页的提示） */
  empty: ReactNode;
  /** 能拖进某一天提前安排（v0.5 1.7，组合视图里），只能在 BoardDnd 里面用 */
  draggable?: boolean;
  /** 全览里优先显示倒计时，完整周期、到期和提醒仍可查看。 */
  compact?: boolean;
}

/**
 * 倒计时：在用的按到期日从近到远（逾期的最前，标红），停用的在最下面。
 * 每条写名字和“还有 3 天”，下面一行是周期、到期日、提前几天；点一条打开编辑。
 * 在用的、这一期还不在日程里的，右边有“安排到”：没到提醒日就先排进今天到到期日之间的某天（v0.5 1.7）。
 * 组合视图里还能拖进今天、明天。照旧不能拖着排顺序：它按到期日排。
 */
export function RecurringList({
  recurring,
  today,
  settings,
  scheduleItems,
  empty,
  draggable = false,
  compact = false,
}: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  const [scheduling, setScheduling] = useState<string | null>(null);
  const offline = useOffline();
  const { active, stopped } = countdownList(recurring);
  const open = recurring.find((entry) => entry.id === editing);
  const toSchedule = recurring.find((entry) => entry.id === scheduling);
  const row = (entry: Recurring) => {
    const inSchedule =
      scheduleItems !== undefined &&
      activeInstance(entry, scheduleItems) !== undefined;
    // 停用的、已经在日程里的没有“安排到”；日程还没取到时不知道在不在，先不给
    const schedulable =
      !entry.stopped && scheduleItems !== undefined && !inSchedule;
    const props = {
      recurring: entry,
      compact,
      today,
      inSchedule,
      onOpen: () => setEditing(entry.id),
      onSchedule: schedulable ? () => setScheduling(entry.id) : undefined,
      offline,
    };
    return draggable && schedulable && !offline ? (
      <DraggableRecurringRow key={entry.id} {...props} />
    ) : (
      <RecurringRow key={entry.id} {...props} />
    );
  };

  return (
    <>
      {recurring.length === 0 ? (
        empty
      ) : (
        <div className="space-y-3">
          <ul className="space-y-2">{active.map(row)}</ul>
          {stopped.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-muted-foreground text-xs">
                {copy.recurring.stoppedTitle}
              </h3>
              <ul className="space-y-2 opacity-60">{stopped.map(row)}</ul>
            </div>
          )}
        </div>
      )}
      {toSchedule && scheduleItems && (
        <ScheduleDialog
          recurring={toSchedule}
          today={today}
          settings={settings}
          scheduleItems={scheduleItems}
          onClose={() => setScheduling(null)}
        />
      )}
      {open && (
        <RecurringDialog
          recurring={open}
          today={today}
          settings={settings}
          scheduleItems={scheduleItems}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

interface RowProps {
  recurring: Recurring;
  today: DateString;
  inSchedule: boolean;
  onOpen: () => void;
  /** 给了就有“安排到”（v0.5 1.7） */
  onSchedule?: () => void;
  /** 离线时只能看，“安排到”不能点 */
  offline: boolean;
  compact?: boolean;
  drag?: DragHandle;
}

function DraggableRecurringRow(props: Omit<RowProps, "drag">) {
  const drag = useDraggableRecurring(props.recurring);
  return <RecurringRow {...props} drag={drag} />;
}

function RecurringRow({
  recurring,
  today,
  inSchedule,
  compact,
  onOpen,
  onSchedule,
  offline,
  drag,
}: RowProps) {
  const days = daysUntilDue(recurring.next_due, today);
  const meta = [
    copy.recurring.rule(recurring.rule),
    copy.recurring.due(formatShortDate(recurring.next_due, today)),
    copy.recurring.remind(recurring.remind_days),
    inSchedule && copy.recurring.inSchedule,
  ]
    .filter(Boolean)
    .join(copy.task.separator);

  // 卡片是外面这一层；点正文打开编辑，“安排到”在右上角，不能放在按钮里面
  return (
    <li
      ref={drag?.ref}
      {...drag?.listeners}
      style={drag?.style}
      className={cn(
        "bg-card text-card-foreground flex items-start rounded-xl border",
        drag?.className,
        drag?.dimmed && "opacity-40",
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        title={compact ? meta : undefined}
        aria-label={
          compact
            ? recurring.name +
              "，" +
              meta +
              (!recurring.stopped ? "，" + copy.recurring.countdown(days) : "")
            : undefined
        }
        className={cn(
          "min-w-0 flex-1 space-y-0.5 rounded-xl p-3 text-left",
          "hover:bg-accent/50 focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]",
        )}
      >
        <div className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 break-words">{recurring.name}</span>
          {!recurring.stopped && (
            <span
              className={cn(
                "shrink-0 text-sm tabular-nums",
                days < 0
                  ? "text-delay-3"
                  : days === 0
                    ? "text-delay-2"
                    : "text-muted-foreground",
              )}
            >
              {copy.recurring.countdown(days)}
            </span>
          )}
        </div>
        {compact ? (
          inSchedule && (
            <p className="text-muted-foreground text-xs">
              {copy.recurring.inSchedule}
            </p>
          )
        ) : (
          <p className="text-muted-foreground text-xs">{meta}</p>
        )}
        {recurring.note && (
          <p className="text-muted-foreground text-xs break-words whitespace-pre-wrap">
            {recurring.note}
          </p>
        )}
      </button>
      {onSchedule && (
        <Button
          variant="ghost"
          size="icon"
          className="text-muted-foreground mt-1.5 mr-1.5 -ml-1.5 size-8"
          aria-label={copy.schedule.recurringButton(recurring.name)}
          title={copy.schedule.button}
          disabled={offline}
          onClick={onSchedule}
        >
          <CalendarPlus />
        </Button>
      )}
    </li>
  );
}
