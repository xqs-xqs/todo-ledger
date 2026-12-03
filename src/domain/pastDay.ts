// 查看过去某天（v0.4 2.1）：从操作记录算出过去某一天的今天列表，从编辑历史还原那天的标题、备注、进度。
// 不每天另存一份：处理动作看操作记录（从第一天就记全了），改字看编辑历史（v0.4 1.3 起记）。
//
// 每条任务把自己的全部操作记录从新建起按先后推一遍，看它每一刻在哪：
// - **在那天的列表上**：已排期、计划日期是那天；或者已完成、计划日期不是空的、完成日期是那天。
//   和今天列表同一个口径（today.ts 的 isPendingToday 只看今天那一格，isDoneToday）。
//   过期没处理的不算在后来的日子里：补做时处理掉了，从没在那几天的今天列表里出现过。
// - **列哪些**：那天开始时（推完所属日期早于那天的记录）在列表上的，加上推那天的某条记录之后在列表上的
//   （新建、排期、挪进来、那天做完的）。白天挪走的也列着。
// - **后来怎么样了**：最后一次离开那天的列表是哪条记录（顺延、改期、挪动、放弃、放回、拆分）；
//   推完全部记录还在列表上的，做完了是“做完”，没做完是“还没处理”。按最后一次算：挪走又挪回来、
//   误勾又取消的，以最后的为准。那天没收尾、第二天补做的，离开的那条就是补做那次；补做里补勾的完成日期
//   本来就记在计划那天（schedule.ts 的 completeTask），算那天做完的。
// - **取消完成离开的不列**：提前做完（完成日期是那天、计划在以后）又取消了的，取消完成是纠错，
//   它回到以后的那天，那天的今天列表上本来就没有它。
// - **卡片上的样子**：“原定 · 已拖 · 改期 · 曾放回”按最后一次在列表上时推出来的算；
//   标题、备注、链接、来源、截止日期、进度用那天结束时的值：那天以后第一次改它时记下的旧值，
//   那天以后没改过就是现在的值。所以那天放回事项池的，截止日期是放回后清空的样子：编辑历史的时间是
//   服务器收到的时间，操作记录的是设备上做的时间（离线补传时差几个小时），同一天里排不出先后。
// - **原因**（v0.5 2.4）：离开那天列表的那条记录选的标签、写的说明，跟在“后来怎么样了”后面。
//   调整计划不要原因，没有；v0.5 以前的只有标签。
// - **顺序**：手动拖过的顺序不记，按规则排：原定日期早的在前，一样的按新建的先后。
//
// 还原不了的（PRD“查看过去某天”）：v0.4 以前做过的编辑没记；手动拖过的顺序；删掉的建错条目。
// 另外，拆分出来的子任务的原定日期和改期次数继承自原任务，它自己的记录里没有：从现在的值往回推，
// 子任务后来又放回、重新排期过的，那之前的日子按它自己新建那天算。

import { logicalDate, parseTimestamp, type DateString } from "./dates";
import type { EventAction, Item, ItemState, NewEvent } from "./types";

/** 编辑历史记的字段（和 pb_hooks/item_edits.js 的 TRACKED 一致） */
export const TRACKED_FIELDS = [
  "title",
  "note",
  "url",
  "platform",
  "due_date",
  "target_count",
  "done_count",
] as const;

type Tracked = (typeof TRACKED_FIELDS)[number];

/** 推算要用的操作记录字段。服务器上没填的日期是空字符串；标签、说明（v0.5）只用来写原因 */
export type PastEvent = Pick<
  NewEvent,
  | "item"
  | "action"
  | "at"
  | "logical_date"
  | "from_date"
  | "to_date"
  | "tags"
  | "note"
>;

/** item_edits 的一行：at 是服务器收到修改的时间，before 是这次变了的那几项改之前的值 */
export interface PastEdit {
  item: string;
  at: string;
  before: Partial<Record<Tracked, unknown>> | null;
}

/** 没做完的后来怎么样了 */
export type PastOutcome =
  | { kind: "done" } // 做完了（打着勾）
  | { kind: "pending" } // 到现在还没处理
  | { kind: "defer" | "reschedule" | "adjust"; date: DateString } // 顺延到、改期到、挪到
  | { kind: "abandon" | "return" | "split" }; // 放弃、放回事项池、拆分

/** 离开那天列表时交代的原因（v0.5 2.4）：标签的记录 id、说明 */
export interface PastReason {
  tags: string[];
  note: string;
}

export interface PastTask {
  /** 那天的样子：状态、计划日期、完成日期、原定日期、改期次数、放回次数、编辑历史记的几项都换成那天的 */
  item: Item;
  outcome: PastOutcome;
  /** 后来怎么样了的原因；没有原因的（做完、还没处理、调整计划）不带 */
  reason?: PastReason;
}

export interface PastDay {
  /** 那天没做完的（做完的单列），按规则排 */
  pending: PastTask[];
  done: PastTask[];
}

/** 推的过程中一条任务的位置 */
interface Track {
  state: ItemState;
  planned: DateString;
  done: DateString;
  original: DateString;
  reschedules: number;
  returns: number;
}

/**
 * 算出过去某一天（date）的今天列表。
 * items 是和那天有关的条目（现在的值），events、edits 是这些条目各自的全部操作记录和编辑历史，
 * 顺序不限；dayBoundary 用来把编辑历史的时间换算成哪一天。
 */
export function pastDay(input: {
  date: DateString;
  items: readonly Item[];
  events: readonly PastEvent[];
  edits: readonly PastEdit[];
  dayBoundary: string;
}): PastDay {
  const { date, dayBoundary } = input;
  const eventsOf = groupBy(input.events, (event) => event.item);
  const editsOf = groupBy(input.edits, (edit) => edit.item);
  const tasks: (PastTask & { since: number })[] = [];
  for (const item of input.items) {
    const events = [...(eventsOf.get(item.id) ?? [])].sort(byLogicalTime);
    const found = replay(item, events, date);
    if (found === null) continue;
    const { track, outcome, reason } = found;
    tasks.push({
      item: {
        ...item,
        ...restoreTracked(item, editsOf.get(item.id) ?? [], date, dayBoundary),
        state: track.state,
        planned_date: track.planned,
        done_date: track.done,
        original_date: track.original,
        reschedule_count: track.reschedules,
        return_count: track.returns,
      },
      outcome,
      ...(reason && { reason }),
      since: events[0] ? parseTimestamp(events[0].at).getTime() : 0,
    });
  }
  tasks.sort(
    (a, b) =>
      compare(a.item.original_date, b.item.original_date) ||
      a.since - b.since ||
      compare(a.item.id, b.item.id),
  );
  const strip = ({ item, outcome, reason }: PastTask): PastTask =>
    reason ? { item, outcome, reason } : { item, outcome };
  return {
    pending: tasks.filter((task) => task.outcome.kind !== "done").map(strip),
    done: tasks.filter((task) => task.outcome.kind === "done").map(strip),
  };
}

/** 在不在那天的今天列表上：那天要做的，或那天做完的日程任务 */
function onDay(track: Track | null, date: DateString): track is Track {
  if (track === null) return false;
  if (track.state === "scheduled") return track.planned === date;
  return track.state === "done" && track.planned !== "" && track.done === date;
}

/**
 * 把一条任务的记录（已按先后排好）推一遍：不在那天的列表上是 null；
 * 在的话给出最后一次在列表上时的位置，和后来怎么样了。
 */
function replay(
  item: Item,
  events: readonly PastEvent[],
  date: DateString,
): { track: Track; outcome: PastOutcome; reason?: PastReason } | null {
  const seed = splitSeed(item, events);
  const start = events.findIndex((event) => event.logical_date >= date);
  const before = start === -1 ? events : events.slice(0, start);
  const rest = start === -1 ? [] : events.slice(start);

  // 那天开始时在哪
  let track: Track | null = null;
  for (const event of before) track = apply(track, event, item, seed);
  let listed = onDay(track, date);
  /** 最后一次在列表上时的位置 */
  let last: Track | null = listed ? track : null;
  /** 最后一次离开列表的那条记录；又回到列表上就清掉 */
  let leftBy: PastEvent | null = null;

  // 那天和以后：那天的记录可能把它加进列表；以后的只会让它离开（日期不能挪回过去）
  for (const event of rest) {
    const was = onDay(track, date);
    track = apply(track, event, item, seed);
    const is = onDay(track, date);
    if (is && event.logical_date === date) listed = true;
    if (is) {
      last = track;
      leftBy = null;
    } else if (was) {
      leftBy = event;
    }
  }
  if (!listed || last === null) return null;
  if (leftBy === null) {
    return {
      track: last,
      outcome: last.state === "done" ? { kind: "done" } : { kind: "pending" },
    };
  }
  const outcome = outcomeOf(leftBy);
  if (outcome === null) return null;
  const reason = reasonOf(leftBy);
  return reason ? { track: last, outcome, reason } : { track: last, outcome };
}

/** 那条记录交代的原因；没选标签也没写说明的（不要原因的动作）是 null */
function reasonOf(event: PastEvent): PastReason | null {
  const tags = event.tags ?? [];
  const note = event.note ?? "";
  return tags.length === 0 && note === "" ? null : { tags, note };
}

/** 离开那天列表的那条记录说明了什么；取消完成离开的（提前做完又取消）不列，是 null */
function outcomeOf(event: PastEvent): PastOutcome | null {
  switch (event.action) {
    case "defer":
    case "reschedule":
    case "adjust":
      return { kind: event.action, date: event.to_date ?? "" };
    case "abandon":
    case "return":
    case "split":
      return { kind: event.action };
    default:
      return null;
  }
}

/** 新建时的原定日期和改期次数。拆分出来的子任务继承自原任务，见 splitSeed */
interface Seed {
  original: DateString | null;
  reschedules: number | null;
}

/**
 * 一条记录推完之后在哪。规则和 schedule.ts、pools.ts 里各动作对条目的改动一一对应。
 * 只推和今天列表有关的几项：状态、计划日期、完成日期，加上卡片要显示的原定日期、改期次数、放回次数。
 */
function apply(
  track: Track | null,
  event: PastEvent,
  item: Pick<Item, "recurring">,
  seed: Seed,
): Track {
  const to = event.to_date ?? "";
  const now: Track = track ?? {
    state: "pooled",
    planned: "",
    done: "",
    original: "",
    reschedules: 0,
    returns: 0,
  };
  const action: EventAction = event.action;
  switch (action) {
    case "create":
      // 新建进日程（直接新建、周期事项进日程、拆分的子任务）的 to_date 是计划日期；进池子的没有
      return to === ""
        ? { ...now, state: "pooled" }
        : {
            ...now,
            state: "scheduled",
            planned: to,
            original: seed.original ?? to,
            reschedules: seed.reschedules ?? 0,
          };
    case "schedule":
      return {
        ...now,
        state: "scheduled",
        planned: to,
        original: to,
        reschedules: 0,
      };
    case "adjust":
      // 周期事项的那一期：原定日期是到期日，调整计划只改计划日期
      return {
        ...now,
        planned: to,
        original: item.recurring === "" ? to : now.original,
      };
    case "reschedule":
      return { ...now, planned: to, reschedules: now.reschedules + 1 };
    case "defer":
      return { ...now, planned: to };
    case "complete":
      // 过期没处理的补勾，完成日期记在计划那天；池子里直接完成的没有计划日期
      return {
        ...now,
        state: "done",
        done:
          now.state === "scheduled" && now.planned < event.logical_date
            ? now.planned
            : event.logical_date,
      };
    case "uncomplete":
      return {
        ...now,
        state: now.planned === "" ? "pooled" : "scheduled",
        done: "",
      };
    case "abandon":
      return { ...now, state: "abandoned" };
    case "split":
      return { ...now, state: "split" };
    case "return":
      return {
        ...now,
        state: "pooled",
        planned: "",
        returns: now.returns + 1,
      };
    case "archive":
      return { ...now, state: "archived" };
    case "move_pool":
    case "renew":
      return now;
  }
}

/**
 * 拆分出来的子任务新建时的原定日期和改期次数：继承自原任务，它自己的新建记录里没有。
 * 从现在的值往回推：之后每次改期减一，每次调整计划（周期事项不会拆分）原定日期回到挪之前那天。
 * 之后重新排期过的，现在的值是重新排期以后才有的，推不回去，按新建那天、0 次算（是 null）。
 * 不是子任务的是 null：新建那天就是原定日期，改期 0 次。
 */
function splitSeed(item: Item, events: readonly PastEvent[]): Seed {
  const none = { original: null, reschedules: null };
  if (item.parent === "") return none;
  const created = events.findIndex((event) => event.action === "create");
  const later = events.slice(created + 1);
  if (later.some((event) => event.action === "schedule")) return none;
  let original = item.original_date;
  let reschedules = item.reschedule_count;
  for (const event of [...later].reverse()) {
    if (event.action === "reschedule") reschedules -= 1;
    if (event.action === "adjust") original = event.from_date ?? original;
  }
  return { original, reschedules: Math.max(0, reschedules) };
}

/**
 * 编辑历史记的几项在那天结束时的值：那天以后第一次改它时记下的旧值，那天以后没改过就是现在的值。
 * 改的时间按设备的日界线换算成哪一天。
 */
export function restoreTracked(
  item: Pick<Item, Tracked>,
  edits: readonly PastEdit[],
  date: DateString,
  dayBoundary: string,
): Pick<Item, Tracked> {
  const values: Pick<Item, Tracked> = pickTracked(item);
  const restored = new Set<Tracked>();
  const later = edits
    .map((edit) => ({ edit, at: parseTimestamp(edit.at) }))
    .filter(({ at }) => logicalDate(at, dayBoundary) > date)
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  for (const { edit } of later) {
    for (const field of TRACKED_FIELDS) {
      if (restored.has(field) || !edit.before || !(field in edit.before)) {
        continue;
      }
      restored.add(field);
      setTracked(values, field, edit.before[field]);
    }
  }
  return values;
}

function pickTracked(item: Pick<Item, Tracked>): Pick<Item, Tracked> {
  return {
    title: item.title,
    note: item.note,
    url: item.url,
    platform: item.platform,
    due_date: item.due_date,
    target_count: item.target_count,
    done_count: item.done_count,
  };
}

/** 记下的旧值换回字段；类型不对说明数据坏了，抛错（和日期格式不对一样） */
function setTracked(
  values: Pick<Item, Tracked>,
  field: Tracked,
  value: unknown,
): void {
  if (field === "target_count" || field === "done_count") {
    if (typeof value !== "number") throw badValue(field, value);
    values[field] = value;
  } else if (field === "platform") {
    if (typeof value !== "string") throw badValue(field, value);
    values.platform = value as Item["platform"];
  } else {
    if (typeof value !== "string") throw badValue(field, value);
    values[field] = value;
  }
}

function badValue(field: string, value: unknown): Error {
  return new Error(`编辑历史里 ${field} 的旧值不对：${JSON.stringify(value)}`);
}

/** 先按所属日期，同一天按发生时间；都一样的保持原来的顺序 */
function byLogicalTime(a: PastEvent, b: PastEvent): number {
  return (
    compare(a.logical_date, b.logical_date) ||
    parseTimestamp(a.at).getTime() - parseTimestamp(b.at).getTime()
  );
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function groupBy<T>(rows: readonly T[], key: (row: T) => string) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    groups.set(key(row), [...(groups.get(key(row)) ?? []), row]);
  }
  return groups;
}
