/** 界面文案集中在这里。改名、改措辞只动这个文件，组件里不写中文。 */
import type { RejectReason } from "@/domain/types";

export const copy = {
  app: {
    name: "todo-ledger",
    tagline: "一本给拖延记账的待办账本",
  },
  /** Windows 外壳（src-tauri）的托盘菜单，编译时由 scripts/desktop.ts 传过去 */
  desktop: {
    show: "打开",
    quit: "退出",
  },
  common: {
    close: "关闭",
    loading: "加载中…",
    retry: "重试",
  },
  login: {
    email: "邮箱",
    password: "密码",
    submit: "登录",
    submitting: "登录中…",
    wrongPassword: "邮箱或密码不对",
    network: "连不上服务器，检查网络后再试",
    failed: (message: string) => `登录失败：${message}`,
  },
  home: {
    logout: "退出登录",
    loadFailed: "加载失败",
    loadFailedNetwork: "连不上服务器",
  },
  dates: {
    weekdays: ["周日", "周一", "周二", "周三", "周四", "周五", "周六"],
    long: (month: number, day: number, weekday: string) =>
      `${month}月${day}日 ${weekday}`,
    short: (month: number, day: number) => `${month}/${day}`,
    shortWithYear: (year: number, month: number, day: number) =>
      `${year}/${month}/${day}`,
  },
  today: {
    quota: (count: number, limit: number) => `今天已排 ${count}/${limit}`,
    empty: "今天没有要做的事",
    doneHeading: "已完成",
    upcoming: (count: number) => `以后 · ${count} 条`,
    dayQuota: (count: number, limit: number) => `已排 ${count}/${limit}`,
    /** 今天页顶部的收尾入口 */
    startReview: (remaining: number) =>
      remaining > 0 ? `收尾 · 剩 ${remaining}` : "收尾",
    loadFailed: "任务没加载出来",
    newTitle: "新任务",
    date: "日期",
    add: "添加",
    addedTo: (date: string) => `已加到 ${date}`,
  },
  task: {
    /** 卡片上的“原定 11/3 · 已拖 6 天 · 改期 1 次” */
    original: (date: string) => `原定 ${date}`,
    delayed: (days: number) => `已拖 ${days} 天`,
    rescheduled: (count: number) => `改期 ${count} 次`,
    separator: " · ",
    complete: "完成",
    uncomplete: "取消完成",
    more: "更多操作",
    move: "挪日期",
    split: "拆分",
    abandon: "放弃",
  },
  split: {
    title: "拆成哪几条",
    adjustHint: "还没到原定日期：子任务的原定日期就是各自的日期。",
    carryHint: "子任务接着原任务的原定日期算拖延，原任务关闭为“已拆分”。",
    partTitle: (index: number) => `第 ${index} 条`,
    remove: "删掉这一条",
    add: "加一条",
    next: "下一步",
    dayLoad: (count: number, limit: number) => `那天 ${count}/${limit}`,
    dayFull: "那天已满",
    done: (count: number) => `已拆成 ${count} 条`,
  },
  move: {
    title: "挪到哪天",
    adjustHint: "还没到原定日期，算调整计划：原定日期跟着变，不用选标签。",
    rescheduleHint: "已经到了原定日期，算改期：改期次数 +1，要选一个标签。",
    confirm: "确定",
    next: "下一步",
    done: (date: string) => `已挪到 ${date}`,
  },
  /** 收尾和补做 */
  review: {
    title: "收尾",
    makeupTitle: "补做收尾",
    makeupHint:
      "跨过了日界线，之前还有没处理的任务，处理完才显示今天。新任务照常可以加。",
    remaining: (count: number) => `还剩 ${count} 条`,
    back: "返回今天",
    finished: "今天的收尾做完了",
    makeupDone: "补做完了",
    complete: "完成",
    defer: "顺延",
    reschedule: "改期",
    split: "拆分",
    abandon: "放弃",
    completed: "已完成",
    undo: "撤销",
    deferred: (date: string) => `已顺延到 ${date}`,
    /** 顺延按钮置灰时下面那行字 */
    deferBlocked: {
      delayDays: (days: number) => `已拖 ${days} 天，不能再顺延`,
      deferStreak: (count: number) => `已连续顺延 ${count} 次，不能再顺延`,
      dayFull: (day: string) => `${day}已排满，不能顺延`,
      today: "今天",
      tomorrow: "明天",
    },
  },
  /** 收尾提醒的系统通知（只在 Windows 外壳里弹） */
  reminder: {
    title: "该收尾了",
    body: (count: number) => `今天还剩 ${count} 条没处理`,
  },
  /** 标签选择器 */
  tags: {
    prompts: {
      reschedule: "为什么改期？",
      defer: "为什么顺延？",
      split: "为什么拆分？",
      abandon: "为什么放弃？",
    },
    input: "输入新标签，或从下面选一个",
    create: (name: string) => `新建「${name}」`,
    empty: "还没有标签，在上面输入一个",
    loadFailed: "标签没加载出来",
    back: "返回",
  },
  /** 写入失败的提示，见 src/hooks/useSubmit.ts */
  errors: {
    network: "没连上服务器，这次没有保存",
    retry: "重试",
    stale: "这条在别处改过了，已刷新，请再操作一次",
    unknown: (message: string) => `没有保存：${message}`,
    authExpired: "登录已过期，请重新登录",
  },
  /** domain 拒绝动作的原因 */
  rejections: {
    empty_title: "先写点内容",
    invalid_date: "日期不对",
    past_date: "不能选今天之前的日期",
    same_date: "还是原来那天",
    day_full: "那天已经排满了",
    wrong_state: "这条已经处理过了，已刷新",
    tag_required: "要选一个标签",
    not_due: "还没到计划日期，不能顺延",
    defer_limit: "到了顺延的上限，不能再顺延",
    no_parts: "至少写一条子任务",
    too_many_parts: "子任务太多了，少拆几条",
    invalid_url: "链接不像网址",
    pool_full: "池子满了，先腾出一条",
  } satisfies Record<RejectReason, string>,
} as const;
