# todo-ledger 概念索引

这个项目用到的后端和系统设计概念，每个指到仓库里的位置。以后学到某个概念时，这里有一个现成的、你知道需求背景的例子。

- 读法：先看“防的是什么问题”，再打开位置。测试文件的用例标题是中文句子，通常比实现更好读。

## 什么样的条目才加

这份索引只收后端和系统设计概念，宁可少，不凑数。一条要同时满足：

1. **换个项目、换个技术栈还用得上**，并且有通用叫法（能拿去搜、面试里会被问到）。某个库的用法、界面和样式的做法、这个项目自己的业务规则不算。
2. **说得出它防的是什么问题**，用一句用户或数据会遇到的后果来写。说不出的不加。
3. **位置在仓库里查得到**：具体的文件加标识符或测试标题。

维护时：

- 已有的概念换了位置或多了一个例子，改原来那一行，不另起一行。
- 新条目放进现有的分组，三列的写法和现有条目一致；只有现有分组都放不下时才加分组。
- 一个里程碑没有符合条件的新概念，就不改这份文档。

## 并发和一致性

| 概念（通用叫法） | 防的是什么问题 | 在项目里的位置 |
| --- | --- | --- |
| 乐观锁（optimistic locking） | 两台设备改同一条，后写的悄悄盖掉先写的 | `pb_hooks/items_checks.js` 里的 `version_required`、`version_conflict`；测试 `tests/pb/items-hooks.test.ts` 里以“乐观锁：”开头的四条。另一个用法：新建一条记录时让它的“上级”（周期事项）的版本号 +1，同一个上级下同时只能建成一条，`src/domain/recurring.ts` 的 `enterSchedule`；测试 `tests/pb/recurring.test.ts` 的“拿着旧的周期事项（这一期已经完成）去建：版本冲突……” |
| 检查和写入放进同一个事务（transaction；防的那类问题叫 check-then-act 竞态） | 两个请求同时检查“还没满”，然后都写进去，结果超出上限 | `pb_hooks/items_checks.js` 的 `runInTransaction`；测试“两台设备同时往同一天加：不会超出上限”（`tests/pb/items-hooks.test.ts`）、“两台设备同时往同一个池子加：不会超出上限”（`tests/pb/pool-hooks.test.ts`）。删除前核对“没处理过”也是同一个道理：`pb_hooks/deletion.js` 的 `deleteItem`，测试“一台设备看到的还没处理过，另一台刚排进日程……”（`tests/pb/deletion.test.ts`） |
| 原子提交（atomic batch） | 条目改了，操作记录没写上，或者反过来 | `src/data/writes.ts` 的 `batchSteps`；测试“batch 里版本号旧了：整批失败，操作记录也不落库”；同一批里的先后也有讲究，见 `tests/pb/pool-hooks.test.ts` 的“一进一出：同一个 batch 里先关掉一条再进新的，成功；顺序反了整批失败” |
| 幂等重试（idempotency） | 请求其实存上了但回复丢了，重试后存出两份 | `src/data/ids.ts` 的 `newRecordId`（设备先生成 id）；`src/data/errors.ts` 的 `already_saved`；`src/hooks/useSubmit.ts`；`pb_hooks/items_checks.js` 的 `alreadyExists`（重试时先认出是同一条，名额检查才不会把“重复”掩盖成“满了”）。离线新增的待传队列也靠它不重复：`src/data/outbox.ts`。反过来，存上之后这个 id 就不能再给别的新记录用，不然服务器报重复、被当成“其实存上了”，新的那条悄悄没了：`src/data/ids.ts` 的 `unusedId` |
| 服务端复核（server-side validation，不信任客户端） | 绕过界面，或两台设备同时操作，突破每日上限和池子名额 | `pb_hooks/items_checks.js` 的 `day_full`、`pool_full` |
| 按字段比对旧值再合并（three-way merge；防的那类问题叫丢失更新 lost update） | 两台设备各改了一个池子的上限，后保存的把整份上限写回去，先保存的那个改动悄悄没了 | `src/domain/settings.ts` 的 `saveSettings`（草稿记着每一格开始改时的值）；测试 `tests/pb/settings.test.ts` 的“别处改了别的格子：合并；别处改了同一格：拒绝，什么都不写”。设置表没有版本号，比对和写入不在一个事务里，和乐观锁比是弱一档的做法。只有一个字段时直接比旧值（compare-and-set）：改操作记录的说明（v0.5）带上改之前的说明，服务器在一个事务里比对再写，`pb_hooks/event_notes.pb.js`；测试 `tests/pb/event-notes.test.ts` 的“两台设备同时改：……” |
| 两处实现保持一致 | 界面数名额和服务器数名额的方法不一样，界面说能加、服务器拒绝 | 测试“钩子和 domain 数名额的方法一致”（`tests/pb/items-hooks.test.ts`、`tests/pb/pool-hooks.test.ts` 各一条） |
| 可重试和不可重试的错误（error classification） | 所有失败都提示“重试”，而版本冲突重试只会再失败一次 | `src/data/errors.ts`：`network`、`stale`、`day_full`、`pool_full`、`already_saved`、`auth`、`unknown` |

## 数据

| 概念（通用叫法） | 防的是什么问题 | 在项目里的位置 |
| --- | --- | --- |
| 只增不改的迁移（schema migration） | 已经有数据的库，表结构和新代码对不上 | `pb_migrations/` 下按编号排的文件；`1794312003_items_done_date.js` 和 `1794312005_events_pools.js` 是给已有的表加字段的例子；`1794312015_event_reasons.js` 把一个标签改成几个，已有的值怎么转由 `tests/pb/event-reasons.test.ts` 验证：建库只跑到前一个迁移，放进旧格式的记录，再跑这个迁移看结果（`tests/pb/server.ts` 的 `migrateUpTo`） |
| 只增的操作记录（append-only log、audit log） | 统计功能后加时没有历史数据；记录能被改就不可信 | `pb_migrations/1794312000_create_collections.js` 里 `events` 表的 `updateRule: null`、`deleteRule: null`；例外只有三处，都只能经服务器的一个接口、在一个事务里做：标签合并、转成说明（v0.5）改历史记录的标签和说明（`pb_hooks/tags.pb.js`），删除建错的条目连同它的记录一起删（`pb_hooks/deletion.pb.js`），补写、修改说明只改说明这一个字段（`pb_hooks/event_notes.pb.js`，v0.5）；`1794312005_events_pools.js` 在写入时就记下原池和新池，统计时直接数，不用回放历史；周报不另外存，每次从这张表现算（`src/domain/weekly.ts` 的 `weeklyReport`），所以以前的周也能翻 |
| 在服务器的写入路径上记旧值（history table；数据库里常用触发器做，叫 trigger-based audit） | 改字的入口有好几处（编辑、勾清单、放回时清空截止日期、后台），各处自己记总有漏的，漏一处那天就还原不出来 | `pb_hooks/item_edits.js` 的 `changedBefore`，由 `pb_hooks/items.pb.js` 在条目的更新请求里调用，和修改同一个事务；只记改之前的值，某一天的值就是那天以后第一次改它时记下的旧值。测试 `tests/pb/item-edits.test.ts` 的“放回事项池时清空截止日期：也记”“在后台直接改：也记” |
| 从操作记录回放出过去的状态（event sourcing 的 replay；按时间点查叫 point-in-time / time travel query） | 想看过去某天的列表：每天存一份快照的话只能从做好那天起看，补做、离线补传、删除建错的条目还会让存好的那份和实际对不上 | `src/domain/pastDay.ts` 的 `pastDay`（每条任务从新建起把记录推一遍，看那天在不在列表上、最后一次离开是哪条记录）和 `restoreTracked`（改字的部分用上一条的旧值往回还原）；测试 `src/domain/pastDay.test.ts` 的“那天没收尾、第二天补做的：按补做那次写……”。只回放和那天有关的几条，`src/data/pastDay.ts` 的 `fetchPastDay` 先找出这几条再取它们各自的全部记录，翻多远取的量都差不多（`tests/pb/past-day.test.ts` 的“流量：……”） |
| 用计算代替定时任务（derived state） | 定时任务漏跑，或者两台设备各跑一次 | `src/domain/today.ts` 的 `isPendingToday`、`todayList`：顺延不改数据，今天列表是按日期算出来的 |
| 定时备份、异地副本（scheduled backup、off-site copy） | 硬盘坏了，数据全丢；数据和备份在同一块硬盘上，一起丢 | `pb_migrations/1794312004_scheduled_backups.js`、`1794312006_backup_check_every_10min.js`；`pb_hooks/backups.js` 的 `alreadyBackedUpToday`（一天一份）、`copyToBackupDir`（拷到网盘文件夹）；测试 `tests/pb/backups.test.ts` |
| 顺序值取中间值（fractional indexing） | 拖动一条就要把整个列表的序号重写一遍：写得多，还会和另一台设备同时改的条目撞版本号 | `src/domain/order.ts` 的 `entryRank`、`moveWithin`（间隔用尽才整列重新编号）；测试 `src/domain/order.test.ts` 的“一直往同一个地方插也不会乱” |

## 权限和安全

| 概念（通用叫法） | 防的是什么问题 | 在项目里的位置 |
| --- | --- | --- |
| 访问规则（authorization） | 没登录的人能读写；数据能被删掉 | `pb_migrations/1794312000_create_collections.js` 里每张表的 `listRule` 到 `deleteRule`；测试 `tests/pb/access.test.ts` |
| 登录过期的处理（session expiry） | 登录过期后列表返回空，看起来像“今天没有任务” | `src/data/auth.ts` 的 `requireAuth`、`refreshAuth` |
| 最小权限（least privilege） | 部署账号被盗后，整台服务器都被控制 | `deploy/todo-ledger.service` 的 `User=todo-ledger`；`deploy/todo-ledger.sudoers`（只能停、启、重启这一个服务） |
| 密钥不进仓库（secrets management） | 密钥随代码一起泄露 | `.github/workflows/deploy.yml` 里的 `secrets.DEPLOY_SSH_KEY`、`secrets.DEPLOY_KNOWN_HOSTS` |
| 固定版本和校验值（pinning、checksum） | 下载到被换过的程序 | `scripts/pocketbase.ts` 的 `PB_VERSION` 和 `sha256` |
| 参数化查询（parameterized query；防的那类问题叫 SQL 注入） | 用户在搜索框里输入的引号、运算符拼进查询条件，改掉了查询的意思 | `src/data/search.ts` 的 `searchItems`（`pb.filter` 把词作为参数传）；LIKE 的通配符不归参数管，另外转义（`likePattern`，见 `hard-problems.md`“搜‘100%’”一条） |
| 输入规范化和协议白名单（input normalization、URL scheme allowlist） | 用户粘贴的“链接”其实是 `javascript:` 之类的地址，点开就执行；同一个网址存出几种写法 | `src/domain/links.ts` 的 `normalizeUrl`（只收 http 和 https）；测试 `src/domain/links.test.ts` 的“normalizeUrl：链接” |

## 架构和测试

| 概念（通用叫法） | 防的是什么问题 | 在项目里的位置 |
| --- | --- | --- |
| 分层和依赖方向（layering、dependency rule） | 规则散在界面里：改界面就要重写规则，规则也没法单独测 | `src/domain/` 全是纯函数；`eslint.config.js` 禁止它导入 `react`、`react-dom`、`pocketbase` |
| 把当前时间当参数传入（dependency injection） | 用到“现在”的规则，测试结果会随运行时间变 | `src/domain/types.ts` 里 `ActionContext` 的 `now`；`src/domain/reminder.ts` 的 `dueReminderCheck(now, …)`；`eslint.config.js` 禁止 domain 里取当前时间 |
| 单元测试和集成测试的分工（unit、integration） | 只测纯函数，发现不了钩子和数据库放在一起时的问题 | 单元：`src/domain/*.test.ts`；集成：`tests/pb/server.ts` 的 `startPocketBase` 起一个真实的 PocketBase |
| 持续集成（CI） | 坏的改动合进主分支 | `.github/workflows/ci.yml`：lint、格式、类型、单元测试、集成测试、打包 |

## 网页和服务器之间

| 概念（通用叫法） | 防的是什么问题 | 在项目里的位置 |
| --- | --- | --- |
| 服务器数据的缓存和刷新（server state、cache invalidation） | 界面显示的是旧数据 | `src/data/queryClient.ts`（切回前台重新拉取）；`src/hooks/useSubmit.ts` 的 `invalidateQueries`（写入成功后刷新）；`src/data/realtime.ts`（别处改了，收到推送后刷新） |
| 等服务器确认，不做乐观更新（optimistic UI 的反面） | 先改界面再等服务器，失败时界面闪回旧状态 | `src/hooks/useSubmit.ts` 开头的注释；`docs/milestones.md` 的“写入不做乐观更新”一条。例外是拖着排顺序：不先显示的话，卡片反而会先弹回原位，见 `src/features/drag/hooks.ts` 的 `useArranged` |
| 同源和开发代理（same-origin、dev proxy） | 网页和接口不同源时，浏览器会拦请求 | `vite.config.ts` 的 `proxy: { "/api": … }`；部署后网页由 PocketBase 托管 |
| 静态文件的缓存头（HTTP caching、cache busting；304 那一套叫条件请求 conditional request） | 发布后手机还拿着旧页面去找已删掉的旧脚本，白屏；回退到旧版本后，浏览器还拿着新版本的页面 | `pb_hooks/static.pb.js`；测试 `tests/pb/static.test.ts`，回退的那条见 `hard-problems.md` |
| 服务器推送（server push、SSE；订阅变化也叫 pub/sub） | 一台设备改了，另一台开着的一直显示旧的，要切走再切回来才变 | `src/data/realtime.ts` 的 `startRealtime`：推送只当“该重新取了”的信号，不拿推来的记录直接改本机数据；断开过一阵再连上时整页重取一次，补上断开期间漏掉的（`shouldRefetchOnReconnect`）。测试 `tests/pb/realtime.test.ts` |
| 离线缓存网页（service worker；打开页面网络优先 network-first，缓存的那套叫 app shell） | 没网时打不开网页；反过来缓存优先的话，发布后一直用旧版本，存到一半断网还会留下“新页面配旧脚本”的白屏 | `src/sw/worker.ts` 的 `page`、`replaceShell`（先把引用的文件存齐，最后才换页面）；规则和测试在 `src/sw/shell.ts`、`src/sw/shell.test.ts` |
| 读取失败时用本地副本（stale-if-error、graceful degradation） | 没连上服务器时整页“加载失败”，手里存着的数据也看不到 | `src/data/snapshot.ts` 的 `withSnapshot`（只在“没连上”时用快照，登录失效、数据坏了照常报错）；测试 `src/data/snapshot.test.ts` |
| 只取要用的字段（projection；取多了叫 over-fetching） | 热力图要 6 个月的数据，照周报那样把操作记录连同条目整条取回来，原样约 870 KB，手机上慢，服务器出流量也多 | `src/data/heatmap.ts` 的 `fetchHeatmapData`（`fields` 只要几项，动作和日期先在服务器上筛）；测试 `tests/pb/heatmap.test.ts` 的“流量：取 6 个月……”。周报的 `src/data/weekly.ts` 也只取要用的几项。没再往前一步在服务器上按天汇总（aggregation push-down），原因见 `docs/milestones.md` 技术约定“完成率热力图” |
| HTTP 压缩（gzip、Content-Encoding） | 网页脚本原样要传 550 KB，手机第一次打开慢，服务器出流量也多 | `pb_hooks/gzip.pb.js`；测试 `tests/pb/realtime.test.ts` 的“网页和接口都压缩，浏览器没说能解压时不压缩”“推送连接也是压缩的，消息照样一条条到” |

## 发布

| 概念（通用叫法） | 防的是什么问题 | 在项目里的位置 |
| --- | --- | --- |
| 发布前备份、切换版本、失败时恢复 | 发布到一半出错，服务起不来或数据丢了 | `deploy/remote-deploy.sh` 的第 3、4 步；本机运行的更新是 `scripts/local.ts` 的 `preUpdateBackup`、`installApp`（上一版留在 `app.prev`） |
| 环境隔离（dev / prod separation） | 验证 PR、调试时改到真数据；仓库切到没合并的分支，真数据跟着跑了那个分支的迁移 | `scripts/local-layout.ts` 的 `LOCAL_PORT`（真数据 8091，开发 8090）和数据目录（仓库之外）；`scripts/local.ts` 复制一份再运行，不在 main 上先问（`confirmCheckout`） |
| 进程守护（process supervision） | 数据库服务崩了以后没人把它拉起来，界面一直提示没连上 | 服务器：`deploy/todo-ledger.service` 的 `Restart=always`；本机：外壳每分钟检查一次（`src-tauri/src/local_server.rs` 的 `ensure_running`，`main.rs` 的 `start_minute_ticks`） |
| 新旧版本并存（version skew） | 发布后开着的页面还在跑旧代码：用不上新功能，旧代码碰上新的表结构和钩子还可能出错 | `src/lib/newVersion.ts` 的 `checkForNewVersion`（推送重连时看服务器上的页面引用的文件这一页有没有加载）；测试 `src/lib/newVersion.test.ts` |
| 健康检查（health check） | 发布显示成功，服务其实没起来 | `.github/workflows/deploy.yml` 的“确认服务正常”一步，请求 `/api/health` |
