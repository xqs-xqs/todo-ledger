import { arrayMove } from "@dnd-kit/sortable";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { newRecordId } from "@/data/ids";
import { usePoolItems } from "@/data/queries";
import { copy } from "@/copy";
import type { DateString } from "@/domain/dates";
import { isPastDeadline } from "@/domain/due";
import { moveWithin, orderedList } from "@/domain/order";
import { editItem, evictItem, type Eviction } from "@/domain/pools";
import {
  isDayFull,
  moveTask,
  scheduleItem,
  scheduleRecurring,
} from "@/domain/schedule";
import type {
  ActionResult,
  Item,
  NewTag,
  Pool,
  Recurring,
  Settings,
} from "@/domain/types";
import { PoolFullDialog } from "@/features/pools/PoolFullDialog";
import { TaskActions } from "@/features/today/TaskActions";
import { useSubmit } from "@/hooks/useSubmit";
import { formatShortDate } from "@/lib/format";

import { dropIntent, listKey, type Dragged, type ListRef } from "./lists";

/** 拖着的是条目（不是周期事项） */
type ItemDragged = Extract<Dragged, { item: Item }>;
import type { DropVerdict } from "./state";

interface Options {
  settings: Settings;
  today: DateString;
  /** 日程里的任务，数每天的名额；还没取到时放下什么都不做 */
  scheduleItems: readonly Item[] | undefined;
}

/**
 * 松手后做什么（见 dropIntent），规则都由 domain 判断，被拒绝时和点按钮一样提示原因：
 * - 同一列里：排顺序（moveWithin）。提交期间先按拖到的顺序显示，失败了回到原来的顺序。
 * - 拖到另一天：到期前直接提交（调整计划）；到期后是改期，接着弹出标签选择，选中即提交。
 * - 池子里的拖到某一天：排进那天，那天满了被拦下。
 * - 拖到截止日期之后（v0.3）：照样放下，提示一句。
 * - 拖到另一个池子：换池；那个池子满了，弹出它最旧的几条，完成或放弃一条后和换池一起提交。
 * - 周期事项拖到某一天：提前安排这一期（v0.5 1.7），过了到期日的、满了的那天被拦下。
 */
export function useDropActions({ settings, today, scheduleItems }: Options) {
  const { run, reorder: submitOrder, busy } = useSubmit();
  const pooled = usePoolItems();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [pendingOrder, setPendingOrder] = useState<{
    key: string;
    ids: string[];
  } | null>(null);
  const [rescheduling, setRescheduling] = useState<{
    item: Item;
    date: DateString;
  } | null>(null);
  const [moving, setMoving] = useState<{ item: Item; pool: Pool } | null>(null);
  // 拖进某一天的周期事项那一期的 id（见 scheduleEarly）
  const earlyIds = useRef<Record<string, string>>({});
  const poolCtx = () => ({
    now: new Date(),
    settings,
    items: pooled.data ?? [],
  });

  /** 提交一次放下；提交期间那张卡片原地变淡 */
  async function submit(
    item: Item,
    result: ActionResult,
    options: { tags?: NewTag[]; retry: () => void },
  ): Promise<boolean> {
    setPendingId(item.id);
    try {
      return await run(result, options);
    } finally {
      setPendingId(null);
    }
  }

  /** 拖到截止之后（v0.3）：照样放下，提示一句。到期后的改期在标签选择里提示 */
  function warnPastDeadline(item: Item, date: DateString) {
    if (!isPastDeadline(item, date)) return;
    toast.warning(
      copy.due.movedPast(
        formatShortDate(date, today),
        formatShortDate(item.due_date, today),
      ),
    );
  }

  /** 同一列里拖到第 index 位（按挪完以后的顺序数）。周期事项不在能排顺序的列表里，不会走到这里 */
  async function reorder(dragged: ItemDragged, index: number) {
    const { item, from } = dragged;
    const items = from.kind === "day" ? scheduleItems : pooled.data;
    if (!items) return;
    const updates = moveWithin(items, from, item.id, index);
    if (updates.length === 0) return;
    const ids = orderedList(items, from).map((listed) => listed.id);
    setPendingOrder({
      key: listKey(from),
      ids: arrayMove(ids, ids.indexOf(item.id), index),
    });
    try {
      await submitOrder(updates, { retry: () => void reorder(dragged, index) });
    } finally {
      setPendingOrder(null);
    }
  }

  async function drop(dragged: Dragged, to: ListRef) {
    // 放进日程要数那天的名额，日程还没取到时不动
    if (to.kind === "day" && !scheduleItems) return;
    const ctx = { now: new Date(), settings, items: scheduleItems ?? [] };
    if (!("item" in dragged)) {
      if (to.kind === "day") await scheduleEarly(dragged.recurring, to.date);
      return;
    }
    const { item } = dragged;
    const retry = () => void drop(dragged, to);
    const intent = dropIntent(dragged.from, to);
    if (intent === "move" && to.kind === "day") {
      const result = moveTask(item, { date: to.date }, ctx);
      // 改期要交代原因：日期本身没问题时 domain 才会走到这一步
      if (!result.ok && result.reason === "reason_required") {
        setRescheduling({ item, date: to.date });
        return;
      }
      if (await submit(item, result, { retry }))
        warnPastDeadline(item, to.date);
    } else if (intent === "schedule" && to.kind === "day") {
      const result = scheduleItem(item, { date: to.date }, ctx);
      if (await submit(item, result, { retry }))
        warnPastDeadline(item, to.date);
    } else if (intent === "move_pool" && to.kind === "pool") {
      // 换池要数目标池的名额，池子的条目还没取到时不动
      if (!pooled.data) return;
      const result = editItem(item, { pool: to.pool }, poolCtx());
      if (!result.ok && result.reason === "pool_full") {
        setMoving({ item, pool: to.pool });
        return;
      }
      await submit(item, result, { retry });
    }
  }

  /**
   * 周期事项拖到某一天：提前安排这一期（v0.5 1.7），和卡片上的“安排到”一样。
   * 新的那一期的 id 按“周期事项、到期日、哪天”记着，重试时沿用，服务器不会存出两条
   */
  async function scheduleEarly(recurring: Recurring, date: DateString) {
    const key = `${recurring.id}:${recurring.next_due}:${date}`;
    const id = (earlyIds.current[key] ??= newRecordId());
    const result = scheduleRecurring(
      recurring,
      { id, date },
      { now: new Date(), settings, items: scheduleItems ?? [] },
    );
    setPendingId(recurring.id);
    try {
      const saved = await run(result, {
        retry: () => void scheduleEarly(recurring, date),
      });
      if (saved)
        toast.success(copy.schedule.done(formatShortDate(date, today)));
    } finally {
      setPendingId(null);
    }
  }

  /** 换进满了的池子：先腾出选中的那条，和换池一起提交；超出上限不止一条时只腾这一条 */
  async function moveWithEviction(
    item: Item,
    pool: Pool,
    evict: Eviction,
    tags: NewTag[],
  ) {
    const result = editItem(item, { pool }, poolCtx(), evict);
    if (!result.ok && result.reason === "pool_full") {
      await run(evictItem(evict, poolCtx()), { tags });
      return;
    }
    const saved = await submit(item, result, {
      tags,
      retry: () => void moveWithEviction(item, pool, evict, tags),
    });
    if (saved) setMoving(null);
  }

  function verdict(dragged: Dragged, to: ListRef): DropVerdict | null {
    const intent = dropIntent(dragged.from, to);
    // 在自己这一列里排顺序时，列不用亮
    if (!intent || intent === "reorder") return null;
    if (to.kind === "pool") return pooled.data ? "ok" : null;
    if (!scheduleItems) return null;
    // 周期事项只能排到到期日为止（v0.5 1.7）：之后的日子和满了的一样标红
    if ("recurring" in dragged && to.date > dragged.recurring.next_due) {
      return "full";
    }
    return isDayFull(scheduleItems, to.date, settings.daily_limit)
      ? "full"
      : "ok";
  }

  const dialog = (
    <>
      {rescheduling && scheduleItems && (
        <TaskActions
          item={rescheduling.item}
          today={today}
          settings={settings}
          items={scheduleItems}
          start={{ kind: "tag", action: "reschedule" }}
          moveTo={rescheduling.date}
          onClose={() => setRescheduling(null)}
        />
      )}
      {moving && (
        <PoolFullDialog
          pool={moving.pool}
          items={pooled.data ?? []}
          settings={settings}
          busy={busy}
          onEvict={(evict, tags) =>
            moveWithEviction(moving.item, moving.pool, evict, tags)
          }
          onClose={() => setMoving(null)}
        />
      )}
    </>
  );

  return { drop, reorder, verdict, busy, pendingId, pendingOrder, dialog };
}
