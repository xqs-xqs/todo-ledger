// domain 用到的数据形状。字段名和取值跟 PocketBase 的表一致（见 pb_migrations/），
// 所以动作函数返回的改动可以原样提交。

import type { DateString } from "./dates";
import type { DelayLevels } from "./delay";

/**
 * 池子的英文标识（周期事项单独一张表，不在这里）。界面上按这个顺序排：
 * 灵感排第一，想到什么打开就能写。
 */
export const POOLS = [
  "idea", // 灵感
  "unscheduled", // 待安排
  "question", // 疑问
  "ponder", // 待思考
  "ask_ai", // 待问 AI
  "answer", // 待看回答
  "video", // 待看视频
  "article", // 待看文章
  "want", // 想做
  "buy", // 待买
] as const;

export type Pool = (typeof POOLS)[number];

/** 是不是一个池子的标识（读本机存的界面状态时用，存的可能是旧的或坏的）。 */
export function isPool(value: unknown): value is Pool {
  return POOLS.some((pool) => pool === value);
}

export type ItemState =
  | "pooled" // 池中
  | "scheduled" // 已排期
  | "done" // 已完成
  | "abandoned" // 已放弃
  | "split" // 已拆分
  | "archived"; // 已归档（v0.2）

export type EventAction =
  | "create" // 新建
  | "schedule" // 排期
  | "adjust" // 调整计划
  | "complete" // 完成
  | "uncomplete" // 取消完成
  | "defer" // 顺延
  | "reschedule" // 改期
  | "split" // 拆分
  | "return" // 放回
  | "abandon" // 放弃
  | "move_pool" // 移池
  | "renew" // 续期（v0.2）
  | "archive"; // 归档（v0.2）

/** items 表里规则用到的字段。没填的日期和文字是空字符串。 */
export interface Item {
  id: string;
  /** 所属池子。排进日程后不变，放回时回到这里 */
  pool: Pool;
  state: ItemState;
  /** 各池的“标题 / 问题 / 名称 / 内容 / 一句话 / 描述”都存在这里，叫法见 src/copy.ts */
  title: string;
  note: string;
  url: string;
  /** 入池时间（UTC 时间点）。新建进池子、放回时记下；换池不变 */
  pooled_at: string;
  /** 续期次数。放回时清零（见 expiry.ts） */
  renew_count: number;
  /** 最近一次续期那天（按日界线算），没续过是空字符串。过期从这天起算，没续过从入池那天起算 */
  renewed_date: DateString;
  planned_date: DateString;
  original_date: DateString;
  /** 完成那天（按日界线算），没完成是空字符串 */
  done_date: DateString;
  reschedule_count: number;
  /** 曾放回次数 */
  return_count: number;
  defer_streak: number;
  /** 在列表里的顺序值，小的在前（见 order.ts）。进入列表时按规则算，没排过的是 0 */
  rank: number;
  /** 拆分出来的子任务指向原任务的 id，其余是空字符串 */
  parent: string;
  version: number;
}

/** 排顺序要用到的字段（见 order.ts）：在哪个列表里、按规则的先后、顺序值。 */
export type Placed = Pick<
  Item,
  | "id"
  | "state"
  | "pool"
  | "planned_date"
  | "original_date"
  | "pooled_at"
  | "rank"
>;

/** settings 表的 10 行，key 就是字段名。 */
export interface Settings {
  day_boundary: string; // "HH:MM"
  review_reminder_time: string; // "HH:MM"
  daily_limit: number;
  defer_threshold: number;
  defer_basis: "delay_days" | "defer_streak";
  delay_levels: DelayLevels;
  pool_full_list_size: number;
  pool_limits: Record<Pool, number>;
  /** 各池放几天算过期（v0.2） */
  pool_expiry_days: Record<Pool, number>;
  /** 续期次数上限，null 是不限（v0.2） */
  renew_limit: number | null;
}

/**
 * 要新增的条目。id 由调用方先生成，这样同一次提交里的操作记录能指向它。
 * 拆分出来的子任务还带着从原任务继承的计数和 parent；进池子的带着备注、链接和入池时间。
 */
export type NewItem = Pick<
  Item,
  "id" | "pool" | "state" | "title" | "planned_date" | "original_date" | "rank"
> &
  Partial<
    Pick<
      Item,
      | "note"
      | "url"
      | "pooled_at"
      | "reschedule_count"
      | "defer_streak"
      | "parent"
    >
  >;

/** 对已有条目的改动。version 是读到的版本号，服务器发现和库里不一致就拒绝。 */
export interface ItemUpdate {
  id: string;
  version: number;
  changes: Partial<Omit<Item, "id" | "version">>;
}

/** tags 表的一行（merged_into 是 v0.2 的标签合并，这里用不到）。 */
export interface Tag {
  id: string;
  name: string;
}

/** 当场新建的标签，和动作一起提交。 */
export type NewTag = Tag;

/** 要新增的操作记录。 */
export interface NewEvent {
  item: string;
  action: EventAction;
  /** 发生的时间点（ISO 格式，UTC） */
  at: string;
  /** 所属日期，按日界线算 */
  logical_date: DateString;
  from_date?: DateString;
  to_date?: DateString;
  /** 离开了哪个池子（排进日程、在池子里完成或放弃、换池） */
  from_pool?: Pool;
  /** 进了哪个池子（新建进池子、放回、换池、池子里的取消完成） */
  to_pool?: Pool;
  /** 标签的记录 id */
  tag?: string;
}

export type RejectReason =
  | "empty_title" // 标题是空的
  | "invalid_date" // 不是合法日期
  | "past_date" // 日期早于今天
  | "same_date" // 挪到的还是原来那天
  | "day_full" // 那天已经到每日上限
  | "wrong_state" // 条目当前的状态不能做这个动作
  | "tag_required" // 这个动作要选标签
  | "not_due" // 还没到计划日期，不能顺延
  | "defer_limit" // 到了顺延阈值，不能再顺延
  | "no_parts" // 拆分时一条子任务都没写
  | "too_many_parts" // 拆分的子任务超过上限
  | "invalid_url" // 链接不是网址
  | "pool_full" // 池子已到名额上限，要先腾出一条
  | "not_expired" // 还没过期，不用续期
  | "renew_limit" // 到了续期次数上限，不能再续期
  | "not_idea"; // 只有灵感能归档

/** 一个动作的结果：要么是一组一起提交的写入，要么是拒绝原因。 */
export type ActionResult =
  | { ok: true; creates: NewItem[]; updates: ItemUpdate[]; events: NewEvent[] }
  | { ok: false; reason: RejectReason };

/** 只要知道“今天”是哪天的动作（完成、放弃这类）用的上下文。 */
export interface ClockContext {
  /** 动作发生的时间点，由界面传入；“今天”从它和日界线算出 */
  now: Date;
  settings: Pick<Settings, "day_boundary">;
}

/** 每个日程动作都要的上下文。 */
export interface ActionContext {
  /** 动作发生的时间点，由界面传入；“今天”从它和日界线算出 */
  now: Date;
  settings: Pick<Settings, "day_boundary" | "daily_limit">;
  /**
   * 当前已知的日程条目：数每天的名额（拆分时要按 id 去掉原任务自己），
   * 算进入某一天时排在哪
   */
  items: readonly Placed[];
}

/** 顺延还要看阈值和阈值依据。 */
export interface DeferContext extends ActionContext {
  settings: Pick<
    Settings,
    "day_boundary" | "daily_limit" | "defer_threshold" | "defer_basis"
  >;
}

/** 进池子的动作（新建进池子、放回、换池）要数名额。 */
export interface PoolContext {
  now: Date;
  settings: Pick<Settings, "day_boundary" | "pool_limits">;
  /** 当前已知的池中条目：数名额（换池、放回时按 id 去掉条目自己），算进入池子时排在哪 */
  items: readonly Placed[];
}
