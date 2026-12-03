import { useState } from "react";
import { toast } from "sonner";

import { ItemTitle } from "@/components/item-title";
import { Button } from "@/components/ui/button";
import { copy } from "@/copy";
import { useRecurring } from "@/data/queries";
import { savedItem } from "@/data/writes";
import type { DateString } from "@/domain/dates";
import { taskDelayDays } from "@/domain/delay";
import {
  completeTask,
  deferBlocker,
  deferTarget,
  uncompleteTask,
} from "@/domain/schedule";
import type { Item, RejectReason, Settings } from "@/domain/types";
import { useSubmit } from "@/hooks/useSubmit";
import { TaskActions, type Step } from "@/features/today/TaskActions";
import { TaskMeta } from "@/features/today/TaskMeta";
import { formatShortDate } from "@/lib/format";
import { cn } from "@/lib/utils";

interface Props {
  item: Item;
  today: DateString;
  settings: Settings;
  items: readonly Item[];
}

/**
 * 收尾里的一条：动作按钮直接摆在任务上，选动作、交代原因、确定三次点击处理完（v0.5 以前是两次）。
 * 完成一点就提交，提示里可以撤销；顺延、放回、放弃接着交代原因；改期先选日子、拆分先写子任务，再交代原因。
 * 不能顺延时按钮置灰，下面写原因。
 * 周期事项的那一期没有拆分、放回，只剩四个按钮；完成后提示下一期哪天到期。
 */
export function ReviewCard({ item, today, settings, items }: Props) {
  const { run, busy } = useSubmit();
  const [step, setStep] = useState<Step | null>(null);
  const recurring = useRecurring().data;
  const ctx = () => ({ now: new Date(), settings, items, recurring });
  const isRecurring = item.recurring !== "";
  const blocker = deferBlocker(item, ctx());

  async function complete() {
    const result = completeTask(item, ctx());
    if (!(await run(result, { retry: () => void complete() }))) return;
    const update = result.ok ? result.updates[0] : undefined;
    if (!update) return;
    const next = result.ok && result.recurringUpdates?.[0]?.changes.next_due;
    // 补做里完成的不在今天的“已完成”里，撤销只能从这里点
    toast.success(copy.review.completed, {
      description: next
        ? copy.task.nextPeriod(formatShortDate(next, today))
        : undefined,
      action: {
        label: copy.review.undo,
        onClick: () => void undo(savedItem(item, update)),
      },
    });
  }

  async function undo(done: Item) {
    await run(uncompleteTask(done, ctx()), { retry: () => void undo(done) });
  }

  return (
    <li className="bg-card text-card-foreground space-y-3 rounded-xl border p-3">
      <div className="space-y-0.5">
        <ItemTitle item={item} />
        <TaskMeta item={item} today={today} settings={settings} />
      </div>
      <div
        className={cn(
          "grid gap-1.5",
          isRecurring
            ? "grid-cols-2 sm:grid-cols-4"
            : "grid-cols-3 sm:grid-cols-6",
        )}
      >
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => void complete()}
        >
          {copy.review.complete}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={busy || blocker !== null}
          onClick={() => setStep({ kind: "tag", action: "defer" })}
        >
          {copy.review.defer}
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => setStep({ kind: "move" })}
        >
          {copy.review.reschedule}
        </Button>
        {!isRecurring && (
          <>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => setStep({ kind: "split" })}
            >
              {copy.review.split}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => setStep({ kind: "tag", action: "return" })}
            >
              {copy.review.return}
            </Button>
          </>
        )}
        <Button
          size="sm"
          variant="secondary"
          className="text-destructive"
          disabled={busy}
          onClick={() => setStep({ kind: "tag", action: "abandon" })}
        >
          {copy.review.abandon}
        </Button>
      </div>
      {blocker && (
        <p className="text-muted-foreground text-xs">
          {blockedText(blocker, item, today, settings)}
        </p>
      )}
      {step && (
        <TaskActions
          item={item}
          today={today}
          settings={settings}
          items={items}
          start={step}
          // 收尾里拆出来的默认排到顺延会去的那天：平时是明天，补做时是今天
          splitDate={deferTarget(item, today)}
          onClose={() => setStep(null)}
        />
      )}
    </li>
  );
}

/** 顺延为什么不能点。 */
function blockedText(
  reason: RejectReason,
  item: Item,
  today: DateString,
  settings: Settings,
): string {
  const text = copy.review.deferBlocked;
  switch (reason) {
    case "defer_limit":
      return settings.defer_basis === "delay_days"
        ? text.delayDays(taskDelayDays(item, today))
        : text.deferStreak(item.defer_streak);
    case "day_full":
      return text.dayFull(
        deferTarget(item, today) === today ? text.today : text.tomorrow,
      );
    default:
      return copy.rejections[reason];
  }
}
