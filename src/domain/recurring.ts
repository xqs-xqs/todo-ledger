// 周期事项（v0.2，M34）。规则见 docs/PRD.md“周期事项”。
// - 周期规则：每月几号 / 每年几月几号 / 每 N 天。小月没有的日子算那个月的最后一天，平年的 2/29 算 2/28。
// - next_due 是“这一期”的到期日。这一期完成或放弃（放弃 = 跳过这一期）时推到下一期，取消完成时推回来。
//   下一期按规则从这一期的到期日往后算（每 N 天也从到期日算）；算出来已经早于今天的（完成得太晚），
//   接着往后跳到第一个不早于今天的那期，不补出中间错过的几期。
// - 进日程：到了第一个提醒日（提前天数里最大的那个），设备建一条任务，计划日期、原定日期都是到期日。
//   还没到期的在今天列表里显示“还有 N 天到期”，不进收尾和补做（today.ts 的 isDueSoon）；
//   过了到期日就是普通的过期任务，拖延天数从到期日算。名额算在到期那天，进日程时不拦每日上限。
// - 同一事项同时只有一期：已经有一条还没处理的就不再建。进日程时这条周期事项的版本号也 +1，
//   两台设备同时建（或者拿着旧的 next_due 去建已经完成了的那期），后到的版本冲突，只成功一条。
// - 停用：不再进日程、不发邮件；这一期已经在日程里的不动。恢复时到期日已经过了的，跳到第一个不早于今天的那期。

import { addDays, diffDays, isValidDate, type DateString } from "./dates";
import { entryRank } from "./order";
import { newEvent, reject, todayOf } from "./results";
import type {
  ActionContext,
  ActionResult,
  ClockContext,
  Item,
  NewItem,
  Recurring,
  RecurringRule,
  RecurringUpdate,
  RejectReason,
} from "./types";

/** 提前提醒最多提前几天。 */
export const MAX_REMIND_DAY = 365;
/** 提前提醒最多写几个天数。 */
export const MAX_REMIND_COUNT = 10;
/** “每 N 天”的 N 最大多少（十年）。 */
export const MAX_EVERY_DAYS = 3650;

/** 判断这一期在不在日程里要用的字段 */
type Instance = Pick<Item, "state" | "recurring">;

// ---- 日期 ----

/** 某年某月有几天（month 从 1 起）。 */
function daysInMonth(year: number, month: number): number {
  // 下个月的第 0 天就是这个月的最后一天
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** 某年某月的第几号，那个月没有这一天就取最后一天。month 可以超出 1–12，自动进位到别的年。 */
function clampedDate(year: number, month: number, day: number): DateString {
  const normalizedYear = year + Math.floor((month - 1) / 12);
  const normalizedMonth = ((((month - 1) % 12) + 12) % 12) + 1;
  const clamped = Math.min(day, daysInMonth(normalizedYear, normalizedMonth));
  return [
    String(normalizedYear).padStart(4, "0"),
    String(normalizedMonth).padStart(2, "0"),
    String(clamped).padStart(2, "0"),
  ].join("-");
}

function yearMonth(date: DateString): [number, number] {
  if (!isValidDate(date)) throw new Error(`不是合法的日期：${date}`);
  return [Number(date.slice(0, 4)), Number(date.slice(5, 7))];
}

const isInt = (value: unknown, min: number, max: number): value is number =>
  Number.isInteger(value) &&
  (value as number) >= min &&
  (value as number) <= max;

/** 周期规则对不对：类型认识、数在范围里。每年的 2/29 可以（平年算 2/28），4/31 不行。 */
export function isValidRule(rule: unknown): rule is RecurringRule {
  if (typeof rule !== "object" || rule === null) return false;
  const value = rule as Record<string, unknown>;
  switch (value.kind) {
    case "monthly":
      return isInt(value.day, 1, 31);
    case "yearly":
      return (
        isInt(value.month, 1, 12) &&
        isInt(value.day, 1, daysInMonth(2024, value.month))
      );
    case "every_days":
      return isInt(value.days, 1, MAX_EVERY_DAYS);
    default:
      return false;
  }
}

/** 规则上 after 之后（不含 after）的第一个到期日。 */
export function nextOccurrence(
  rule: RecurringRule,
  after: DateString,
): DateString {
  if (rule.kind === "every_days") return addDays(after, rule.days);
  const [year, month] = yearMonth(after);
  // 这个月（年）的那一天要是还没过就是它，过了就是下个月（年）的
  for (const step of [0, 1]) {
    const candidate =
      rule.kind === "monthly"
        ? clampedDate(year, month + step, rule.day)
        : clampedDate(year + step, rule.month, rule.day);
    if (candidate > after) return candidate;
  }
  throw new Error("算不出下一个到期日"); // 走不到这里：下个月（年）的那天一定在后面
}

/**
 * 新建时“下次到期日”默认填什么：每月、每年的是规则上不早于今天的第一天；
 * 每 N 天的没有固定的日子，从今天起 N 天后。
 */
export function defaultNextDue(
  rule: RecurringRule,
  today: DateString,
): DateString {
  if (rule.kind === "every_days") return addDays(today, rule.days);
  return nextOccurrence(rule, addDays(today, -1));
}

/** 从 due 起按规则往后跳，跳到第一个不早于今天的（due 本身不早于今天就是它）。 */
export function catchUpDue(
  rule: RecurringRule,
  due: DateString,
  today: DateString,
): DateString {
  let next = due;
  while (next < today) next = nextOccurrence(rule, next);
  return next;
}

/**
 * 这一期（到期日 due）完成或放弃后，下一期的到期日：规则上 due 之后的下一期；
 * 已经早于今天的（完成得太晚）接着往后跳到第一个不早于今天的，不补出中间错过的几期。
 */
export function followingDue(
  rule: RecurringRule,
  due: DateString,
  today: DateString,
): DateString {
  return catchUpDue(rule, nextOccurrence(rule, due), today);
}

/** 从今天到到期日还有几天：今天到期是 0，逾期是负数。 */
export function daysUntilDue(due: DateString, today: DateString): number {
  return diffDays(today, due);
}

/** 这一期哪天进日程：到期日往前推提前天数里最大的那个；没设提前提醒的到期那天进。 */
export function entryDate(
  recurring: Pick<Recurring, "next_due" | "remind_days">,
): DateString {
  const earliest = Math.max(0, ...recurring.remind_days);
  return addDays(recurring.next_due, -earliest);
}

/**
 * 今天是不是这一期的提醒日（提前 7、3、1 天的那几天）：邮件提醒发哪些（M37）。
 * 停用的不算。服务器上的钩子另写了一份（pb_hooks/recurring_mail.js），由集成测试对照。
 */
export function isRemindDay(
  recurring: Pick<Recurring, "next_due" | "remind_days" | "stopped">,
  today: DateString,
): boolean {
  return (
    !recurring.stopped &&
    recurring.remind_days.includes(daysUntilDue(recurring.next_due, today))
  );
}

// ---- 提前提醒的天数 ----

/** 提前天数对不对：0–365 的整数，不重复，最多 10 个，从大到小。 */
export function isRemindDays(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length <= MAX_REMIND_COUNT &&
    value.every(
      (day, index) =>
        isInt(day, 0, MAX_REMIND_DAY) &&
        (index === 0 || (value[index - 1] as number) > day),
    )
  );
}

/**
 * 输入框里的“7, 3, 1”换成天数：逗号（全角半角）、顿号、空白都能分开，重复的去掉，从大到小排。
 * 写得不对（不是整数、超出范围、太多个）返回 null。空的是 []。
 */
export function parseRemindDays(text: string): number[] | null {
  const parts = text.split(/[\s,，、]+/).filter((part) => part !== "");
  if (!parts.every((part) => /^\d+$/.test(part))) return null;
  const days = [...new Set(parts.map(Number))].sort((a, b) => b - a);
  return isRemindDays(days) ? days : null;
}

/** 天数写回输入框里的样子。 */
export function remindDaysText(days: readonly number[]): string {
  return days.join(", ");
}

// ---- 倒计时 ----

/** 这一期正在日程里的那条（还没处理的）。 */
export function activeInstance<T extends Instance>(
  recurring: Pick<Recurring, "id">,
  items: readonly T[],
): T | undefined {
  return items.find(
    (item) => item.state === "scheduled" && item.recurring === recurring.id,
  );
}

/**
 * 周期事项页的倒计时：在用的按到期日从近到远（逾期的最前），一样的按名字；停用的放最后，按名字。
 */
export function countdownList<T extends Recurring>(
  recurring: readonly T[],
): { active: T[]; stopped: T[] } {
  const byName = (a: T, b: T) => a.name.localeCompare(b.name, "zh-CN");
  return {
    active: recurring
      .filter((entry) => !entry.stopped)
      .sort(
        (a, b) =>
          (a.next_due < b.next_due ? -1 : a.next_due > b.next_due ? 1 : 0) ||
          byName(a, b),
      ),
    stopped: recurring.filter((entry) => entry.stopped).sort(byName),
  };
}

// ---- 进日程 ----

/**
 * 现在该进日程的周期事项：没停用、到了这一期的第一个提醒日、这一期还不在日程里。
 * items 要包括日程里全部还没处理的任务（fetchActiveItems 取的就是）。
 */
export function dueForEntry<T extends Recurring>(
  recurring: readonly T[],
  items: readonly Instance[],
  today: DateString,
): T[] {
  return recurring.filter(
    (entry) =>
      !entry.stopped &&
      entryDate(entry) <= today &&
      activeInstance(entry, items) === undefined,
  );
}

/**
 * 这一期进日程：建一条任务，计划日期、原定日期、截止日期（v0.3）都是到期日，标题和备注取周期事项的；
 * 记一条新建。不拦每日上限（PRD：自动进入的不拦，但计入数量）。
 * 周期事项的版本号同时 +1（changes 是空的），两台设备同时建只成功一条。
 */
export function enterSchedule(
  recurring: Recurring,
  input: { id: string },
  ctx: ActionContext,
): ActionResult {
  if (recurring.stopped) return reject("wrong_state");
  const today = todayOf(ctx);
  if (entryDate(recurring) > today) return reject("not_due");
  return periodEntry(recurring, input.id, recurring.next_due, ctx);
}

/**
 * 这一期进日程的写入：建一条任务排在 planned 那天，原定日期、截止日期都是到期日，标题和备注取周期事项的；
 * 记一条新建；周期事项的版本号 +1（changes 是空的），两台设备同时建只成功一条。
 * 自动进日程（enterSchedule）排在到期日，提前安排（schedule.ts 的 scheduleRecurring，v0.5 1.7）排在选的那天。
 */
export function periodEntry(
  recurring: Recurring,
  id: string,
  planned: DateString,
  ctx: ActionContext,
): ActionResult {
  const due = recurring.next_due;
  const item: NewItem = {
    id,
    pool: "unscheduled",
    state: "scheduled",
    title: recurring.name,
    note: recurring.note,
    planned_date: planned,
    original_date: due,
    rank: entryRank(
      ctx.items,
      { kind: "day", date: planned },
      { id, original_date: due, pooled_at: "" },
    ),
    recurring: recurring.id,
    // 这一期的截止日期就是到期日（v0.3），卡片和普通任务的截止日期一个写法
    due_date: due,
  };
  return {
    ok: true,
    creates: [item],
    updates: [],
    events: [
      newEvent(item.id, "create", ctx, todayOf(ctx), { to_date: planned }),
    ],
    recurringUpdates: [
      { id: recurring.id, version: recurring.version, changes: {} },
    ],
  };
}

// ---- 完成、放弃、取消完成那一期（schedule.ts 的动作调用） ----

function recurringOf(
  item: Pick<Item, "recurring">,
  ctx: ClockContext,
): Recurring | undefined {
  return ctx.recurring?.find((entry) => entry.id === item.recurring);
}

/**
 * 这一期完成或放弃了：周期事项推到下一期（从这一期的到期日往后算）。
 * 不是周期事项的任务返回空的；周期事项还没取到返回拒绝原因。
 */
export function closePeriod(
  item: Pick<Item, "recurring" | "original_date">,
  ctx: ClockContext,
): RecurringUpdate[] | RejectReason {
  if (item.recurring === "") return [];
  const recurring = recurringOf(item, ctx);
  if (!recurring) return "recurring_unknown";
  return [
    {
      id: recurring.id,
      version: recurring.version,
      changes: {
        next_due: followingDue(
          recurring.rule,
          item.original_date,
          todayOf(ctx),
        ),
      },
    },
  ];
}

/**
 * 取消完成这一期：周期事项推回这一期的到期日。
 * 下一期已经进了日程的，服务器会拒绝（同一事项同时只有一期，pb_hooks/items_checks.js）。
 */
export function reopenPeriod(
  item: Pick<Item, "recurring" | "original_date">,
  ctx: ClockContext,
): RecurringUpdate[] | RejectReason {
  if (item.recurring === "") return [];
  const recurring = recurringOf(item, ctx);
  if (!recurring) return "recurring_unknown";
  return [
    {
      id: recurring.id,
      version: recurring.version,
      changes: { next_due: item.original_date },
    },
  ];
}

// ---- 周期事项页：新建、编辑、停用 ----

/** 新建、编辑时填的。 */
export interface RecurringInput {
  name: string;
  rule: RecurringRule;
  next_due: DateString;
  remind_days: number[];
  note: string;
}

function checkDue(date: DateString, today: DateString): RejectReason | null {
  if (!isValidDate(date)) return "invalid_date";
  if (date < today) return "past_date";
  return null;
}

/** 名字、规则、提前天数对不对（到期日另查：编辑时没改就不查）。 */
function checkInput(input: RecurringInput): RejectReason | null {
  if (input.name.trim() === "") return "empty_title";
  if (!isValidRule(input.rule)) return "invalid_rule";
  if (!isRemindDays(input.remind_days)) return "invalid_remind_days";
  return null;
}

/** 新建一条周期事项。下次到期日不能早于今天。不写操作记录（操作记录只记条目）。 */
export function createRecurring(
  input: RecurringInput & { id: string },
  ctx: ClockContext,
): ActionResult {
  const reason = checkInput(input) ?? checkDue(input.next_due, todayOf(ctx));
  if (reason) return reject(reason);
  return {
    ok: true,
    creates: [],
    updates: [],
    events: [],
    recurringCreates: [
      {
        id: input.id,
        name: input.name.trim(),
        rule: input.rule,
        next_due: input.next_due,
        remind_days: input.remind_days,
        note: input.note.trim(),
        stopped: false,
      },
    ],
  };
}

/**
 * 编辑：只提交改了的字段。改了到期日的，不能早于今天；这一期已经在日程里时不能改到期日
 * （那条任务的原定日期就是它，要挪就在日程里挪）。改名字、规则、提前天数不影响已经在日程里的那条。
 */
export function editRecurring(
  recurring: Recurring,
  input: RecurringInput,
  ctx: ClockContext & { items: readonly Instance[] },
): ActionResult {
  const reason = checkInput(input);
  if (reason) return reject(reason);
  const changes: RecurringUpdate["changes"] = {};
  const name = input.name.trim();
  const note = input.note.trim();
  if (name !== recurring.name) changes.name = name;
  if (note !== recurring.note) changes.note = note;
  if (JSON.stringify(input.rule) !== JSON.stringify(recurring.rule)) {
    changes.rule = input.rule;
  }
  if (input.remind_days.join() !== recurring.remind_days.join()) {
    changes.remind_days = input.remind_days;
  }
  if (input.next_due !== recurring.next_due) {
    const dueReason = checkDue(input.next_due, todayOf(ctx));
    if (dueReason) return reject(dueReason);
    if (activeInstance(recurring, ctx.items)) return reject("recurring_active");
    changes.next_due = input.next_due;
  }
  return recurringUpdated(recurring, changes);
}

/**
 * 停用或恢复。恢复时到期日已经过了、这一期又不在日程里的，跳到第一个不早于今天的那期
 * （停用期间错过的不补）。
 */
export function setStopped(
  recurring: Recurring,
  stopped: boolean,
  ctx: ClockContext & { items: readonly Instance[] },
): ActionResult {
  if (recurring.stopped === stopped) return reject("wrong_state");
  const changes: RecurringUpdate["changes"] = { stopped };
  const today = todayOf(ctx);
  if (
    !stopped &&
    recurring.next_due < today &&
    !activeInstance(recurring, ctx.items)
  ) {
    changes.next_due = catchUpDue(recurring.rule, recurring.next_due, today);
  }
  return recurringUpdated(recurring, changes);
}

function recurringUpdated(
  recurring: Recurring,
  changes: RecurringUpdate["changes"],
): ActionResult {
  return {
    ok: true,
    creates: [],
    updates: [],
    events: [],
    recurringUpdates: [
      { id: recurring.id, version: recurring.version, changes },
    ],
  };
}
