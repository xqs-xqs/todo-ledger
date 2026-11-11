/// <reference path="../pb_data/types.d.ts" />

// events 加“原池 / 新池”：离开了哪个池子（排进日程、在池子里完成或放弃、换池），
// 进了哪个池子（新建进池子、放回、换池、池子里的取消完成）。
// 换池的记录要靠它写上从哪到哪；周报的“各池子本周新进几条、消化几条”也从这两个字段数。

const POOLS = [
  "unscheduled",
  "question",
  "ponder",
  "ask_ai",
  "answer",
  "video",
  "article",
  "want",
  "buy",
  "idea",
];

migrate(
  (app) => {
    const events = app.findCollectionByNameOrId("events");
    const pool = (name) =>
      new SelectField({ name, values: POOLS, maxSelect: 1 });
    // 放在 to_date 后面、tag 前面
    const position = events.fields.fieldNames().indexOf("tag");
    events.fields.addAt(position, pool("from_pool"));
    events.fields.addAt(position + 1, pool("to_pool"));
    app.save(events);
  },
  (app) => {
    const events = app.findCollectionByNameOrId("events");
    events.fields.removeByName("from_pool");
    events.fields.removeByName("to_pool");
    app.save(events);
  },
);
