/** 界面文案集中在这里。改名、改措辞只动这个文件，组件里不写中文。 */
export const copy = {
  app: {
    name: "todo-ledger",
    tagline: "一本给拖延记账的待办账本",
  },
  /** M1 的空壳页面，后面的里程碑换成真实界面后删掉。 */
  shell: {
    themeHint: "切换系统的日夜模式，下面的颜色会跟着变。",
    surfaces: "底色和文字",
    actions: "操作",
    delayLevels: "拖延分级",
    cardSample: "卡片上的正文",
    mutedSample: "弱化的说明文字",
    primaryAction: "主操作",
    secondaryAction: "次要操作",
    destructiveAction: "危险操作",
    delaySamples: [
      "原定 11/9 · 已拖 1 天",
      "原定 11/6 · 已拖 4 天 · 改期 1 次",
      "原定 11/1 · 已拖 9 天 · 改期 2 次",
    ],
  },
} as const;
