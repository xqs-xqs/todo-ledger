// 事项池：各池的字段、名额、进池子的动作（新建进池子、放回、换池）和池满时的一进一出。
// 名额只算还在池子里的条目：拖进日程的不占，放回时重新占；调低上限后超出的不强制删，但回到上限以下之前进不来。
// 进入池子的条目按入池时间插进那个池子的列表（rank，见 order.ts）：新建进池子、放回的入池时间是现在，排在最上面。
// 池子里的完成、放弃、取消完成和日程共用 schedule.ts 的函数；排进日程是 schedule.ts 的 scheduleItem。

import type { DateString } from "./dates";
import { checkDueDate } from "./due";
import { normalizeUrl, type AiSource } from "./links";
import { checkProgress, nextProgress } from "./progress";
import { entryRank, orderedList } from "./order";
import { reasonFields, type Reason } from "./reason";
import { merged, newEvent, reject, todayOf, updated } from "./results";
import { abandonTask, completeTask } from "./schedule";
import type {
  ActionResult,
  ClockContext,
  Item,
  ItemUpdate,
  NewItem,
  Placed,
  Pool,
  PoolContext,
} from "./types";

/**
 * 各池除了标题之外还有哪些字段。标题都存在 title，只是叫法不同（问题、名称、内容、一句话、描述），
 * 叫法在 src/copy.ts。share：链接框能粘整段分享文字，截出链接、预填描述（v0.3 M24，见 links.ts）。
 * source：能自己选来源图标（待看回答选是哪个 AI 的回答，v0.3）；别的池子的图标按链接现算。
 * v0.5 1.4 起除灵感外每个池子都有链接，除待看回答（照旧手填）外都能粘分享文字。
 */
export const POOL_FIELDS: Record<
  Pool,
  { note: boolean; url: boolean; share: boolean; source: boolean }
> = {
  unscheduled: { note: true, url: true, share: true, source: false },
  question: { note: true, url: true, share: true, source: false },
  ponder: { note: true, url: true, share: true, source: false },
  ask_ai: { note: true, url: true, share: true, source: false },
  answer: { note: false, url: true, share: false, source: true },
  video: { note: false, url: true, share: true, source: false },
  article: { note: false, url: true, share: true, source: false },
  want: { note: true, url: true, share: true, source: false },
  buy: { note: true, url: true, share: true, source: false },
  idea: { note: false, url: false, share: false, source: false },
};

type Slot = Pick<Item, "id" | "state" | "pool">;

/** 池子占了几个名额：还在池子里的条目。 */
export function countInPool(items: readonly Slot[], pool: Pool): number {
  return items.filter((item) => item.state === "pooled" && item.pool === pool)
    .length;
}

/**
 * 要再进一条，得先腾出几条：0 表示有空位。正好满是 1（一进一出）；
 * 调低上限后超出的，要腾到上限以下才进得来。except 是要进来的条目自己，不算在里面。
 */
export function poolShortfall(
  items: readonly Slot[],
  pool: Pool,
  limit: number,
  except = "",
): number {
  const others = items.filter((item) => item.id !== except);
  return Math.max(0, countInPool(others, pool) - limit + 1);
}

type Listed = Pick<Item, "state" | "pool" | "pooled_at">;

/** 池子里的条目，按列表的顺序（rank，一样的按入池时间，新的在上）。 */
export function poolList<T extends Placed>(
  items: readonly T[],
  pool: Pool,
): T[] {
  return orderedList(items, { kind: "pool", pool });
}

/** 进入池子时的 rank：按入池时间插进那个池子的列表，新的在上。 */
function poolRank(
  items: readonly Placed[],
  pool: Pool,
  entering: Pick<Item, "id" | "pooled_at">,
): number {
  return entryRank(
    items,
    { kind: "pool", pool },
    { ...entering, original_date: "" },
  );
}

/** 池满时列出来的最旧几条（按入池时间），当场完成或放弃一条，新的才能进来。 */
export function oldestInPool<T extends Listed>(
  items: readonly T[],
  pool: Pool,
  count: number,
): T[] {
  return inPool(items, pool).sort(byPooledAt).slice(0, count);
}

function inPool<T extends Listed>(items: readonly T[], pool: Pool): T[] {
  return items.filter((item) => item.state === "pooled" && item.pool === pool);
}

function byPooledAt(a: Listed, b: Listed): number {
  // 服务器返回的时间点中间是空格，本机生成的是 T，统一后再按文本比
  const time = (item: Listed) => item.pooled_at.replace(" ", "T");
  return time(a) < time(b) ? -1 : time(a) > time(b) ? 1 : 0;
}

/** 池满时腾名额：当场完成或放弃池子里的一条，放弃要交代原因。 */
export type Eviction =
  | { item: Item; action: "complete" }
  | ({ item: Item; action: "abandon" } & Reason);

/** 只腾名额、不进新的：池子超出上限不止一条时，前面几条单独提交。 */
export function evictItem(evict: Eviction, ctx: ClockContext): ActionResult {
  if (evict.item.state !== "pooled") return reject("wrong_state");
  return evict.action === "complete"
    ? completeTask(evict.item, ctx)
    : abandonTask(evict.item, evict, ctx);
}

/** 新建进池子的条目。标题必填；备注、链接看池子（见 POOL_FIELDS），由界面决定给不给。 */
export interface NewPoolItem {
  id: string;
  pool: Pool;
  title: string;
  note?: string;
  url?: string;
  /** 自己选的来源（待看回答选是哪个 AI 的），不选是空的 */
  source?: AiSource | "";
  /** 截止日期（v0.3），不设是空的。到了截止前“提前几天”自动进日程（见 due.ts） */
  due?: DateString;
}

/**
 * 新建一条进池子：状态池中，记下入池时间，记一条新建（写上进了哪个池子）。
 * 池子满了拒绝为 pool_full；给了 evict 就先腾出那一条，两件事一次提交。
 */
export function addToPool(
  input: NewPoolItem,
  ctx: PoolContext,
  evict?: Eviction,
): ActionResult {
  const title = input.title.trim();
  if (title === "") return reject("empty_title");
  const url = normalizeUrl(input.url ?? "");
  if (url === null) return reject("invalid_url");
  const due = input.due ?? "";
  const dueReason = checkDueDate(due, todayOf(ctx));
  if (dueReason) return reject(dueReason);

  const pooledAt = ctx.now.toISOString();
  const item: NewItem = {
    id: input.id,
    pool: input.pool,
    state: "pooled",
    title,
    note: (input.note ?? "").trim(),
    url,
    platform: input.source ?? "",
    pooled_at: pooledAt,
    planned_date: "",
    original_date: "",
    rank: poolRank(ctx.items, input.pool, {
      id: input.id,
      pooled_at: pooledAt,
    }),
    ...(due !== "" && { due_date: due }),
  };
  const event = newEvent(item.id, "create", ctx, todayOf(ctx), {
    to_pool: input.pool,
  });
  return enterPool(input.pool, item.id, ctx, evict, {
    ok: true,
    creates: [item],
    updates: [],
    events: [event],
  });
}

/**
 * 放回事项池：日程里没处理的任务回到它来的池子，要交代原因。清掉计划日期，拖延计数停止；
 * 入池时间重新记，“曾放回次数” +1，续期次数和续期日清零（等于重新进池子，过期重新计时，见 expiry.ts）。
 * 原定日期、改期次数留着，再排进日程时重新算（见 scheduleItem）。
 * 截止日期清空（v0.3）：不清的话，快到截止的放回后马上又自动进日程，放回等于没用；要的话放回后重新设。
 * 池子满了拒绝为 pool_full；给了 evict 就先腾出那一条，两件事一次提交。
 * 周期事项的那一期不能放回（recurring_item）。
 */
export function returnToPool(
  item: Item,
  input: Reason,
  ctx: PoolContext,
  evict?: Eviction,
): ActionResult {
  if (item.state !== "scheduled") return reject("wrong_state");
  // 周期事项的那一期没有来的池子
  if (item.recurring !== "") return reject("recurring_item");
  const why = reasonFields(input);
  if (!why) return reject("reason_required");
  const pooledAt = ctx.now.toISOString();
  const result = updated(
    item,
    {
      state: "pooled",
      planned_date: "",
      pooled_at: pooledAt,
      return_count: item.return_count + 1,
      renew_count: 0,
      renewed_date: "",
      due_date: "",
      rank: poolRank(ctx.items, item.pool, {
        id: item.id,
        pooled_at: pooledAt,
      }),
    },
    newEvent(item.id, "return", ctx, todayOf(ctx), {
      from_date: item.planned_date,
      to_pool: item.pool,
      ...why,
    }),
  );
  return enterPool(item.pool, item.id, ctx, evict, result);
}

/** 编辑池子里的条目时能改的：没给的字段不动。 */
export interface ItemEdit {
  title?: string;
  note?: string;
  url?: string;
  /** 自己选的来源，空的是不选（图标按链接现算） */
  platform?: AiSource | "";
  /** 截止日期（v0.3），空的是不设 */
  due_date?: DateString;
  /** 进度（v0.4，见 progress.ts）：目标数 0 是不设，清掉目标数时已完成数一起清掉 */
  target_count?: number;
  done_count?: number;
  pool?: Pool;
}

/**
 * 编辑池子里的条目，或日程里还没处理的任务。只改文字不记操作记录（不是处理动作）；
 * 改了所属池子记一条“移池”，不要标签，入池时间不变（换池不重新计时）。
 * 目标池满了拒绝为 pool_full，给了 evict 就一进一出。
 * 日程里的任务只能改文字、不能换池：它的池子记的是从哪儿来的，放回时回那里。
 * 截止日期（v0.3）和文字一样随便改、不记操作记录；改成的日子不能早于今天（没改的不查，过了截止的照样能改别的）。
 * 周期事项那一期的截止日期就是到期日，不能改（recurring_item）。
 * 进度的两个数（v0.4）也一样只是编辑，不合法拒绝为 invalid_progress，清掉目标数时已完成数一起清掉。
 * 什么都没改时返回空的写入。
 */
export function editItem(
  item: Item,
  input: ItemEdit,
  ctx: PoolContext,
  evict?: Eviction,
): ActionResult {
  if (item.state !== "pooled" && item.state !== "scheduled") {
    return reject("wrong_state");
  }
  const changes: ItemUpdate["changes"] = {};
  if (input.title !== undefined) {
    const title = input.title.trim();
    if (title === "") return reject("empty_title");
    if (title !== item.title) changes.title = title;
  }
  if (input.note !== undefined) {
    const note = input.note.trim();
    if (note !== item.note) changes.note = note;
  }
  if (input.url !== undefined) {
    const url = normalizeUrl(input.url);
    if (url === null) return reject("invalid_url");
    if (url !== item.url) changes.url = url;
  }
  if (input.platform !== undefined && input.platform !== item.platform) {
    changes.platform = input.platform;
  }
  if (input.due_date !== undefined && input.due_date !== item.due_date) {
    if (item.recurring !== "") return reject("recurring_item");
    const reason = checkDueDate(input.due_date, todayOf(ctx));
    if (reason) return reject(reason);
    changes.due_date = input.due_date;
  }
  if (input.target_count !== undefined || input.done_count !== undefined) {
    const progress = nextProgress(item, input);
    const reason = checkProgress(progress.target_count, progress.done_count);
    if (reason) return reject(reason);
    if (progress.target_count !== item.target_count) {
      changes.target_count = progress.target_count;
    }
    if (progress.done_count !== item.done_count) {
      changes.done_count = progress.done_count;
    }
  }

  const target = input.pool ?? item.pool;
  if (target !== item.pool && item.state !== "pooled") {
    return reject("wrong_state");
  }
  if (target === item.pool) {
    const edits = Object.keys(changes).length > 0;
    return {
      ok: true,
      creates: [],
      updates: edits ? [{ id: item.id, version: item.version, changes }] : [],
      events: [],
    };
  }
  const result = updated(
    item,
    { ...changes, pool: target, rank: poolRank(ctx.items, target, item) },
    newEvent(item.id, "move_pool", ctx, todayOf(ctx), {
      from_pool: item.pool,
      to_pool: target,
    }),
  );
  return enterPool(target, item.id, ctx, evict, result);
}

/**
 * 进池子的动作共用：先看要腾出的那条对不对，再数名额。腾出的那条排在前面一起提交，
 * 服务器按顺序执行，数到要进来的这条时名额已经空出来了。
 */
function enterPool(
  pool: Pool,
  entering: string,
  ctx: PoolContext,
  evict: Eviction | undefined,
  result: ActionResult,
): ActionResult {
  if (!result.ok) return result;
  if (!evict) {
    const full =
      poolShortfall(ctx.items, pool, ctx.settings.pool_limits[pool], entering) >
      0;
    return full ? reject("pool_full") : result;
  }

  if (evict.item.pool !== pool || evict.item.id === entering) {
    return reject("wrong_state");
  }
  const freed = evictItem(evict, ctx);
  if (!freed.ok) return freed;
  const rest = ctx.items.filter((item) => item.id !== evict.item.id);
  if (poolShortfall(rest, pool, ctx.settings.pool_limits[pool], entering) > 0) {
    return reject("pool_full");
  }
  return merged(freed, result);
}
