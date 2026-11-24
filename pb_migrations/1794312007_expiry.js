/// <reference path="../pb_data/types.d.ts" />

// v0.2 过期与续期（M31）：
// - items 加 renewed_date：最近一次续期是哪天（按日界线算），没续过是空的。
//   过期从这天起算，没续过从入池那天起算；入池日期不变，卡片上的“已放 N 天”照旧从入池算。
// - 两项设置：各池过期天数（数值见 docs/PRD.md 的事项池表），续期次数上限（null 是不限）。

const DATE_TEXT = "^\\d{4}-\\d{2}-\\d{2}$";

const DEFAULTS = {
  pool_expiry_days: {
    unscheduled: 14,
    question: 14,
    ponder: 30,
    ask_ai: 14,
    answer: 14,
    video: 14,
    article: 14,
    want: 30,
    buy: 30,
    idea: 30,
  },
  renew_limit: null,
};

migrate(
  (app) => {
    const items = app.findCollectionByNameOrId("items");
    // 放在 renew_count 后面
    const position = items.fields.fieldNames().indexOf("renew_count") + 1;
    items.fields.addAt(
      position,
      new TextField({ name: "renewed_date", pattern: DATE_TEXT }),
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
    items.fields.removeByName("renewed_date");
    app.save(items);
  },
);
