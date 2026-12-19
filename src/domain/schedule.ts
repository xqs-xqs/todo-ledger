// 日程动作：新建、排期、挪日期（调整计划 / 改期）、完成、取消完成、放弃、顺延、拆分，以及每日上限。
// 每个动作返回一组一起提交的写入（条目 + 操作记录），或者拒绝原因。
// 进入某一天的任务按原定日期插进那天的列表（rank，见 order.ts）；取消完成回到原来的位置，rank 不动。
// 完成、取消完成、放弃对池子里的条目也适用；进池子的动作（新建进池子、放回、换池）在 pools.ts。
// 周期事项的那一期（v0.2，见 recurring.ts）：到期日固定，到期前挪动只改计划日期；
// 完成、放弃时周期事项推到下一期，取消完成时推回来；不能拆分、不能放回。

import { addDays, isValidDate, type DateString } from "./dates";
import { taskDelayDays } from "./delay";
import { checkDueDate } from "./due";
import { normalizeUrl } from "./links";
import { entryRank } from "./order";
import { checkProgress } from "./progress";
import { reasonFields, type Reason } from "./reason";
import {
  activeInstance,
  closePeriod,
  periodEntry,
  reopenPeriod,
} from "./recurring";
import {
  newEvent,
  reject,
  todayOf,
  updated,
  type ActionSuccess,
} from "./results";
import type {
  ActionContext,
  ActionResult,
  ClockContext,
  DeferContext,
  Item,
  NewItem,
  Placed,
  Recurring,
  RecurringUpdate,
  RejectReason,
} from "./types";

type Countable = Pick<Item, "state" | "planned_date">;

/**
 * 一次最多拆成几条。这不是习惯上的阈值，是提交的技术上限：一次拆分要
 * 1 个新标签 + 1 个改动 + N 个子任务 + (1 + N) 条操作记录，batch 最多 50 个请求。
 */
export const MAX_SPLIT_PARTS = 10;

/** 某天占了几个名额：计划日期正好是那天、还没处理的任务。 */
export function countOnDay(items: readonly Countable[], date: DateString) {
  return items.filter(
    (item) => item.state === "scheduled" && item.planned_date === date,
  ).length;
}

/** 那天是否已经到每日上限。 */
export function isDayFull(
  items: readonly Countable[],
  date: DateString,
  dailyLimit: number,
): boolean {
  return countOnDay(items, date) >= dailyLimit;
}

/** 进入某一天时的 rank：按原定日期插进那天的列表，早的在前。 */
function dayRank(
  items: readonly Placed[],
  date: DateString,
  entering: Pick<Item, "id" | "original_date">,
): number {
  return entryRank(
    items,
    { kind: "day", date },
    { ...entering, pooled_at: "" },
  );
}

/** 现在挪这条任务算什么：原定日期还没到是调整计划，到了或过了是改期。 */
export function moveKind(
  item: Pick<Item, "original_date">,
  today: DateString,
): "adjust" | "reschedule" {
  return today < item.original_date ? "adjust" : "reschedule";
}

/**
 * 直接新建一条日程任务。它的“家”是待安排池。
 * 截止日期（v0.3）可以不设；设了不能早于今天，计划日期晚于截止也行（只提示）。
 * 新建时能写备注和目标数（v0.4）：已完成数等建好以后在编辑里改，新建时总是 0。
 */
export function createTask(
  input: {
    id: string;
    title: string;
    date: DateString;
    due?: DateString;
    note?: string;
    /** 链接（v0.5 1.4），空的或不给是没有 */
    url?: string;
    /** 目标数，0 或不给是不设进度 */
    target?: number;
  },
  ctx: ActionContext,
): ActionResult {
  const title = input.title.trim();
  if (title === "") return reject("empty_title");
  const url = normalizeUrl(input.url ?? "");
  if (url === null) return reject("invalid_url");
  const today = todayOf(ctx);
  const target = input.target ?? 0;
  const reason =
    checkTargetDate(input.date, today, ctx) ??
    checkDueDate(input.due ?? "", today) ??
    checkProgress(target, 0);
  if (reason) return reject(reason);
  const note = (input.note ?? "").trim();

  const item: NewItem = {
    id: input.id,
    pool: "unscheduled",
    state: "scheduled",
    title,
    planned_date: input.date,
    original_date: input.date,
    rank: dayRank(ctx.items, input.date, {
      id: input.id,
      original_date: input.date,
    }),
    ...(input.due && { due_date: input.due }),
    ...(note !== "" && { note }),
    ...(url !== "" && { url }),
    ...(target > 0 && { target_count: target }),
  };
  const event = newEvent(item.id, "create", ctx, today, {
    to_date: input.date,
  });
  return { ok: true, creates: [item], updates: [], events: [event] };
}

/**
 * 周期事项提前安排（v0.5 1.7）：没到提醒日就想先做掉这一期（比如提前交水费），排进今天到到期日之间的某天。
 * 就是让这一期提前进日程：原定日期、截止日期还是到期日，拖延照样从到期日算，做完照常算下一期。
 * 排到到期之后的拒绝（after_due）：过了到期日它还在“以后”里，逾期了也看不到。
 * 和“安排到”一样受每日上限限制，记一条新建；钩子也复核（计划日期早于原定日期的不当作自动进日程）。
 * 停用的拒绝为 wrong_state；这一期已经在日程里的（ctx.items 要包括日程里全部还没处理的）拒绝为 recurring_active。
 */
export function scheduleRecurring(
  recurring: Recurring,
  input: { id: string; date: DateString },
  ctx: ActionContext & {
    items: readonly (Placed & Pick<Item, "recurring">)[];
  },
): ActionResult {
  if (recurring.stopped) return reject("wrong_state");
  if (activeInstance(recurring, ctx.items) !== undefined) {
    return reject("recurring_active");
  }
  const today = todayOf(ctx);
  if (!isValidDate(input.date)) return reject("invalid_date");
  if (input.date < today) return reject("past_date");
  if (input.date > recurring.next_due) return reject("after_due");
  if (isDayFull(ctx.items, input.date, ctx.settings.daily_limit)) {
    return reject("day_full");
  }
  return periodEntry(recurring, input.id, input.date, ctx);
}

/** 把池子里的条目排进某一天：原定日期、改期次数、连续顺延次数都重新算。 */
export function scheduleItem(
  item: Item,
  input: { date: DateString },
  ctx: ActionContext,
): ActionResult {
  if (item.state !== "pooled") return reject("wrong_state");
  const today = todayOf(ctx);
  const reason = checkTargetDate(input.date, today, ctx);
  if (reason) return reject(reason);

  return updated(
    item,
    {
      state: "scheduled",
      planned_date: input.date,
      original_date: input.date,
      reschedule_count: 0,
      defer_streak: 0,
      rank: dayRank(ctx.items, input.date, {
        id: item.id,
        original_date: input.date,
      }),
    },
    newEvent(item.id, "schedule", ctx, today, {
      to_date: input.date,
      from_pool: item.pool,
    }),
  );
}

/**
 * 把日程里的任务挪到另一天。
 * 原定日期还没到：调整计划，原定日期跟着变，不要标签。
 * 周期事项的那一期例外：原定日期是到期日，调整计划只改计划日期，拖延天数一直从到期日算。
 * 到了或过了：改期，改期次数 +1，连续顺延次数清零，要交代原因。
 */
export function moveTask(
  item: Item,
  input: { date: DateString } & Reason,
  ctx: ActionContext,
): ActionResult {
  if (item.state !== "scheduled") return reject("wrong_state");
  if (input.date === item.planned_date) return reject("same_date");
  const today = todayOf(ctx);
  const reason = checkTargetDate(input.date, today, ctx);
  if (reason) return reject(reason);

  const dates = { from_date: item.planned_date, to_date: input.date };
  if (moveKind(item, today) === "adjust") {
    const original_date =
      item.recurring === "" ? input.date : item.original_date;
    return updated(
      item,
      {
        planned_date: input.date,
        original_date,
        rank: dayRank(ctx.items, input.date, { id: item.id, original_date }),
      },
      newEvent(item.id, "adjust", ctx, today, dates),
    );
  }

  const why = reasonFields(input);
  if (!why) return reject("reason_required");
  return updated(
    item,
    {
      planned_date: input.date,
      reschedule_count: item.reschedule_count + 1,
      defer_streak: 0,
      rank: dayRank(ctx.items, input.date, item),
    },
    newEvent(item.id, "reschedule", ctx, today, { ...dates, ...why }),
  );
}

/** 日程里还没处理的任务，或者还在池子里的条目：这两种能完成、放弃。 */
function isOpen(item: Pick<Item, "state">): boolean {
  return item.state === "scheduled" || item.state === "pooled";
}

/**
 * 完成，记下完成那天。不要标签。
 * 过期没处理的任务（只会出现在补做里）是“其实做了，补勾”，完成日期记在计划那天，
 * 拖延天数也定格在那天；其余的（包括池子里直接完成的）记今天。操作记录的所属日期都是今天。
 * 周期事项的那一期：周期事项同时推到下一期。
 */
export function completeTask(item: Item, ctx: ClockContext): ActionResult {
  if (!isOpen(item)) return reject("wrong_state");
  const today = todayOf(ctx);
  const overdue = item.state === "scheduled" && item.planned_date < today;
  return withRecurring(
    updated(
      item,
      { state: "done", done_date: overdue ? item.planned_date : today },
      newEvent(item.id, "complete", ctx, today, leftPool(item)),
    ),
    closePeriod(item, ctx),
  );
}

/** 动作的结果带上周期事项的改动；周期事项还没取到就拒绝。 */
function withRecurring(
  result: ActionSuccess,
  recurring: RecurringUpdate[] | RejectReason,
): ActionResult {
  if (typeof recurring === "string") return reject(recurring);
  if (recurring.length === 0) return result;
  return { ...result, recurringUpdates: recurring };
}

/**
 * 取消完成：清掉完成日期，回到原来的地方——日程里的回到原来的计划日期，
 * 池子里直接完成的（没有计划日期）回到池子。这是纠错，不受每日上限和名额上限拦截。
 * 周期事项的那一期：周期事项推回这一期的到期日。
 */
export function uncompleteTask(item: Item, ctx: ClockContext): ActionResult {
  if (item.state !== "done") return reject("wrong_state");
  const backToPool = item.planned_date === "";
  return withRecurring(
    updated(
      item,
      { state: backToPool ? "pooled" : "scheduled", done_date: "" },
      newEvent(
        item.id,
        "uncomplete",
        ctx,
        todayOf(ctx),
        backToPool ? { to_pool: item.pool } : {},
      ),
    ),
    reopenPeriod(item, ctx),
  );
}

/**
 * 池子里直接完成的（没有计划日期）：完成后不在池子里，也不在今天的“已完成”里，只有全局搜索搜得到。
 * 搜索结果里给它“取消完成”，回到原来的池子（v0.5 合并后补的：原来只有完成后几秒的提示里能撤销，
 * 圆圈误点了、提示没看到，这一条就像是没了）。日程里完成的不在这里：今天完成的在今天的“已完成”里；
 * 以前完成的取消完成会变成过期任务、马上进补做，不在搜索里给。
 */
export function isPoolCompletion(
  item: Pick<Item, "state" | "planned_date" | "recurring">,
): boolean {
  return (
    item.state === "done" && item.planned_date === "" && item.recurring === ""
  );
}

/**
 * 放弃：关闭，不再出现。要交代原因。计划日期留着，记录里写上原来排在哪天；
 * 池子里的条目没有计划日期，记录里写上离开了哪个池子。
 * 周期事项的那一期：放弃就是跳过这一期，周期事项同样推到下一期。
 */
export function abandonTask(
  item: Item,
  input: Reason,
  ctx: ClockContext,
): ActionResult {
  if (!isOpen(item)) return reject("wrong_state");
  const why = reasonFields(input);
  if (!why) return reject("reason_required");
  return withRecurring(
    updated(
      item,
      { state: "abandoned" },
      newEvent(item.id, "abandon", ctx, todayOf(ctx), {
        from_date: item.planned_date,
        ...leftPool(item),
        ...why,
      }),
    ),
    closePeriod(item, ctx),
  );
}

/** 池子里的条目被处理掉：操作记录写上离开了哪个池子。 */
function leftPool(item: Pick<Item, "state" | "pool">) {
  return item.state === "pooled" ? { from_pool: item.pool } : {};
}

/** 顺延挪到哪天：过期没处理的（补做时）挪到今天，今天的挪到明天。 */
export function deferTarget(
  item: Pick<Item, "planned_date">,
  today: DateString,
): DateString {
  return item.planned_date < today ? today : addDays(today, 1);
}

/**
 * 这条现在能不能顺延，不能的话为什么。界面用它把“顺延”置灰并写出原因。
 * 阈值依据是拖延天数时看从原定日期算到今天的拖延天数，是连续顺延次数时看 defer_streak；
 * 达到阈值就不能再顺延。目标那天满了也不行。
 */
export function deferBlocker(
  item: Item,
  ctx: DeferContext,
): RejectReason | null {
  if (item.state !== "scheduled") return "wrong_state";
  const today = todayOf(ctx);
  if (item.planned_date > today) return "not_due";
  const { defer_basis, defer_threshold, daily_limit } = ctx.settings;
  const used =
    defer_basis === "delay_days"
      ? taskDelayDays(item, today)
      : item.defer_streak;
  if (used >= defer_threshold) return "defer_limit";
  if (isDayFull(ctx.items, deferTarget(item, today), daily_limit)) {
    return "day_full";
  }
  return null;
}

/**
 * 顺延：挪到明天（补做时挪到今天），要交代原因。
 * 原定日期和改期次数不动，拖延天数照算；连续顺延次数 +1。
 */
export function deferTask(
  item: Item,
  input: Reason,
  ctx: DeferContext,
): ActionResult {
  const blocker = deferBlocker(item, ctx);
  if (blocker) return reject(blocker);
  const why = reasonFields(input);
  if (!why) return reject("reason_required");
  const today = todayOf(ctx);
  const target = deferTarget(item, today);
  return updated(
    item,
    {
      planned_date: target,
      defer_streak: item.defer_streak + 1,
      rank: dayRank(ctx.items, target, item),
    },
    newEvent(item.id, "defer", ctx, today, {
      from_date: item.planned_date,
      to_date: target,
      ...why,
    }),
  );
}

/** 拆分表单里的一行。id 由调用方先生成，重试时沿用。 */
export interface SplitPart {
  id: string;
  title: string;
  date: DateString;
}

/** 标题空着的行不算（表单默认给两行，只写一条时不用先删掉另一行）。 */
function filledParts(parts: readonly SplitPart[]): SplitPart[] {
  return parts.filter((part) => part.title.trim() !== "");
}

/**
 * 每条子任务排进去后那天一共几条，用来和每日上限比。原任务会关闭，不算它自己的名额；
 * 同一天的子任务按顺序累加。标题空着的行不算，对应位置是 null。
 */
export function splitDayLoads(
  item: Pick<Item, "id">,
  parts: readonly SplitPart[],
  items: ActionContext["items"],
): (number | null)[] {
  const others = items.filter((other) => other.id !== item.id);
  const added = new Map<DateString, number>();
  return parts.map((part) => {
    if (part.title.trim() === "") return null;
    const count = (added.get(part.date) ?? 0) + 1;
    added.set(part.date, count);
    return countOnDay(others, part.date) + count;
  });
}

/**
 * 拆分：建几条子任务，各自选日期；原任务关闭为“已拆分”。要交代原因。
 * 子任务继承所属池子、改期次数、连续顺延次数和截止日期，parent 指向原任务。
 * 原定日期：原任务已经到期的，子任务继承它，拖延天数照算；还没到期的，
 * 和调整计划一样，子任务的原定日期就是自己的日期。
 * 操作记录：原任务一条拆分（带原因），每条子任务一条新建。
 * 周期事项的那一期不能拆分（recurring_item）：拆完原任务关闭，这一期就既没完成也不在日程里了。
 */
export function splitTask(
  item: Item,
  input: { parts: readonly SplitPart[] } & Reason,
  ctx: ActionContext,
): ActionResult {
  if (item.state !== "scheduled") return reject("wrong_state");
  if (item.recurring !== "") return reject("recurring_item");
  const parts = filledParts(input.parts);
  if (parts.length === 0) return reject("no_parts");
  if (parts.length > MAX_SPLIT_PARTS) return reject("too_many_parts");
  const today = todayOf(ctx);
  const loads = splitDayLoads(item, parts, ctx.items);
  for (const [index, part] of parts.entries()) {
    if (!isValidDate(part.date)) return reject("invalid_date");
    if (part.date < today) return reject("past_date");
    if ((loads[index] ?? 0) > ctx.settings.daily_limit) {
      return reject("day_full");
    }
  }
  const why = reasonFields(input);
  if (!why) return reject("reason_required");

  const beforeDue = moveKind(item, today) === "adjust";
  // 子任务一条条插进各自那天的列表；排到同一天的，后一条要排在前一条后面
  const placed: Placed[] = [...ctx.items];
  const creates = parts.map((part): NewItem => {
    const original_date = beforeDue ? part.date : item.original_date;
    const child = {
      id: part.id,
      pool: item.pool,
      state: "scheduled" as const,
      title: part.title.trim(),
      planned_date: part.date,
      original_date,
      rank: dayRank(placed, part.date, { id: part.id, original_date }),
    };
    placed.push({ ...child, pooled_at: "" });
    return {
      ...child,
      reschedule_count: item.reschedule_count,
      defer_streak: item.defer_streak,
      parent: item.id,
      ...(item.due_date !== "" && { due_date: item.due_date }),
    };
  });
  return {
    ok: true,
    creates,
    updates: [
      { id: item.id, version: item.version, changes: { state: "split" } },
    ],
    events: [
      newEvent(item.id, "split", ctx, today, {
        from_date: item.planned_date,
        ...why,
      }),
      ...parts.map((part) =>
        newEvent(part.id, "create", ctx, today, { to_date: part.date }),
      ),
    ],
  };
}

/** 新建、排期、挪动共用：目标日期不能早于今天，也不能已经满了。 */
function checkTargetDate(
  date: DateString,
  today: DateString,
  ctx: ActionContext,
): RejectReason | null {
  if (!isValidDate(date)) return "invalid_date";
  if (date < today) return "past_date";
  if (isDayFull(ctx.items, date, ctx.settings.daily_limit)) return "day_full";
  return null;
}
