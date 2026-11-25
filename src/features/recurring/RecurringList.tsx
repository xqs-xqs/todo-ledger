import { useState, type ReactNode } from "react";

import { copy } from "@/copy";
import type { DateString } from "@/domain/dates";
import {
  activeInstance,
  countdownList,
  daysUntilDue,
} from "@/domain/recurring";
import type { Item, Recurring, Settings } from "@/domain/types";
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
}

/**
 * 倒计时：在用的按到期日从近到远（逾期的最前，标红），停用的在最下面。
 * 每条写名字和“还有 3 天”，下面一行是周期、到期日、提前几天；点一条打开编辑。
 */
export function RecurringList({
  recurring,
  today,
  settings,
  scheduleItems,
  empty,
}: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  const { active, stopped } = countdownList(recurring);
  const open = recurring.find((entry) => entry.id === editing);
  const row = (entry: Recurring) => (
    <RecurringRow
      key={entry.id}
      recurring={entry}
      today={today}
      inSchedule={
        scheduleItems !== undefined &&
        activeInstance(entry, scheduleItems) !== undefined
      }
      onOpen={() => setEditing(entry.id)}
    />
  );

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

function RecurringRow({
  recurring,
  today,
  inSchedule,
  onOpen,
}: {
  recurring: Recurring;
  today: DateString;
  inSchedule: boolean;
  onOpen: () => void;
}) {
  const days = daysUntilDue(recurring.next_due, today);
  const meta = [
    copy.recurring.rule(recurring.rule),
    copy.recurring.due(formatShortDate(recurring.next_due, today)),
    copy.recurring.remind(recurring.remind_days),
    inSchedule && copy.recurring.inSchedule,
  ]
    .filter(Boolean)
    .join(copy.task.separator);

  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          "bg-card text-card-foreground w-full space-y-0.5 rounded-xl border p-3 text-left",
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
        <p className="text-muted-foreground text-xs">{meta}</p>
        {recurring.note && (
          <p className="text-muted-foreground text-xs break-words whitespace-pre-wrap">
            {recurring.note}
          </p>
        )}
      </button>
    </li>
  );
}
