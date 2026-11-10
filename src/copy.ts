/** 界面文案集中在这里。改名、改措辞只动这个文件，组件里不写中文。 */
import type { RejectReason } from "@/domain/types";

export const copy = {
  app: {
    name: "todo-ledger",
    tagline: "一本给拖延记账的待办账本",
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
  } satisfies Record<RejectReason, string>,
} as const;
