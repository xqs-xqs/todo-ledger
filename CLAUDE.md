# todo-ledger

自用的待办 + 事项池应用（Windows 桌面 + iPhone PWA）。需求以 `docs/PRD.md` 为准；PRD 没写的行为先问我，不要自己补。

## 技术栈

- 前端：React + TypeScript + Vite，Tailwind + shadcn/ui，拖拽用 dnd-kit，测试用 Vitest
- 后端：PocketBase；表结构放 `pb_migrations/`，服务端逻辑放 `pb_hooks/`
- 桌面端：Tauri 2（开机自启、托盘、系统通知）；手机端：同一套前端做成 PWA

## 规则

- 业务规则全部放在 `src/domain/`：纯函数，不碰界面和网络，每条都要有单元测试。界面只调用它，不自己实现规则。
- “今天”一律用 domain 里的逻辑日期函数计算（日界线默认 04:00），不要直接拿 `new Date()` 判断日期。
- 池子条目和日程任务是同一条 `items` 记录：排进日程只是设置 `planned_date`，不复制记录。
- 顺延不做定时任务：今日视图 = 计划日期不晚于逻辑今天、且还没处理的任务。
- 拖延天数从 `original_date` 算。到期前挪动是“调整计划”（原定日期跟着变、不要标签）；到期后挪动才是“改期”（要标签，改期次数 +1）。
- 每个处理动作都写一条 `events` 记录。
- 阈值、上限、提醒时间一律从 `settings` 读取，不写死。
- 写入以服务器确认为准：失败时保留用户输入并提示重试；更新带版本号做乐观锁；名额上限和每日上限在 `pb_hooks` 里再校验一次。
- `pb_hooks` 跑在 PocketBase 内置的 JS 引擎里，不是 Node：不能用 async/await，也不能用依赖 Node 的 npm 包。
- 界面文案集中放在一个文件里，主题颜色用 CSS 变量。
- 密码、密钥、`.env` 不提交。

## 工作方式

- 一个里程碑一个 PR，改动小到我能逐行读完；只做 PRD 当前版本的范围。
- 里程碑清单、技术约定和进度在 `docs/milestones.md`：开工前先读，做完把自己那一行标成完成。
- 开始前先说计划；结束后说明改了什么、我怎么验证。
- 回复和代码注释用中文，标识符用英文。
- Windows 安装包用 GitHub Actions 的 Windows runner 打包。
- 项目初始化后，把常用命令（dev / test / build）补到本文件。
