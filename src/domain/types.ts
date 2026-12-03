// domain 用到的数据形状。字段名和取值跟 PocketBase 的表一致（见 pb_migrations/），
// 所以动作函数返回的改动可以原样提交。

import type { DateString } from "./dates";
import type { DelayLevels } from "./delay";
import type { Platform } from "./links";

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
  /**
   * 自己选的来源（v0.3：待看回答选是哪个 AI 的，见 links.ts），没选是空字符串。
   * 标题前的图标没选时按链接现算（sourceOf），认出来的平台不存在这里
   */
  platform: Platform | "";
  /** 入池时间（UTC 时间点）。新建进池子、放回时记下；换池不变 */
  pooled_at: string;
  /** 续期次数。放回时清零（见 expiry.ts） */
  renew_count: number;
  /** 最近一次续期那天（按日界线算），没续过是空字符串。过期从这天起算，没续过从入池那天起算 */
  renewed_date: DateString;
  planned_date: DateString;
  original_date: DateString;
  /**
   * 截止日期（v0.3，见 due.ts），没设是空字符串。计划可以顺延、改期，它不跟着挪。
   * 周期事项进了日程的那一期，它就是这一期的到期日，不能改
   */
  due_date: DateString;
  /** 完成那天（按日界线算），没完成是空字符串 */
  done_date: DateString;
  /** 进度的目标数（v0.4，见 progress.ts）：0 是没设进度 */
  target_count: number;
  /** 进度的已完成数：编辑里直接改数字，可以超过目标数 */
  done_count: number;
  reschedule_count: number;
  /** 曾放回次数 */
  return_count: number;
  defer_streak: number;
  /** 在列表里的顺序值，小的在前（见 order.ts）。进入列表时按规则算，没排过的是 0 */
  rank: number;
  /** 拆分出来的子任务指向原任务的 id，其余是空字符串 */
  parent: string;
  /**
   * 周期事项进了日程的那一期指向它的周期事项（v0.2，见 recurring.ts），其余是空字符串。
   * 这一期的原定日期就是到期日，挪动不改它
   */
  recurring: string;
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

/** settings 表的每一行，key 就是字段名。 */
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
  /** 新建周期事项时默认提前几天提醒，从大到小（v0.2） */
  recurring_remind_days: number[];
  /** 周期事项的邮件提醒开没开（v0.2，M37）：随时能关 */
  recurring_email_enabled: boolean;
  /** 发到哪个邮箱，空的不发 */
  recurring_email_to: string;
  /** 服务器每天几点检查、发信，"HH:MM" */
  recurring_email_time: string;
  /** 周报在星期几（v0.2，M39）：0 是星期日。这天晚上的收尾多一步看周报，周报的一周截至这天 */
  weekly_report_day: number;
  /** 截止日期提前几天（v0.3，M46）：池子里设了截止日期的条目这时自动进日程，卡片开始变色 */
  due_lead_days: number;
}

/**
 * 周期规则（recurring.rule，v0.2）。小月没有的日子算那个月的最后一天，平年的 2/29 算 2/28。
 */
export type RecurringRule =
  /** 每月几号 */
  | { kind: "monthly"; day: number }
  /** 每年几月几号 */
  | { kind: "yearly"; month: number; day: number }
  /** 每 N 天：下一期从到期日起算 */
  | { kind: "every_days"; days: number };

/** recurring 表的一行（v0.2，见 recurring.ts）。 */
export interface Recurring {
  id: string;
  name: string;
  rule: RecurringRule;
  /** 这一期的到期日：这一期完成或放弃时推到下一期 */
  next_due: DateString;
  /** 提前几天提醒，从大到小；第一个（最大的）那天进日程。空的是到期那天才进 */
  remind_days: number[];
  note: string;
  /** 停用：不再进日程、不发邮件，能恢复 */
  stopped: boolean;
  version: number;
}

/** 要新增的周期事项（版本号从 0 起）。 */
export type NewRecurring = Omit<Recurring, "version">;

/** 对周期事项的改动，带读到的版本号。changes 可以是空的：只让版本号 +1（进日程时）。 */
export interface RecurringUpdate {
  id: string;
  version: number;
  changes: Partial<Omit<Recurring, "id" | "version">>;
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
      | "platform"
      | "pooled_at"
      | "reschedule_count"
      | "defer_streak"
      | "parent"
      | "recurring"
      | "due_date"
      | "target_count"
    >
  >;

/** 对已有条目的改动。version 是读到的版本号，服务器发现和库里不一致就拒绝。 */
export interface ItemUpdate {
  id: string;
  version: number;
  changes: Partial<Omit<Item, "id" | "version">>;
}

/** tags 表的一行。 */
export interface Tag {
  id: string;
  name: string;
  /**
   * 合并进了哪个标签（v0.2，M40，见 tags.ts）：空的（或没取这一项）是没被合并。
   * 被合并的标签留着，选择器里不显示，再输入它的名字时选中合并进去的那个
   */
  merged_into?: string;
}

/** 当场新建的标签，和动作一起提交。 */
export type NewTag = Pick<Tag, "id" | "name">;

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
  /** 标签的记录 id（v0.5 起能有几个，以前的是只有一个的一组） */
  tags?: string[];
  /** 说明（v0.5）：这一次的具体情况。事后能补、能改（见 reason.ts） */
  note?: string;
}

export type RejectReason =
  | "empty_title" // 标题是空的
  | "invalid_date" // 不是合法日期
  | "past_date" // 日期早于今天
  | "same_date" // 挪到的还是原来那天
  | "day_full" // 那天已经到每日上限
  | "wrong_state" // 条目当前的状态不能做这个动作
  | "reason_required" // 这个动作要交代原因：标签和说明至少一样（v0.5 以前是必须选标签）
  | "not_due" // 还没到计划日期，不能顺延
  | "defer_limit" // 到了顺延阈值，不能再顺延
  | "no_parts" // 拆分时一条子任务都没写
  | "too_many_parts" // 拆分的子任务超过上限
  | "invalid_url" // 链接不是网址
  | "pool_full" // 池子已到名额上限，要先腾出一条
  | "not_expired" // 还没过期，不用续期
  | "renew_limit" // 到了续期次数上限，不能再续期
  | "not_idea" // 只有灵感能归档
  | "invalid_rule" // 周期规则不对
  | "invalid_remind_days" // 提前提醒的天数不对
  | "recurring_item" // 周期事项的任务不能拆分、不能放回事项池、不能改截止日期
  | "recurring_unknown" // 这条任务的周期事项还没取到（或者不在了）
  | "recurring_active" // 这一期已经在日程里，不能改到期日
  | "invalid_progress" // 进度的数不是非负整数（v0.4）
  | "after_due"; // 周期事项提前安排到了到期日之后（v0.5）

/**
 * 一个动作的结果：要么是一组一起提交的写入，要么是拒绝原因。
 * 周期事项的写入（v0.2）只有和它有关的动作才有。
 */
export type ActionResult =
  | {
      ok: true;
      creates: NewItem[];
      updates: ItemUpdate[];
      events: NewEvent[];
      recurringCreates?: NewRecurring[];
      recurringUpdates?: RecurringUpdate[];
    }
  | { ok: false; reason: RejectReason };

/** 只要知道“今天”是哪天的动作（完成、放弃这类）用的上下文。 */
export interface ClockContext {
  /** 动作发生的时间点，由界面传入；“今天”从它和日界线算出 */
  now: Date;
  settings: Pick<Settings, "day_boundary">;
  /** 周期事项：完成、放弃、取消完成周期事项的那一期时要用（推到下一期、推回来） */
  recurring?: readonly Recurring[];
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
  /** 见 ClockContext */
  recurring?: readonly Recurring[];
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
