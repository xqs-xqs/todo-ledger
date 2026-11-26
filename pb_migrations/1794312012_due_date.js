/// <reference path="../pb_data/types.d.ts" />

// v0.3 截止日期（M46）：
// - items 加 due_date：最晚哪天要做完，空的是没设。计划日期可以顺延、改期，它不跟着挪。
//   周期事项进了日程的那一期，它就是这一期的到期日。
// - 一项设置：截止日期提前几天（PRD“设置项一览”：3 天），池子里的条目这时自动进日程，卡片开始变色。
// 不给已有的数据补截止日期（阶段 17 开工时定的）：周期事项还没怎么用，已经在日程里的那一期
// 照旧写“还有 N 天到期”，做完后下一期进日程时带上截止日期。

const DATE_TEXT = "^\\d{4}-\\d{2}-\\d{2}$";

const DEFAULTS = {
  due_lead_days: 3,
};

migrate(
  (app) => {
    const items = app.findCollectionByNameOrId("items");
    // 放在 original_date 后面
    const position = items.fields.fieldNames().indexOf("original_date") + 1;
    items.fields.addAt(
      position,
      new TextField({ name: "due_date", pattern: DATE_TEXT }),
    );
    app.save(items);

    const settings = app.findCollectionByNameOrId("settings");
    for (const key of Object.keys(DEFAULTS)) {
      const record = new Record(settings);
      record.set("key", key);
      record.set("value", DEFAULTS[key]);
      app.save(record);
    }
  },
  (app) => {
    for (const key of Object.keys(DEFAULTS)) {
      app.delete(app.findFirstRecordByData("settings", "key", key));
    }
    const items = app.findCollectionByNameOrId("items");
    items.fields.removeByName("due_date");
    app.save(items);
  },
);
