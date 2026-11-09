<div align="center">

# todo-ledger

> 一本给拖延记账的待办账本：没做完的事不会消失，每一次顺延、改期、放弃都记在账上。

![Status](https://img.shields.io/badge/status-in%20development-orange)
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
- **周期事项**：房租、会员续费按剩余天数倒计时，提前提醒。
- **统计**：每个操作都记一笔账，每周回看拖延了什么、为什么。

## 技术栈

| 部分 | 选型 |
| --- | --- |
| 前端 | React + TypeScript + Vite |
| 后端 | PocketBase |
| 桌面端 | Tauri 2（Windows） |
| 手机端 | PWA（iPhone 添加到主屏幕） |

## 状态

需求见 [`docs/PRD.md`](docs/PRD.md)，v0.1 开发中。个人自用项目。
