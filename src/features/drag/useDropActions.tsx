import { useState } from "react";

import type { DateString } from "@/domain/dates";
import { isDayFull, moveTask } from "@/domain/schedule";
import type { ActionResult, Item, Settings } from "@/domain/types";
import { TaskActions } from "@/features/today/TaskActions";
import { useSubmit } from "@/hooks/useSubmit";

import { dropIntent, type Dragged, type ListRef } from "./lists";
import type { DropVerdict } from "./state";

interface Options {
  settings: Settings;
  today: DateString;
  /** 日程里的任务，数每天的名额；还没取到时放下什么都不做 */
  scheduleItems: readonly Item[] | undefined;
}

/**
 * 松手后做什么（见 dropIntent），规则都由 domain 判断，被拒绝时和点按钮一样提示原因：
 * 拖到另一天，到期前直接提交（调整计划）；到期后是改期，接着弹出标签选择，选中即提交。
 */
export function useDropActions({ settings, today, scheduleItems }: Options) {
  const { run, busy } = useSubmit();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [rescheduling, setRescheduling] = useState<{
    item: Item;
    date: DateString;
  } | null>(null);

  async function submit(item: Item, result: ActionResult, retry: () => void) {
    setPendingId(item.id);
    try {
      await run(result, { retry });
    } finally {
      setPendingId(null);
    }
  }

  async function drop(dragged: Dragged, to: ListRef) {
    if (!scheduleItems) return;
    const ctx = { now: new Date(), settings, items: scheduleItems };
    if (dropIntent(dragged.from, to) === "move" && to.kind === "day") {
      const result = moveTask(dragged.item, { date: to.date }, ctx);
      // 改期要标签：日期本身没问题时 domain 才会走到这一步
      if (!result.ok && result.reason === "tag_required") {
        setRescheduling({ item: dragged.item, date: to.date });
        return;
      }
      await submit(dragged.item, result, () => void drop(dragged, to));
    }
  }

  function verdict(dragged: Dragged, to: ListRef): DropVerdict | null {
    if (!scheduleItems || !dropIntent(dragged.from, to)) return null;
    if (
      to.kind === "day" &&
      isDayFull(scheduleItems, to.date, settings.daily_limit)
    ) {
      return "full";
    }
    return "ok";
  }

  const dialog = rescheduling && scheduleItems && (
    <TaskActions
      item={rescheduling.item}
      today={today}
      settings={settings}
      items={scheduleItems}
      start={{ kind: "tag", action: "reschedule" }}
      moveTo={rescheduling.date}
      onClose={() => setRescheduling(null)}
    />
  );

  return { drop, verdict, busy, pendingId, dialog };
}
