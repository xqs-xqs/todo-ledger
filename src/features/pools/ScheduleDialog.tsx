import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { copy } from "@/copy";
import { addDays, type DateString } from "@/domain/dates";
import { isPastDeadline } from "@/domain/due";
import { countOnDay, isDayFull, scheduleItem } from "@/domain/schedule";
import type { Item, Settings } from "@/domain/types";
import { useSubmit } from "@/hooks/useSubmit";
import { formatShortDate } from "@/lib/format";

interface Props {
  item: Item;
  today: DateString;
  settings: Settings;
  /** 日程里的任务，用来数每天的名额 */
  scheduleItems: readonly Item[];
  onClose: () => void;
}

/**
 * “安排到”：把池子里的一条排进今天、明天或某一天，点了就提交。
 * 每个选项写着那天已排几条，满了的不能选（服务器也会再拦一次）。
 */
export function ScheduleDialog({
  item,
  today,
  settings,
  scheduleItems,
  onClose,
}: Props) {
  const { run, busy } = useSubmit();
  const tomorrow = addDays(today, 1);
  const [date, setDate] = useState(() => addDays(today, 2));
  const limit = settings.daily_limit;
  const full = (target: DateString) => isDayFull(scheduleItems, target, limit);
  const load = (target: DateString) =>
    full(target)
      ? copy.schedule.dayFull
      : copy.schedule.dayLoad(countOnDay(scheduleItems, target), limit);

  async function schedule(target: DateString) {
    const result = scheduleItem(
      item,
      { date: target },
      { now: new Date(), settings, items: scheduleItems },
    );
    if (await run(result, { retry: () => void schedule(target) })) {
      toast.success(copy.schedule.done(formatShortDate(target, today)));
      onClose();
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="top-[max(1rem,env(safe-area-inset-top))] translate-y-0 sm:top-[50%] sm:translate-y-[-50%]"
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{copy.schedule.title}</DialogTitle>
          <DialogDescription className="break-words">
            {item.title}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-2">
          {[
            { label: copy.schedule.today, target: today },
            { label: copy.schedule.tomorrow, target: tomorrow },
          ].map(({ label, target }) => (
            <Button
              key={target}
              variant="secondary"
              className="h-auto flex-col gap-0.5 py-2"
              disabled={busy || full(target)}
              onClick={() => void schedule(target)}
            >
              {label}
              <span className="text-muted-foreground text-xs font-normal">
                {load(target)}
              </span>
            </Button>
          ))}
        </div>
        <form
          className="flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void schedule(date);
          }}
        >
          <Input
            type="date"
            aria-label={copy.schedule.title}
            className="w-auto"
            min={today}
            required
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
          {date && (
            <span className="text-muted-foreground text-xs">{load(date)}</span>
          )}
          <Button
            type="submit"
            className="ml-auto"
            disabled={busy || full(date)}
          >
            {copy.schedule.confirm}
          </Button>
        </form>
        {/* 排到截止之后（v0.3）：提示一句，照样能排 */}
        {isPastDeadline(item, date) && (
          <p className="text-delay-2 text-sm">
            {copy.due.pastHint(formatShortDate(item.due_date, today))}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
