/** 界面文案集中在这里。改名、改措辞只动这个文件，组件里不写中文。 */
import type { Platform } from "@/domain/links";
import type {
  EventAction,
  Pool,
  RecurringRule,
  RejectReason,
} from "@/domain/types";

/** “事项池”的叫法（PRD 备注里的候选：苗圃、拾遗、后备箱、库存），改名只改这里 */
const POOLS_NAME = "事项池";

export const copy = {
  app: {
    name: "todo-ledger",
    tagline: "一本给拖延记账的待办账本",
  },
  /** Windows 外壳（src-tauri）的托盘菜单，编译时由 scripts/desktop.ts 传过去 */
  desktop: {
    show: "打开",
    quit: "退出",
    linkFailed: "没能用浏览器打开这个链接",
  },
  common: {
    close: "关闭",
    loading: "加载中…",
    retry: "重试",
  },
  /** 长内容折叠（v0.4）：标题或备注超过 6 行时卡片末尾的开关 */
  fold: {
    expand: "展开",
    collapse: "收起",
  },
  /** 进度（v0.4）：卡片上的“3 / 20”和编辑里的两个数 */
  progress: {
    label: "进度",
    count: (done: number, target: number) => `${done} / ${target}`,
    done: "已完成",
    target: "目标数",
    /** 目标数没填时已完成数不能填 */
    targetFirst: "先填目标数",
  },
  /** 备注里的勾选清单（v0.4）：勾选框的读屏文字 */
  note: {
    check: (text: string) => (text === "" ? "清单项" : `清单项：${text}`),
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
  /** 顶部的视图切换。组合视图只在宽屏上有 */
  views: {
    schedule: "日程",
    pools: POOLS_NAME,
    combo: "组合",
  },
  /** 列表的顺序：手动拖过之后可以按规则重排（日程按原定日期，池子按入池时间） */
  order: {
    ruleSort: "按规则重排",
  },
  /** 日程里再分今天列表和本周（宽屏是周视图，手机是本周列表） */
  scheduleModes: {
    today: "今天",
    week: "本周",
  },
  /** 宽屏上的看板（事项池每池一列；周视图每天一列；组合视图右边的今天、明天各一列） */
  board: {
    /** 列头的名额 */
    count: (count: number, limit: number) => `${count}/${limit}`,
    today: "今天",
    tomorrow: "明天",
    noTasks: "这天还没有任务",
    /** 看板上面的缩略图：每个池子一根竖条，高度是名额用了多少 */
    /** 单个池子一页（v0.5 1.6） */
    page: {
      open: (name: string) => `打开${name}这一页`,
      back: "回到看板",
      quota: (count: number, limit: number) => `名额 ${count}/${limit}`,
      recurring: (count: number) => `在用 ${count} 条`,
    },
    overview: {
      label: "各池子用了多少名额，点一个跳到那一列",
      bar: (pool: string, count: number, limit: number) =>
        `${pool}：${count} 条，上限 ${limit}`,
      full: "满",
    },
    add: (pool: string) => `往${pool}里添加`,
    closeAdd: "收起添加",
    /** 隐藏列、调整列的顺序（v0.2），每台设备各记各的 */
    columns: {
      open: "调整列",
      title: "调整看板的列",
      hint: "只改这台设备，马上生效。隐藏的列里的条目还在，搜索、收尾里照常出现；手机上的池子标签不受影响。",
      show: (column: string) => `显示${column}`,
      moveUp: (column: string) => `${column}往前挪`,
      moveDown: (column: string) => `${column}往后挪`,
      ideaFixed: "固定在最左边",
      lastVisible: "至少留一列",
      reset: "恢复默认",
    },
    /** 能拖的分界线（v0.3），每台设备各记各的 */
    splitters: {
      names: {
        combo: "看板和今天、明天之间的分界线",
        idea: "灵感和右边格子之间的分界线",
        rows: "看板上下两排之间的分界线",
      },
      hint: "拖动调宽窄，双击恢复默认；选中后也能按方向键调",
      pixels: (width: number) => `${width} 像素宽`,
      percent: (share: number) => `上面一排占 ${share}%`,
    },
  },
  dates: {
    fullWeekdays: [
      "星期日",
      "星期一",
      "星期二",
      "星期三",
      "星期四",
      "星期五",
      "星期六",
    ],
    relative: ["前天", "昨天", "今天", "明天", "后天"],
    monthDay: (month: number, day: number) => month + "月" + day + "日",
    yearAndDay: (year: string, day: string) => year + " 年 " + day,
    weekdays: ["周日", "周一", "周二", "周三", "周四", "周五", "周六"],
    long: (month: number, day: number, weekday: string) =>
      `${month}月${day}日 ${weekday}`,
    short: (month: number, day: number) => `${month}/${day}`,
    shortWithYear: (year: number, month: number, day: number) =>
      `${year}/${month}/${day}`,
    /** 日历选好的日子（v0.4）：和今天不是同一年时带上年份 */
    longWithYear: (year: number, long: string) => `${year}年${long}`,
  },
  /** 统一的日期选择（v0.4） */
  datePicker: {
    /** 空着时按钮上的字：没有更合适的说法时用它 */
    empty: "选日期",
    month: (year: number, month: number) => `${year}年${month}月`,
    /** 星期一在最左边 */
    weekdays: ["一", "二", "三", "四", "五", "六", "日"],
    previousMonth: "上个月",
    nextMonth: "下个月",
  },
  today: {
    quota: (count: number, limit: number) => `今天已排 ${count}/${limit}`,
    empty: "今天没有要做的事",
    /** 周期事项进了日程、还没到期的（v0.2） */ dueSoonHeading: "快到期",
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
    /** 新建时展开的备注和目标数（v0.4） */
    more: "写备注、链接和目标数",
    note: "备注",
    noTarget: "不设",
    addedTo: (date: string) => `已加到 ${date}`,
  },
  /** 查看过去某天（v0.4）：今天列表顶部往前翻，只能看 */
  pastDay: {
    previous: "前一天",
    next: "后一天",
    pick: "选一天看",
    backToToday: "回到今天",
    /** 翻到过去某天时，日期下面那一行 */
    readOnly: "过去的日子，只能看",
    empty: "这天没有日程",
    loadFailed: "这天的日程没加载出来",
    /** 卡片左边的勾（不能点），读屏用 */
    done: "做完了",
    notDone: "没做完",
    /** 没做完的后来怎么样了 */
    outcome: {
      pending: "还没处理",
      defer: (date: string) => `顺延到 ${date}`,
      reschedule: (date: string) => `改期到 ${date}`,
      adjust: (date: string) => `挪到 ${date}`,
      abandon: "放弃",
      return: "放回事项池",
      split: "拆分",
    },
  },
  task: {
    /** 卡片上的“原定 11/3 · 已拖 6 天 · 改期 1 次” */
    original: (date: string) => `原定 ${date}`,
    delayed: (days: number) => `已拖 ${days} 天`,
    rescheduled: (count: number) => `改期 ${count} 次`,
    returnedCount: (count: number) => `曾放回 ${count} 次`,
    /**
     * 周期事项的那一期（v0.2）：没做完的写“还有 3 天到期”“今天到期”“逾期 2 天”，做完的写“11/13 到期”。
     * v0.3 起改成截止日期的写法（due），只剩上线前就进了日程、没有截止日期的那一期用它
     */
    dueIn: (days: number) =>
      days > 0
        ? `还有 ${days} 天到期`
        : days === 0
          ? "今天到期"
          : `逾期 ${-days} 天`,
    dueOn: (date: string) => `${date} 到期`,
    /** 完成、跳过这一期后的提示 */
    nextPeriod: (date: string) => `下一期 ${date} 到期`,
    skipped: (date: string) => `已跳过这一期，下一期 ${date} 到期`,
    separator: " · ",
    complete: "完成",
    uncomplete: "取消完成",
    more: "更多操作",
    move: "挪日期",
    split: "拆分",
    return: "放回事项池",
    returned: (pool: string) => `已放回${pool}`,
    abandon: "放弃",
  },
  /** 截止日期（v0.3）：卡片上“截止 12/1 · 还有 3 天”，新建、编辑时的输入框，挪到截止之后的提示 */
  due: {
    /** 新建、编辑表单里输入框前面的字 */
    label: "截止",
    field: "截止日期",
    clear: "不设截止日期",
    /** 日历按钮空着时 */
    none: "不设截止",
    on: (date: string) => `截止 ${date}`,
    left: (days: number) => (days > 0 ? `还有 ${days} 天` : "今天截止"),
    over: (days: number) => `已过截止 ${days} 天`,
    /** 挪日期、改期、安排到时选的日子晚于截止 */
    pastHint: (date: string) =>
      `晚于截止日期 ${date}，照样能放，卡片上会写已过截止。`,
    /** 拖到截止之后，放下后的提示 */
    movedPast: (moved: string, due: string) =>
      `已挪到 ${moved}，晚于截止日期 ${due}`,
    /** 编辑周期事项的那一期 */
    recurringLocked: "这一期的截止日期就是到期日，改不了。",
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
    adjustRecurringHint:
      "还没到期，算调整计划：只改哪天做，到期日不变，过了到期日照样算拖延。不用选标签。",
    rescheduleHint: "已经到了原定日期，算改期：改期次数 +1，要选一个标签。",
    confirm: "确定",
    next: "下一步",
    done: (date: string) => `已挪到 ${date}`,
  },
  /** 周期事项（v0.2）：事项池看板的一列、手机上池子标签的最后一个 */
  recurring: {
    name: "周期事项",
    /** 页面顶部、手机标签上：在用的有几条 */
    count: (count: number) => `${count} 条`,
    empty: "还没有周期事项",
    loadFailed: "周期事项没加载出来",
    kinds: {
      monthly: "每月",
      yearly: "每年",
      every_days: "每 N 天",
    } satisfies Record<RecurringRule["kind"], string>,
    /** 规则写成一句话 */
    rule: (rule: RecurringRule): string => {
      switch (rule.kind) {
        case "monthly":
          return `每月 ${rule.day} 号`;
        case "yearly":
          return `每年 ${rule.month} 月 ${rule.day} 号`;
        case "every_days":
          return `每 ${rule.days} 天`;
      }
    },
    /** 倒计时：“还有 3 天”“今天到期”“逾期 2 天” */
    countdown: (days: number) =>
      days > 0
        ? `还有 ${days} 天`
        : days === 0
          ? "今天到期"
          : `逾期 ${-days} 天`,
    due: (date: string) => `${date} 到期`,
    /** 提前天数从大到小，0 写“到期那天”（v0.5 1.3）：“提前 3、1 天提醒”“提前 3 天、到期那天提醒” */
    remind: (days: readonly number[]) => {
      if (days.length === 0) return "到期那天才进日程";
      const ahead = days.filter((day) => day > 0);
      const parts = ahead.length > 0 ? [`提前 ${ahead.join("、")} 天`] : [];
      if (days.includes(0)) parts.push("到期那天");
      return `${parts.join("、")}提醒`;
    },
    /** 这一期已经进了日程 */
    inSchedule: "已在日程里",
    stoppedTitle: "已停用",
    form: {
      name: "名称",
      kind: "周期",
      monthlyBefore: "每月",
      monthlyAfter: "号",
      yearlyMonth: "月",
      yearlyDay: "号",
      everyBefore: "每",
      everyAfter: "天",
      shortMonthHint: "小月没有的日子算那个月的最后一天",
      nextDue: "下次到期",
      nextDueLocked: "这一期已经在日程里，处理完再改；要挪就在日程里挪",
      remind: "提前几天提醒",
      remindHint:
        "写天数，用逗号分开，比如 7, 3, 1；第一个提醒日进日程。空着是到期那天才进",
      note: "备注（比如怎么取消自动续费）",
      add: "添加",
      added: (name: string) => `已添加「${name}」`,
    },
    edit: "编辑周期事项",
    save: "保存",
    stop: "停用",
    stopHint:
      "停用后不再进日程、不发邮件，可以恢复；已经在日程里的这一期不受影响",
    resume: "恢复",
    stopped: (name: string) => `已停用「${name}」`,
    resumed: (name: string) => `已恢复「${name}」`,
  },
  /** 事项池 */
  /** 链接和来源图标（v0.3 M24–M25） */
  links: {
    /** 图标的名字（读屏、鼠标悬停时显示） */
    platforms: {
      bilibili: "B站",
      wechat: "公众号",
      xiaohongshu: "小红书",
      douyin: "抖音",
      x: "X",
      web: "网页",
      chatgpt: "ChatGPT",
      claude: "Claude",
      gemini: "Gemini",
    } satisfies Record<Platform, string>,
    /** 链接框下面写认出来的平台 */
    detected: (platform: string) => `${platform}链接`,
    /** 待看回答选是哪个 AI 的回答 */
    source: {
      label: "是哪个 AI 的回答",
      none: "不选",
    },
  },
  pools: {
    title: POOLS_NAME,
    names: {
      unscheduled: "待安排",
      question: "疑问",
      ponder: "待思考",
      ask_ai: "待问 AI",
      answer: "待看回答",
      video: "待看视频",
      article: "待看文章",
      want: "想做",
      buy: "待买",
      idea: "灵感",
    } satisfies Record<Pool, string>,
    /** 各池的标题叫什么，存的都是 title */
    titleLabels: {
      unscheduled: "标题",
      question: "问题",
      ponder: "问题",
      ask_ai: "问题",
      answer: "一句话",
      video: "描述",
      article: "描述",
      want: "名称",
      buy: "名称",
      idea: "内容",
    } satisfies Record<Pool, string>,
    noteLabels: {
      unscheduled: "备注",
      question: "备注",
      ponder: "备注",
      ask_ai: "备注",
      answer: "备注",
      video: "备注",
      article: "备注",
      want: "备注",
      buy: "研究记录",
      idea: "备注",
    } satisfies Record<Pool, string>,
    url: "链接（可选）",
    /** 待看视频、待看文章的链接框：整段分享文字粘进来也行（v0.3 M25） */
    shareUrl: "粘贴分享文字或链接",
    /** 卡片上的“入池 10/1 · 已放 39 天 · 续期 2 次”（分隔符、“曾放回 N 次”和日程卡片共用 task 里的） */
    meta: {
      pooled: (date: string) => `入池 ${date}`,
      days: (days: number) => `已放 ${days} 天`,
      renewed: (count: number) => `续期 ${count} 次`,
      /**
       * 放得超过了这个池子的过期天数（设置里的“各池过期天数”）。原来写“已过期”，
       * 和截止日期的“已过截止”像是一回事，看的人以为设过截止日期；写出天数才知道是按什么算的
       */
      expired: (days: number) => `放太久（超过 ${days} 天）`,
    },
    /** 页面顶部和标签上的名额 */
    quota: (name: string, count: number, limit: number) =>
      `${name} ${count}/${limit}`,
    add: "添加",
    empty: "这个池子是空的",
    loadFailed: "事项池没加载出来",
    complete: "完成",
    uncomplete: "取消完成",
    completed: "已完成",
    undo: "撤销",
    more: "更多操作",
    edit: "编辑",
    pool: "所属池子",
    save: "保存",
    abandon: "放弃",
    /** 灵感记事本 */
    ideas: {
      placeholder: "记下一个想法…",
      add: "记下",
      /** 点一条进入编辑（读屏文字） */
      edit: "编辑这条",
      save: "保存",
      cancel: "取消",
      empty: "还没有灵感，在上面记下第一条",
    },
    /** 池满时一进一出 */
    full: {
      title: (name: string, count: number, limit: number) =>
        `${name}满了（${count}/${limit}）`,
      hint: "完成或放弃一条旧的，新的才能进来。下面是最旧的几条。",
      over: (needed: number) =>
        `超出了上限，要先腾出 ${needed} 条，新的才能进来。下面是最旧的几条。`,
      nothing: "池子里没有能腾出的条目，先把这个池子的上限调高。",
      complete: "完成",
      abandon: "放弃",
    },
  },
  /** 把池子里的条目排进日程（手机上没有拖拽，用这个按钮） */
  schedule: {
    button: "安排到",
    title: "安排到哪天",
    today: "今天",
    tomorrow: "明天",
    confirm: "确定",
    dayLoad: (count: number, limit: number) => `已排 ${count}/${limit}`,
    dayFull: "已排满",
    /** 周期事项提前安排（v0.5 1.7）：到期日之后的不能选 */
    afterDue: "过了到期日",
    recurringButton: (name: string) => `把${name}这一期安排到某天`,
    recurringHint: (name: string, due: string) =>
      `${name}：这一期 ${due} 到期，只能排到那天为止。到期日不变，做完照常算下一期`,
    done: (date: string) => `已安排到 ${date}`,
  },
  /** 收尾和补做 */
  review: {
    title: "收尾",
    makeupTitle: "补做收尾",
    makeupHint:
      "跨过了日界线，之前还有没处理的任务，处理完才显示今天。新任务照常可以加。事项池里放太久的留到晚上的收尾。",
    remaining: (count: number) => `还剩 ${count} 条`,
    /** 晚上的收尾里上面一组（第 1 步）的标题 */
    tasksTitle: (count: number) => `今天没处理的 · ${count} 条`,
    back: "返回今天",
    finished: "今天的收尾做完了",
    makeupDone: "补做完了",
    complete: "完成",
    defer: "顺延",
    reschedule: "改期",
    split: "拆分",
    return: "放回",
    abandon: "放弃",
    completed: "已完成",
    undo: "撤销",
    deferred: (date: string) => `已顺延到 ${date}`,
    /** 第 2 步：事项池里放太久的（只在晚上的收尾里，和第 1 步列在同一页的下面，补做没有） */
    expired: {
      title: (count: number) => `事项池里放太久的 · ${count} 条`,
      hint: "在池子里放得超过了这个池子的过期天数（设置 → 事项池 → 各池过期天数），不是截止日期，也不会自己进日程。逐条决定：安排进日程、完成、续期或放弃。",
      renew: "续期",
      archive: "归档",
      renewBlocked: (count: number) => `已续期 ${count} 次，到了上限，不能再续`,
      loadFailed: "事项池没加载出来，过期的条目要等加载出来再处理",
    },
    /** 第 3 步：周报（只在“周报在星期几”那天晚上的收尾里） */
    weekly: {
      hint: "今天是周报日。看完这一周，接着计划明天。",
      next: "下一步：计划明天",
    },
    /** 第 4 步：计划明天（只在晚上的收尾里，补做没有） */
    plan: {
      title: "计划明天",
      hint: "今天的任务都处理完了。从事项池挑几件放进明天，也可以跳过。",
      tomorrow: (count: number, limit: number) => `明天已排 ${count}/${limit}`,
      add: "放进明天",
      full: "明天已排满",
      empty: "这个池子是空的",
      finish: "完成收尾",
    },
    /** 顺延按钮置灰时下面那行字 */
    deferBlocked: {
      delayDays: (days: number) => `已拖 ${days} 天，不能再顺延`,
      deferStreak: (count: number) => `已连续顺延 ${count} 次，不能再顺延`,
      dayFull: (day: string) => `${day}已排满，不能顺延`,
      today: "今天",
      tomorrow: "明天",
    },
  },
  /** 全局搜索：所有池子和日程里的条目，包括已处理的 */
  search: {
    button: "搜索",
    title: "搜索",
    placeholder: "搜标题和备注",
    hint: "所有池子和日程里的都能搜到，包括已完成、已放弃的。几个词用空格分开，都要出现才算。",
    searching: "搜索中…",
    failed: "没搜出来",
    empty: "没有找到",
    /** 结果太多时只列出最近改过的几条 */
    truncated: (shown: number, total: number) =>
      `一共 ${total} 条，只列出最近改过的 ${shown} 条。多写几个字缩小范围。`,
    /** 已处理的那一组 */
    closed: "已处理",
    /** 池子里直接完成的，在搜索里能取消完成，回到原来的池子 */
    uncomplete: "取消完成",
    uncompleted: (pool: string) => `已回到${pool}`,
    states: {
      /** 在后台手动改成已完成的可能没有完成日期，只写“已完成” */
      done: (date: string) => (date ? `已完成 ${date}` : "已完成"),
      abandoned: "已放弃",
      split: "已拆分",
      archived: "已归档",
    },
  },
  /** 周报（v0.2）：顶栏的固定入口和收尾第 3 步共用 */
  weekly: {
    open: "周报",
    title: "周报",
    back: "返回",
    range: (start: string, end: string) => `${start} – ${end}`,
    previous: "上一周",
    next: "下一周",
    thisWeek: "回到本周",
    loadFailed: "周报没加载出来",
    /** 完成率热力图（v0.3）：周报页最上面 */
    heatmap: {
      title: "过去半年的完成率",
      hint: "每格一天，一列一周。完成率 = 完成的 ÷（完成的 + 到期没做成的），越高颜色越浓；灰格是那天没有计划的任务。",
      /** 列上面的月份 */
      month: (month: number) => `${month}月`,
      less: "0%",
      more: "100%",
      /** 点了一格之后：“11月3日 周二 · 完成 5/7” */
      done: (done: number, total: number) => `完成 ${done}/${total}`,
      /** 那天既没有完成的、也没有到期没做成的 */
      empty: "这天没有计划的任务",
      pick: "点一格看那天，下面的周报翻到那一周",
      /** 屏幕阅读器读的格子：日期加完成几条 */
      cell: (date: string, text: string) => `${date}，${text}`,
      loadFailed: "热力图没加载出来",
    },
    summary: {
      leftovers: "到期没做成",
      completed: "完成",
      unit: "条",
    },
    /** 和过去几周的平均比 */
    average: (weeks: number, value: string) => `过去 ${weeks} 周平均 ${value}`,
    noBaseline: "还没有能比的周（从开始用的第二周起才有）",
    days: {
      title: "每天剩几条",
      hint: "计划在那天、没做成的：顺延、改期、拆分、放回、放弃的都算，第二天补做的也算在那天。",
      count: (count: number) => `${count} 条`,
      none: "没有",
    },
    actions: {
      defer: "顺延",
      reschedule: "改期",
      split: "拆分",
      return: "放回",
      abandon: "放弃",
    } as Partial<Record<EventAction, string>>,
    /** 没选标签也没写说明（标签不在了，不该发生）时原因那里写什么 */
    noTag: "没写原因",
    reasons: {
      title: "原因排行",
      none: "本周没有交代过原因",
      /** 只写了说明、没选标签的合成的那一行（v0.5） */
      untagged: "没选标签",
      count: (count: number) => `${count} 次`,
    },
    longest: {
      title: "拖延最久的几条",
      none: "本周没有到期没做成的",
      delay: (days: number) => (days > 0 ? `已拖 ${days} 天` : "当天"),
      days: (days: number) => `${days} 天没做成`,
      states: {
        scheduled: "还在日程里",
        pooled: "回了池子",
        done: "已完成",
        abandoned: "已放弃",
        split: "已拆分",
        archived: "已归档",
      },
    },
    pools: {
      title: "各池新进和消化",
      hint: "消化是真正处理掉的：完成、放弃、归档、换到别的池子；排进日程不算。",
      added: "新进",
      digested: "消化",
      averageNote: (weeks: number) => `括号里是过去 ${weeks} 周的平均。`,
      none: "本周各池都没有进出",
    },
  },
  agenda: {
    pick: "选择日期",
    quick: "快捷操作",
    addToday: "给今天添加任务",
    add: "添加任务",
    review: "今日收尾",
    todayFull: "今天满",
    tomorrowFull: "明天满",
    move: "改期",
    more: "更多",
    write: "写下任务，一行一件",
    placeholder: "写下一件事，或粘贴清单",
    details: "添加日期、备注、链接或目标",
    lineBreak: "换行",
    taskDetails: "选择日期并填写任务详情",
    past: "过去的日程 · 仅供查看",
    allDone: "今天的任务都完成了",
    empty: "这天还没有安排",
    later: "以后",
    history: "查看操作记录",
    adjust: "调整进度",
    subtract: "进度减一",
    increment: "进度加一",
    closeList: "收起清单",
    openList: "展开清单",
    openLink: "打开链接",
    records: "查看记录",
    edit: "编辑任务",
    expandNote: "展开备注",
    viewNote: "查看备注",
    editTitle: "编辑任务标题",
    addNote: "添加备注",
    full: " · 已满，可换个日期",
    changeDate: "选其他日期",
    otherDate: "其他日期",
    overdue: (n: number) => "逾期 " + n + " 天",
    due: (date: string) => date + " 截止",
    delay: (n: number) => "已延 " + n + " 天",
    next: (date: string) => "已完成，下次 " + date,
  },
  overview: {
    planned: "已排",
    activeUnit: " 项",
    dragFull: " 已满",
    done: "都完成了",
    emptyDay: "暂无安排",
    emptyPool: "暂无事项",
    addRecurring: "新建周期事项",
    emptyRecurring: "暂无周期事项",
    recurringHint: "选择重复频率和提醒时间",
    transfer: "拖到这里安排",
    organize: "整理事项池",
    options: "视图选项",
    idea: "记下一个想法",
    paste: "，可粘贴清单",
    detailForm: "详细表单",
    close: "收起输入框",
    replace: "已满，添加时可腾出名额",
    merge: "合为一条",
    split: "按行拆开",
    lineBreak: "回车换行",
    fillIn: "填写事项详情",
    edit: "编辑事项",
    actions: "安排和更多操作",
    progress: "编辑进度",
    editHint: "修改标题和备注，或打开安排与详情。",
    title: "编辑事项标题",
    changePool: "编辑详情或换池",
    full: "已满",
    organizeHint: "勾选要显示的池，用箭头调整顺序。隐藏后仍能搜索和收尾。",
    fixed: "固定在首位",
    open: (name: string) => "打开" + name + "这一页",
    addDay: (name: string) => "给" + name + "添加任务",
    addPool: (name: string) => "添加到" + name,
    added: (name: string, n: number) => "已在「" + name + "」记下 " + n + " 件",
    day: (n: number) => n + "日",
    items: (n: number) => n + " 件事项",
    pending: (n: number) => n + " 件待办",
    active: (n: number) => "在用 " + n + " 项",
    room: (n: number) => "剩余 " + n + " 个名额",
    over: (n: number, short: boolean) =>
      short ? "超 " + n : "超出 " + n + " 件",
    load: (day: boolean, n: number, limit: number, status: string) =>
      (day ? "已排 " : "已用 ") +
      n +
      " / " +
      limit +
      "，" +
      (status || "剩余 " + (limit - n)),
    schedule: (date: string) => "排到" + date,
    fullLabel: (date: string) => date + "已满",
    returned: (n: number) => "放回 " + n + " 次",
    write: (name: string) => "在" + name + "中书写",
    details: (name: string) => "打开" + name + "详细表单",
  },
  report: {
    completedHint: "统计日程和事项池里完成的事项。同一周内取消完成的会扣掉。",
    byDay: "按原计划日",
    future: "还没到",
    reasonHint:
      "一次操作选了多个标签时，每个标签各记一次。只写说明的合并在「没选标签」里。",
    reason: "原因",
    times: "次数",
    delayHint:
      "拖延天数算到这周最后一次没做成的那天。每条下面显示的是本周有几天没做成，以及现在的状态。",
    emptyCurrent: "截至今天，本周没有到期未完成的事项，也没有原因记录。",
    emptyWeek: "这周没有到期未完成的事项，也没有原因记录。",
    missed: "到期没做成的事项",
    top: "回到概览",
    helpTitle: "统计说明",
    browse: "翻阅周报",
    heatHint: "只计有计划日期的日程任务。",
    pick: "每格一天，点日期查看当周记录",
    history: (weeks: number) => "过去 " + weeks + " 周平均",
    average: (n: number) => n + " 周均",
    averageAdded: (weeks: number) => "过去 " + weeks + " 周新进平均",
    averageDigested: (weeks: number) => "过去 " + weeks + " 周消化平均",
    help: (name: string) => name + "的统计说明",
    poolHint: "新建进池子或从别池换入计为新进，放回不算。",
    showDay: (count: string) => count + "，查看明细",
  },
  composer: {
    offlineLines: "离线时请逐条添加，清单已保留",
    limitLines: (limit: number) => "一次最多添加 " + limit + " 件，草稿已保留",
    capacity: (left: number) =>
      left ? "只剩 " + left + " 个名额，草稿已保留" : "已排满，草稿已保留",
    addedLines: (n: number) => "已添加 " + n + " 件任务",
    addLines: (n: number) => "添加 " + n + " 件",
    available: (n: number) => "一行一件，还能排 " + n + " 件",
    onePerLine: "一行一件",
    quickTitle: "快速添加",
    details: "打开详细表单",
    cancel: "取消",
    newPlaceholder: "要做什么？",
    add: "新建任务",
    moreOptions: "更多选项",
    hideDetails: "收起选项",
  },
  navigation: {
    title: "主导航",
    open: "切换视图",
    searchKey: "搜索  ⌘ K / Ctrl K",
  },
  /** 设置页：阈值、上限、提醒时间、过期天数 */
  settings: {
    open: "设置",
    title: "设置",
    back: "返回",
    unsaved: "有修改还没保存",
    save: "保存",
    saving: "保存中…",
    discard: "撤销修改",
    saved: "设置已保存",
    stale: "有几项刚在别处改过，已换成最新的值，其余的修改还在",
    invalid: "有几项不在能填的范围里，改好再保存",
    sections: {
      device: "这台设备",
      day: "一天",
      schedule: "日程",
      pools: POOLS_NAME,
      recurring: "周期事项",
    },
    appearance: {
      label: "界面主题",
      options: { original: "原版", page: "一页", ink: "行间", flick: "轻划" },
    },
    theme: {
      label: "日夜模式",
      options: { system: "跟随系统", light: "浅色", dark: "深色" },
      hint: "只改这台设备，点了马上生效，不用保存。",
    },
    dayBoundary: {
      label: "日界线",
      hint: (latest: string) =>
        `这个时间之前算前一天，最晚设到 ${latest}。改了以后，“今天”马上按新的算。`,
    },
    reminder: {
      label: "收尾提醒",
      hint: "到了这个时间，今天还有没处理的任务就弹通知（只在 Windows 程序里）。",
    },
    weeklyDay: {
      label: "周报在星期几",
      hint: "这天晚上的收尾多一步看周报，周报的一周截至这天。",
    },
    dailyLimit: {
      label: "每日上限",
      unit: "条",
      hint: "每天最多排几条。调低后，已经排了的不会挪走，但那天加不进新的。",
    },
    deferBasis: {
      label: "顺延看什么",
      options: {
        delay_days: "拖延天数",
        defer_streak: "连续顺延次数",
      },
    },
    deferThreshold: {
      label: "顺延上限",
      units: { delay_days: "天", defer_streak: "次" },
      hints: {
        delay_days:
          "拖延天数达到这个数就不能再顺延。从原定日期算，改期不清零。",
        defer_streak:
          "连续顺延达到这么多次就不能再顺延。改期、重新排期时清零。",
      },
    },
    delayLevels: {
      label: "拖延变色",
      hint: "拖了几天起变色，从原定日期算。",
      names: ["黄", "橙", "红"],
      before: "已拖",
      after: "天起",
    },
    dueLead: {
      label: "截止日期提前",
      unit: "天",
      hint: "离截止还有这么多天起，卡片上的截止日期变色；池子里设了截止日期的条目这时自动进日程。0 是截止当天。",
    },
    poolFullListSize: {
      label: "池满时列出",
      unit: "条",
      hint: "池子满了再加时，列出最旧的几条，完成或放弃一条，新的才能进来。",
    },
    poolLimits: {
      label: "各池上限",
      unit: "条",
      count: (count: number) => `现有 ${count}`,
      over: "现有的比上限多：已有的不会删，回到上限以下之前加不进新的",
    },
    poolExpiry: {
      label: "各池过期天数",
      hint: "从入池那天起放了这么多天，收尾时要逐条处理。续期后从续期那天重新算。",
      unit: "天",
    },
    renewLimit: {
      label: "续期上限",
      unit: "次",
      placeholder: "不限",
      hint: "每条最多续期几次，空着是不限。到了上限的只能排进日程、完成或放弃。",
    },
    recurringRemind: {
      label: "默认提前提醒",
      placeholder: "不提前",
      unit: "天",
      hint: "新建周期事项时默认提前几天提醒，用逗号分开，比如 3, 1。已有的不变，每条在自己的编辑里改。",
    },
    recurringEmail: {
      label: "邮件提醒",
      options: { true: "开", false: "关" },
      hint: "服务器每天到点把当天是提醒日的周期事项发到下面的邮箱，电脑关着也能收到。不想收时关掉。发信用的邮箱在服务器后台配。",
      to: "收件邮箱",
      toPlaceholder: "空着不发",
      time: "每天几点发",
      timeHint:
        "只发当天正好是提醒日的（比如提前 3 天、1 天的那两天）；没有就不发。",
    },
    /** 格子填得不对，见 src/domain/settings.ts 的 SettingProblem */
    problems: {
      range: (min: number, max: number) => `填 ${min}–${max} 的整数`,
      time: "填一个时间",
      late_boundary: (latest: string) => `最晚设到 ${latest}`,
      level_order: "要比前一档晚",
      choice: "选一个",
      remind_days: "写 0–365 的天数，用逗号分开，最多 10 个",
      email: "不像邮箱地址",
    },
  },
  /** 收尾提醒的系统通知（只在 Windows 外壳里弹） */
  reminder: {
    title: "该收尾了",
    body: (tasks: number, expired: number) =>
      [
        tasks > 0 && `今天还剩 ${tasks} 条没处理`,
        expired > 0 && `事项池里有 ${expired} 条放太久了`,
      ]
        .filter(Boolean)
        .join("，"),
  },
  /** 离线（v0.2）：没连上服务器时显示本机存的快照，只能看，见 src/data/offline.ts */
  offline: {
    label: "离线",
    badge: (time: string) => `离线 · 数据截至 ${time}`,
    /** 修改类的按钮置灰时，鼠标移上去的说明 */
    readOnly: "离线时只能看，连上服务器后才能修改",
  },
  /** 离线新增（v0.2 M42）：先存在本机，连上后自动补传，见 src/data/outbox.ts */
  outbox: {
    queued: "没连上服务器，先存在这台设备上，连上后自动上传",
    poolFullOffline: "池子满了，要先腾出一条，连上服务器后再加",
    uploaded: (count: number) => `离线时加的 ${count} 条已上传`,
    /** 标题下面的一行，点了打开列表 */
    waiting: (count: number) => `${count} 条等连上后上传`,
    failed: (count: number) => `${count} 条没能上传`,
    dialogTitle: "离线时加的",
    dialogHint:
      "这些是没连上服务器时加的，存在这台设备上，连上后自动上传。没能上传的是服务器那边满了：腾出名额后点“重试”，或者“丢弃”后重新加。",
    waitingTag: "等待上传",
    reasons: {
      day_full: (date: string) => `${date} 已经排满了`,
      pool_full: (pool: string) => `${pool}满了`,
      unknown: (message: string) => `没能上传：${message}`,
    },
    retry: "重试",
    discard: "丢弃",
    discardConfirm: "再点一次丢弃",
    addedAt: (time: string) => `${time} 加的`,
  },
  /** 一条的操作记录（v0.5 2.3）：“更多操作”里、点卡片上那一行小字打开 */
  history: {
    title: "操作记录",
    open: "操作记录",
    /** 卡片上那一行小字是个按钮，读屏念这个 */
    openMeta: "看操作记录",
    empty: "还没有操作记录",
    loadFailed: "操作记录没加载出来",
    actions: {
      create: "新建",
      schedule: "排期",
      adjust: "调整计划",
      complete: "完成",
      uncomplete: "取消完成",
      defer: "顺延",
      reschedule: "改期",
      split: "拆分",
      return: "放回",
      abandon: "放弃",
      move_pool: "换池",
      renew: "续期",
      archive: "归档",
    } satisfies Record<EventAction, string>,
    /** 日期、池子的变化 */
    change: (from: string, to: string) => `${from} → ${to}`,
    placedOn: (date: string) => `排在 ${date}`,
    enteredPool: (pool: string) => `进了${pool}`,
    wasOn: (date: string) => `原排 ${date}`,
    wasIn: (pool: string) => `原在${pool}`,
    addNote: "补写说明",
    editNote: "改说明",
    noteLabel: "说明",
    save: "保存",
    cancel: "取消",
    saved: "说明存上了",
    stale: "这条说明别处刚改过，已刷新，再改一次",
    /** 正在改的时候别处存了新的：写在说明框上面 */
    changedElsewhere: (note: string) =>
      note === "" ? "别处把说明清空了" : `别处改成了：${note}`,
    offline: "离线时不能改说明",
  },
  /** 删除建错的条目（v0.3 M53）：卡片“更多操作”里的删除、新建后提示里的撤销、搜索里误放弃的删除 */
  deletion: {
    delete: "删除",
    /** 点了一次“删除”后，同一个按钮变成这样，再点才删 */
    confirm: "再点一次删除，找不回来",
    done: "已删除",
    /** 新建、加进池子后的提示（带“撤销”）；加到别的日子的用 today.addedTo */
    added: "已加上",
    addedToPool: (pool: string) => `已加进${pool}`,
    undo: "撤销",
    undone: "已撤销",
    /** 还没上传的离线新增：撤销就是从待传队列里拿掉 */
    undoneQueued: "已撤销，不会上传了",
    stale: "这条在别处处理过或已经删了，删不了，已刷新",
    offline: "没连上服务器，删不了；连上后在“更多操作”里删",
    /** 整条删除周期事项（v0.3 M54）：周期事项页的编辑对话框、日程里那一期的“更多操作” */
    recurring: {
      delete: "删除这个周期事项",
      hint: "整条删掉：以后不再进日程、不发邮件，日程里还没动过的那一期一起删；以前完成、跳过的几期留着当记录。只是暂时不用的话选“停用”。",
      instanceHint: (name: string) =>
        `删的是整条周期事项「${name}」，不只是这一期：这一期一起删，以后不再进日程；以前完成、跳过的几期留着当记录。`,
      done: (name: string) => `已删除「${name}」`,
      stale: "这个周期事项已经在别处删了，已刷新",
    },
  },
  /** 发布了新版本时的提示，见 src/lib/newVersion.ts */
  newVersion: {
    ready: "已发布新版本，刷新后生效",
    reload: "刷新",
  },
  /** 标签选择器 */
  tags: {
    prompts: {
      reschedule: "为什么改期？",
      defer: "为什么顺延？",
      split: "为什么拆分？",
      return: "为什么放回？",
      abandon: "为什么放弃？",
      renew: "为什么续期？",
      archive: "为什么归档？",
    },
    input: "输入新标签，或从下面选几个",
    create: (name: string) => `新建「${name}」`,
    empty: "还没有标签，在上面输入一个",
    /** 说明框（v0.5）：选了标签可以不写 */
    note: "说明：这一次的具体情况",
    atLeastOne: "选标签或写说明，至少一样",
    confirm: "确定",
    loadFailed: "标签没加载出来",
    back: "返回",
    /** 合并（v0.2，M40）：设置页里的一块 */
    merge: {
      title: "标签",
      hint: "合并：把一个标签并进另一个（比如「时间不够」并进「没时间」），周报的原因排行合在一起。转成说明：一整句话的标签挪进用过它的记录的说明，可以挂一个短标签。两样都改历史记录，点了马上生效，不用保存。",
      uses: (count: number) => `用过 ${count} 次`,
      button: "合并到…",
      dialogTitle: (name: string) => `把「${name}」合并到`,
      dialogHint: (name: string, count: number) =>
        `「${name}」的 ${count} 条记录都会改成选中的标签，改过去的不能改回。合并后选择器里不再有「${name}」，再输入这个名字会选中合并进去的那个；以后要单独用，可以在“已合并的”里恢复。`,
      confirm: (from: string, into: string) => `把「${from}」合并进「${into}」`,
      merging: "合并中…",
      cancel: "取消",
      done: (from: string, into: string, count: number) =>
        `已把「${from}」合并进「${into}」，改了 ${count} 条记录`,
      noTarget: "只有这一个标签，没有能合并进去的",
      /** 被合并了的，能恢复成独立的 */
      merged: {
        title: "已合并的",
        hint: "恢复后它重新出现在选择器里，以后能单独选；合并时改过去的记录不会回来，仍算在合并进去的那个。",
        into: (name: string) => `→「${name}」`,
        restore: "恢复",
        restored: (name: string, into: string) =>
          `已恢复「${name}」，之前的记录仍算在「${into}」`,
      },
      rejections: {
        same_tag: "不能合并进自己",
        tag_merged: "这个标签刚在别处合并过，已刷新",
      },
    },
    /** 转成说明（v0.5 2.5）：设置页“标签”里每个标签一个按钮 */
    toNote: {
      button: "转成说明",
      dialogTitle: (name: string) => `把「${name}」转成说明`,
      dialogHint: (count: number) =>
        `用过它的 ${count} 条记录，这句话挪进说明；原来有说明的，放在最前面。转完这个标签就没了，不能撤回。`,
      /** 有并进它的旧标签时多一句 */
      mergedHint: (names: string) =>
        `并进它的${names}：挂了短标签的改算短标签，不挂的一起删掉。`,
      attach: "挂一个短标签（可以不挂）",
      attachInput: "输入新的短标签，或从下面选一个",
      confirm: (attach: string | null) =>
        attach === null ? "转成说明，不挂标签" : `转成说明，挂上「${attach}」`,
      converting: "转换中…",
      cancel: "取消",
      done: (name: string, count: number) =>
        `已把「${name}」转成说明，改了 ${count} 条记录`,
      rejections: {
        same_tag: "不能挂它自己",
        tag_merged: "这个标签刚在别处合并过，已刷新",
      },
    },
  },
  /** 写入失败的提示，见 src/hooks/useSubmit.ts */
  errors: {
    network: "没连上服务器，这次没有保存",
    retry: "重试",
    stale: "这条在别处改过了，已刷新，请再操作一次",
    unknown: (message: string) => `没有保存：${message}`,
    authExpired: "登录已过期，请重新登录",
    recurringActive: "这个周期事项的下一期已经在日程里了，已刷新",
  },
  /** domain 拒绝动作的原因 */
  rejections: {
    empty_title: "先写点内容",
    invalid_date: "日期不对",
    past_date: "不能选今天之前的日期",
    same_date: "还是原来那天",
    day_full: "那天已经排满了",
    wrong_state: "这条已经处理过了，已刷新",
    reason_required: "选一个标签或写几句说明",
    not_due: "还没到计划日期，不能顺延",
    defer_limit: "到了顺延的上限，不能再顺延",
    no_parts: "至少写一条子任务",
    too_many_parts: "子任务太多了，少拆几条",
    invalid_url: "链接不像网址",
    pool_full: "池子满了，先腾出一条",
    not_expired: "还没过期，不用续期",
    renew_limit: "到了续期次数的上限，不能再续期",
    not_idea: "只有灵感能归档",
    invalid_rule: "周期没填对",
    invalid_remind_days: "提前提醒写 0–365 的天数，用逗号分开，最多 10 个",
    recurring_item: "周期事项不能拆分、不能放回事项池，截止日期也改不了",
    recurring_unknown: "周期事项还没加载出来，稍后再试",
    recurring_active:
      "这一期已经在日程里了：要挪就在日程里挪，处理完才能改到期日",
    invalid_progress: "进度只能填 0 或正整数",
    after_due: "只能排到到期那天为止",
  } satisfies Record<RejectReason, string>,
} as const;
