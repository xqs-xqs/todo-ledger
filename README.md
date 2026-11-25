<div align="center">

# todo-ledger

> 一本给拖延记账的待办账本：没做完的事不会消失，每一次顺延、改期、放弃都记在账上。

![Status](https://img.shields.io/badge/status-in%20daily%20use%20%C2%B7%20v0.3%20planned-blue)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?logo=react&logoColor=61DAFB)
![PocketBase](https://img.shields.io/badge/PocketBase-B8DBE4?logo=pocketbase&logoColor=black)
![Tauri](https://img.shields.io/badge/Tauri-2-24C8D8?logo=tauri&logoColor=white)
![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20iPhone%20PWA-lightgrey)

</div>


## 动机

按日期记在备忘录里的待办，没做完就会被新的一天推下去，然后被忘掉；收藏夹里的视频和文章，存得永远比看得快。todo-ledger 让每件没做完的事都留在眼前，并且必须给它一个交代。

## 核心机制

- **日程**：每条任务显示原定日期、已拖延天数和改期次数，拖得越久颜色越重。
- **收尾仪式**：每晚 22:30 逐条处理没做完的任务——顺延、改期、拆分、放回或放弃，都要选一个原因。
- **事项池**：疑问、待思考、待问 AI、待看视频 / 文章、想做、待买、灵感……每个池子有名额上限，放太久会被要求处理。
- **周期事项**：房租、会员续费按剩余天数倒计时，到了提醒日自动进日程，服务器发邮件提醒。
- **周报**：每个操作都记一笔账，每周回看拖延了什么、为什么，和过去四周比。
- **离线**：没网也能打开看，离线时新加的连上后自动补传。

## 技术栈

| 部分 | 选型 |
| --- | --- |
| 前端 | React + TypeScript + Vite |
| 后端 | PocketBase |
| 桌面端 | Tauri 2（Windows） |
| 手机端 | PWA（iPhone 添加到主屏幕） |

## 状态

个人自用项目，已经每天在用：PocketBase 跑在服务器上，电脑用 Windows 程序，手机用 iPhone 添加到主屏幕的网页。

| 版本 | 内容 | 进展 |
| --- | --- | --- |
| v0.1 | 日程、收尾仪式、事项池、搜索、设置页、Windows 程序、服务器和手机 | 完成 |
| v0.2 | 池子过期与续期、周期事项和邮件提醒、周报和标签合并、离线、看板列的隐藏与排序 | 完成 |
| v0.3 | 链接卡片（解冻）、截止日期、完成率热力图、宽屏拖动分界线调宽窄 | 已规划，未开工 |

## 文档

| 文档 | 里面是什么 | 什么时候看 |
| --- | --- | --- |
| [`docs/PRD.md`](docs/PRD.md) | 需求，一切以它为准；“版本计划”一节列着每版做了什么、还剩什么 | 想知道某个功能该是什么样 |
| [`docs/milestones.md`](docs/milestones.md) | 阶段和里程碑、每一项的进展、技术约定、每个里程碑自行决定的细节和留给后面的问题 | 开工前；想知道做到哪了、某处为什么这样做 |
| [`docs/concepts.md`](docs/concepts.md) | 概念索引：这个项目用到的后端和系统设计概念（并发和一致性、数据、权限和安全、架构和测试、网页和服务器之间、发布），每个写着防的是什么问题、指到仓库里的哪个文件 | 学某个概念时，找一个知道需求背景的现成例子 |
| [`docs/hard-problems.md`](docs/hard-problems.md) | 难题记录：直接做会出错的地方，每条写现象、原因、解法、放弃的做法、换个项目也成立的一课、会被追问的问题 | 遇到类似的坑；回顾时自查弄没弄懂 |
| [`docs/deploy.md`](docs/deploy.md) | 本机运行、部署到服务器、发布、备份和恢复的逐条命令 | 部署、发布、恢复数据 |
| [`CLAUDE.md`](CLAUDE.md) | 开发约定和常用命令 | 改代码之前 |
