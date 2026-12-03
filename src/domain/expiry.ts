// 池子的过期与续期（v0.2，M31）。规则见 docs/PRD.md“过期与续期”。
// - 已放天数：今天减入池那天（按日界线算），卡片上的“入池 10/1 · 已放 39 天 · 续期 2 次”用它。
// - 过期：从起算那天到今天超过了该池的过期天数。起算那天是最近一次续期那天，没续过是入池那天：
//   续期“重新计时一个周期”，入池日期保留不变。换池不重新计时，按新池的天数算。
// - 过期的条目在收尾第 2 步逐条处理：排进日程、完成、放弃、续期，灵感多一个归档。
//   排进日程、完成、放弃用 schedule.ts 的函数，这里只有续期和归档。
// - 放回时续期次数和续期日清零（pools.ts 的 returnToPool）：放回重新记入池时间，等于重新进池子。

import {
  diffDays,
  logicalDate,
  parseTimestamp,
  type DateString,
} from "./dates";
import { reasonFields, type Reason } from "./reason";
import { newEvent, reject, todayOf, updated } from "./results";
import {
  POOLS,
  type ActionResult,
  type ClockContext,
  type Item,
  type RejectReason,
  type Settings,
} from "./types";

type Aging = Pick<
  Item,
  "pool" | "state" | "pooled_at" | "renewed_date" | "renew_count"
>;

type ExpirySettings = Pick<Settings, "day_boundary" | "pool_expiry_days">;

/** 续期要看过期天数和续期上限。 */
export interface RenewContext extends ClockContext {
  settings: Pick<Settings, "day_boundary" | "pool_expiry_days" | "renew_limit">;
}

/** 入池那天（按日界线算）。 */
export function pooledDate(
  item: Pick<Item, "pooled_at">,
  dayBoundary: string,
): DateString {
  return logicalDate(parseTimestamp(item.pooled_at), dayBoundary);
}

/** 已放几天：今天减入池那天。今天入池的是 0。 */
export function pooledDays(
  item: Pick<Item, "pooled_at">,
  today: DateString,
  dayBoundary: string,
): number {
  return Math.max(0, diffDays(pooledDate(item, dayBoundary), today));
}

/** 过期从哪天起算：最近一次续期那天，没续过是入池那天。 */
function agingStart(
  item: Pick<Item, "pooled_at" | "renewed_date">,
  dayBoundary: string,
): DateString {
  return item.renewed_date || pooledDate(item, dayBoundary);
}

/** 过期了没有：还在池子里，从起算那天到今天超过了该池的过期天数。 */
export function isExpired(
  item: Aging,
  today: DateString,
  settings: ExpirySettings,
): boolean {
  if (item.state !== "pooled") return false;
  const start = agingStart(item, settings.day_boundary);
  return diffDays(start, today) > settings.pool_expiry_days[item.pool];
}

/**
 * 收尾第 2 步要处理的：过期的池中条目。按池子的顺序（POOLS，和看板一样），
 * 同一个池子里先进来的在前。“还剩 N 条”就是它的长度。
 */
export function expiredQueue<T extends Aging>(
  items: readonly T[],
  today: DateString,
  settings: ExpirySettings,
): T[] {
  const time = (item: T) => parseTimestamp(item.pooled_at).getTime();
  return items
    .filter((item) => isExpired(item, today, settings))
    .sort(
      (a, b) =>
        POOLS.indexOf(a.pool) - POOLS.indexOf(b.pool) || time(a) - time(b),
    );
}

/** 续期为什么不能点：还没过期，或者到了续期上限。能续返回 null（界面置灰按钮用）。 */
export function renewBlocker(
  item: Item,
  ctx: RenewContext,
): RejectReason | null {
  if (item.state !== "pooled") return "wrong_state";
  if (!isExpired(item, todayOf(ctx), ctx.settings)) return "not_expired";
  const limit = ctx.settings.renew_limit;
  if (limit !== null && item.renew_count >= limit) return "renew_limit";
  return null;
}

/**
 * 续期：入池日期不变，从今天起重新计时一个周期，续期次数 +1。要交代原因。
 * 只有过期的能续（还没过期的不用续）；设了续期上限的，到了上限就不能再续，只能排进日程、完成或放弃。
 */
export function renewItem(
  item: Item,
  input: Reason,
  ctx: RenewContext,
): ActionResult {
  const blocker = renewBlocker(item, ctx);
  if (blocker) return reject(blocker);
  const why = reasonFields(input);
  if (!why) return reject("reason_required");
  const today = todayOf(ctx);
  return updated(
    item,
    { renew_count: item.renew_count + 1, renewed_date: today },
    newEvent(item.id, "renew", ctx, today, why),
  );
}

/**
 * 归档（只有灵感）：不占名额、不再提醒，但能搜到。要交代原因。
 * 离开了池子，操作记录写上原池（周报数“消化几条”用）。
 */
export function archiveIdea(
  item: Item,
  input: Reason,
  ctx: ClockContext,
): ActionResult {
  if (item.state !== "pooled") return reject("wrong_state");
  if (item.pool !== "idea") return reject("not_idea");
  const why = reasonFields(input);
  if (!why) return reject("reason_required");
  return updated(
    item,
    { state: "archived" },
    newEvent(item.id, "archive", ctx, todayOf(ctx), {
      from_pool: item.pool,
      ...why,
    }),
  );
}
