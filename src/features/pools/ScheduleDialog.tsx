import { useContext, useState } from "react";
import { toast } from "sonner";

import { DatePicker } from "@/components/date-picker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PhoneContext } from "@/features/appearance/phone";
import { copy } from "@/copy";
import { newRecordId } from "@/data/ids";
import { addDays, type DateString } from "@/domain/dates";
import { isPastDeadline } from "@/domain/due";
import {
  countOnDay,
  isDayFull,
  scheduleItem,
  scheduleRecurring,
} from "@/domain/schedule";
import type { Item, Recurring, Settings } from "@/domain/types";
import { PhoneDates } from "@/features/today/PhoneDates";
import { useSubmit } from "@/hooks/useSubmit";
import { formatShortDate } from "@/lib/format";

/** 排哪一条：池子里的条目，或者周期事项的这一期（提前安排，v0.5 1.7） */
type Subject =
  { item: Item; recurring?: never } | { recurring: Recurring; item?: never };

type Props = Subject & {
  today: DateString;
  settings: Settings;
  /** 日程里的任务，用来数每天的名额 */
  scheduleItems: readonly Item[];
  onClose: () => void;
};

/**
 * “安排到”：把池子里的一条排进今天、明天或某一天，点了就提交。
 * 每个选项写着那天已排几条，满了的不能选（服务器也会再拦一次）。
 * 周期事项（v0.5 1.7）只能排到到期日为止：之后的日子选不了，明天已经过了到期日的话“明天”也不能点。
 */
export function ScheduleDialog({
  item,
  recurring,
  today,
  settings,
  scheduleItems,
  onClose,
}: Props) {
  const phone = useContext(PhoneContext);
  const { run, busy } = useSubmit();
  // 周期事项的这一期是新建的一条：id 先定好，重试时沿用
  const [newId] = useState(() => newRecordId());
  const max = recurring?.next_due;
  const tomorrow = addDays(today, 1);
  const [date, setDate] = useState(() => {
    if (phone) return "";
    const later = addDays(today, 2);
    return max !== undefined && later > max ? max : later;
  });
  const limit = settings.daily_limit;
  const full = (target: DateString) => isDayFull(scheduleItems, target, limit);
  const blocked = (target: DateString) =>
    full(target) || (max !== undefined && target > max);
  const load = (target: DateString) =>
    max !== undefined && target > max
      ? copy.schedule.afterDue
      : full(target)
        ? copy.schedule.dayFull
        : copy.schedule.dayLoad(countOnDay(scheduleItems, target), limit);

  async function schedule(target: DateString) {
    const ctx = { now: new Date(), settings, items: scheduleItems };
    const result = recurring
      ? scheduleRecurring(recurring, { id: newId, date: target }, ctx)
      : scheduleItem(item, { date: target }, ctx);
    if (await run(result, { retry: () => void schedule(target) })) {
      toast.success(copy.schedule.done(formatShortDate(target, today)));
      onClose();
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        data-phone-sheet={phone || undefined}
        className="schedule-dialog top-[max(1rem,env(safe-area-inset-top))] translate-y-0 sm:top-[50%] sm:translate-y-[-50%]"
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{copy.schedule.title}</DialogTitle>
          <DialogDescription className="break-words">
            {recurring
              ? copy.schedule.recurringHint(
                  recurring.name,
                  formatShortDate(recurring.next_due, today),
                )
              : item.title}
          </DialogDescription>
        </DialogHeader>
        {phone ? (
          <PhoneDates
            today={today}
            items={scheduleItems}
            limit={limit}
            max={max}
            busy={busy}
            onPick={(target) => {
              if (item && isPastDeadline(item, target)) setDate(target);
              else void schedule(target);
            }}
          />
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {[
              { label: copy.schedule.today, target: today },
              { label: copy.schedule.tomorrow, target: tomorrow },
            ].map(({ label, target }) => (
              <Button
                key={target}
                variant="secondary"
                className="h-auto flex-col gap-0.5 py-2"
                disabled={busy || blocked(target)}
                onClick={() => void schedule(target)}
              >
                {label}
                <span className="text-muted-foreground text-xs font-normal">
                  {load(target)}
                </span>
              </Button>
            ))}
          </div>
        )}
        <form
          className="flex items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (date && !busy && !blocked(date)) void schedule(date);
          }}
        >
          <DatePicker
            aria-label={copy.schedule.title}
            placeholder={copy.agenda.otherDate}
            className={!date ? "w-full justify-center" : undefined}
            today={today}
            min={today}
            max={max}
            value={date}
            onChange={setDate}
          />
          {date && (
            <span className="text-muted-foreground text-xs">{load(date)}</span>
          )}
          {date && (
            <Button
              type="submit"
              className="ml-auto"
              disabled={busy || blocked(date)}
            >
              {copy.schedule.confirm}
            </Button>
          )}
        </form>
        {/* 排到截止之后（v0.3）：提示一句，照样能排 */}
        {item && date && isPastDeadline(item, date) && (
          <p className="text-delay-2 text-sm">
            {copy.due.pastHint(formatShortDate(item.due_date, today))}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
